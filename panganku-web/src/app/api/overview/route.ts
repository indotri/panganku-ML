import { NextResponse } from "next/server";
import { formatMongoError, getDatabase } from "@/lib/mongodb";
import { buildShoppingAdvice, parseTierNumber } from "@/lib/format";
import type {
  HighRiskHighlight,
  ModelBenchmark,
  OverviewResponse,
  ProvinceCommodityPoint,
  ProvinceMapSummary,
  RiskTierSummary,
  SamplePredictionDoc,
} from "@/lib/types";

interface ProvinceCommodityPredictionDoc {
  province: string;
  commodity_name: string;
  record_count: number;
  avg_actual_price_idr: number;
  avg_predicted_price_idr: number;
  min_predicted_price_idr: number;
  max_predicted_price_idr: number;
  avg_tier_number: number;
  max_tier_number: number;
  dominant_risk_tier: string;
  dominant_tier_number: number;
  sample_market_type?: string;
}

export async function GET() {
  try {
    const db = await getDatabase();

    const [riskDocs, benchmarkCleanDocs, sampleDocs, fullProvDocs] = await Promise.all([
      db.collection<RiskTierSummary>("risk_tier_summary").find({}, { projection: { _id: 0 } }).toArray(),
      db.collection<ModelBenchmark>("model_benchmark_clean").find({}, { projection: { _id: 0 } }).toArray(),
      db.collection<SamplePredictionDoc>("sample_predictions").find({}, { projection: { _id: 0 } }).toArray(),
      db
        .collection<ProvinceCommodityPredictionDoc>("province_commodity_predictions")
        .find({}, { projection: { _id: 0 } })
        .toArray(),
    ]);

    const sortedRisk = [...riskDocs].sort(
      (a, b) => parseTierNumber(a.inflation_spike_risk_tier) - parseTierNumber(b.inflation_spike_risk_tier)
    );

    const totalRecords = sortedRisk.reduce((acc, row) => acc + (Number(row.total_records) || 0), 0);

    const regressionWinner =
      benchmarkCleanDocs.find((m) => m.task === "regression" && m.is_winner) ||
      benchmarkCleanDocs.find((m) => m.task === "regression") ||
      null;

    const classificationWinner =
      benchmarkCleanDocs.find((m) => m.task === "classification" && m.is_winner) ||
      benchmarkCleanDocs.find((m) => m.task === "classification") ||
      null;

    const tier4Row = sortedRisk.find((r) => parseTierNumber(r.inflation_spike_risk_tier) === 4);

    // Highlight highest-risk commodities from sample_predictions (Tier 4 first, then Tier 3)
    const highRiskSorted = [...sampleDocs]
      .filter((item) => parseTierNumber(item.predicted_risk_tier) >= 3)
      .sort((a, b) => {
        const tierDiff = parseTierNumber(b.predicted_risk_tier) - parseTierNumber(a.predicted_risk_tier);
        if (tierDiff !== 0) return tierDiff;
        return (b.predicted_price_idr || 0) - (a.predicted_price_idr || 0);
      });

    // Deduplicate by commodity_name + province so the alert panel stays varied
    const seen = new Set<string>();
    const highRiskAlerts: HighRiskHighlight[] = [];
    for (const item of highRiskSorted) {
      const key = `${item.commodity_name}::${item.province || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      highRiskAlerts.push({
        commodity_name: item.commodity_name,
        province: item.province || "Nasional",
        market_type: item.market_type || "Pasar Eceran",
        predicted_price_idr: Number(item.predicted_price_idr) || 0,
        current_retail_price_idr: Number(item.current_retail_price_idr) || 0,
        predicted_risk_tier: item.predicted_risk_tier,
        saran_belanja: buildShoppingAdvice(item.predicted_risk_tier),
      });
      if (highRiskAlerts.length >= 6) break;
    }

    // Aggregate province-level summary from full HDFS ML predictions (fallback to sample_predictions)
    const provinceAccumulator = new Map<
      string,
      {
        weightedPriceSum: number;
        weightedTierSum: number;
        totalCount: number;
        minPrice: number;
        maxPrice: number;
        maxTier: number;
        commodities: ProvinceCommodityPoint[];
      }
    >();
    const commoditySet = new Set<string>();

    if (fullProvDocs.length > 0) {
      for (const doc of fullProvDocs) {
        if (doc.commodity_name) commoditySet.add(doc.commodity_name);
        const prov = (doc.province || "").trim();
        if (!prov) continue;

        const cnt = Math.max(1, Number(doc.record_count) || 1);
        const predPrice = Number(doc.avg_predicted_price_idr) || 0;
        const minP = Number(doc.min_predicted_price_idr) || predPrice;
        const maxP = Number(doc.max_predicted_price_idr) || predPrice;
        const avgTier = Number(doc.avg_tier_number) || parseTierNumber(doc.dominant_risk_tier);
        const domTier = parseTierNumber(doc.dominant_risk_tier);

        let entry = provinceAccumulator.get(prov);
        if (!entry) {
          entry = {
            weightedPriceSum: 0,
            weightedTierSum: 0,
            totalCount: 0,
            minPrice: Infinity,
            maxPrice: 0,
            maxTier: 1,
            commodities: [],
          };
          provinceAccumulator.set(prov, entry);
        }

        entry.weightedPriceSum += predPrice * cnt;
        entry.weightedTierSum += avgTier * cnt;
        entry.totalCount += cnt;
        if (minP < entry.minPrice) entry.minPrice = minP;
        if (maxP > entry.maxPrice) entry.maxPrice = maxP;
        if (domTier > entry.maxTier) entry.maxTier = domTier;

        entry.commodities.push({
          commodity_name: doc.commodity_name,
          market_type: doc.sample_market_type || "Lintas Pasar",
          current_retail_price_idr: Math.round(Number(doc.avg_actual_price_idr) || 0),
          predicted_price_idr: Math.round(predPrice),
          min_predicted_price_idr: Math.round(minP),
          max_predicted_price_idr: Math.round(maxP),
          record_count: cnt,
          predicted_risk_tier: doc.dominant_risk_tier,
          tier_number: domTier,
        });
      }
    } else {
      for (const doc of sampleDocs) {
        if (doc.commodity_name) commoditySet.add(doc.commodity_name);
        const prov = (doc.province || "").trim();
        if (!prov) continue;

        const price = Number(doc.predicted_price_idr) || Number(doc.current_retail_price_idr) || 0;
        const tierNum = parseTierNumber(doc.predicted_risk_tier);

        let entry = provinceAccumulator.get(prov);
        if (!entry) {
          entry = {
            weightedPriceSum: 0,
            weightedTierSum: 0,
            totalCount: 0,
            minPrice: Infinity,
            maxPrice: 0,
            maxTier: 1,
            commodities: [],
          };
          provinceAccumulator.set(prov, entry);
        }
        entry.weightedPriceSum += price;
        entry.weightedTierSum += tierNum;
        entry.totalCount += 1;
        if (price < entry.minPrice) entry.minPrice = price;
        if (price > entry.maxPrice) entry.maxPrice = price;
        if (tierNum > entry.maxTier) entry.maxTier = tierNum;
        entry.commodities.push({
          commodity_name: doc.commodity_name,
          market_type: doc.market_type || "Pasar Eceran",
          current_retail_price_idr: Number(doc.current_retail_price_idr) || 0,
          predicted_price_idr: Number(doc.predicted_price_idr) || 0,
          record_count: 1,
          predicted_risk_tier: doc.predicted_risk_tier,
          tier_number: tierNum,
        });
      }
    }

    const tierLabelByNumber: Record<1 | 2 | 3 | 4, string> = {
      1: "Tier 1 - Stable Baseline",
      2: "Tier 2 - Moderate Price Drift",
      3: "Tier 3 - High Supply Strain",
      4: "Tier 4 - Severe Inflationary Spike",
    };

    const provinceMap: ProvinceMapSummary[] = Array.from(provinceAccumulator.entries())
      .map(([province, agg]) => {
        const count = agg.totalCount;
        const avg = count > 0 ? agg.weightedPriceSum / count : 0;
        const min = Number.isFinite(agg.minPrice) ? agg.minPrice : 0;
        const max = agg.maxPrice;
        const maxTier = Math.min(4, Math.max(1, agg.maxTier)) as 1 | 2 | 3 | 4;
        const avgTier = count > 0 ? agg.weightedTierSum / count : 1;
        const roundedTier = Math.min(4, Math.max(1, Math.round(avgTier))) as 1 | 2 | 3 | 4;

        return {
          province,
          sample_count: count,
          avg_price_idr: Math.round(avg),
          min_price_idr: Math.round(min),
          max_price_idr: Math.round(max),
          max_tier_number: maxTier,
          avg_tier_number: Number(avgTier.toFixed(2)),
          dominant_risk_tier: tierLabelByNumber[roundedTier],
          commodities: agg.commodities.sort((a, b) => b.tier_number - a.tier_number),
        };
      })
      .sort((a, b) => a.province.localeCompare(b.province, "id"));

    const payload: OverviewResponse = {
      total_records: totalRecords,
      risk_tier_summary: sortedRisk,
      regression_winner: regressionWinner,
      classification_winner: classificationWinner,
      tier4_avg_price_idr: tier4Row ? Number(tier4Row.avg_price_idr) : 0,
      tier4_total_records: tier4Row ? Number(tier4Row.total_records) : 0,
      high_risk_alerts: highRiskAlerts,
      province_map: provinceMap,
      available_commodities: Array.from(commoditySet).sort((a, b) => a.localeCompare(b, "id")),
      last_evaluated_utc: regressionWinner?.evaluated_at_utc || classificationWinner?.evaluated_at_utc || null,
    };

    return NextResponse.json(payload);
  } catch (error) {
    const formatted = formatMongoError(error);
    return NextResponse.json(formatted, { status: 503 });
  }
}
