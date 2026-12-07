import { NextRequest, NextResponse } from "next/server";
import { formatMongoError, getDatabase } from "@/lib/mongodb";
import { buildShoppingAdvice, inferUnitLabel, parseTierNumber } from "@/lib/format";
import type {
  RecommendationsResponse,
  SamplePredictionDoc,
  ShoppingRecommendationDoc,
  UnifiedShoppingItem,
} from "@/lib/types";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const tierParam = (searchParams.get("tier") || "").trim();
    const searchQuery = (searchParams.get("q") || searchParams.get("search") || "").trim().toLowerCase();
    const sourceParam = (searchParams.get("source") || "all").trim();
    const provinceParam = (searchParams.get("province") || "").trim().toLowerCase();

    const db = await getDatabase();

    const [recoDocs, sampleDocs] = await Promise.all([
      db
        .collection<ShoppingRecommendationDoc>("shopping_recommendations")
        .find({}, { projection: { _id: 0 } })
        .toArray(),
      db
        .collection<SamplePredictionDoc>("sample_predictions")
        .find({}, { projection: { _id: 0 } })
        .toArray(),
    ]);

    const normalizedSamples: UnifiedShoppingItem[] = sampleDocs.map((doc, idx) => {
      const actual = Number(doc.current_retail_price_idr) || 0;
      const predicted = Number(doc.predicted_price_idr) || 0;
      const diffPct = actual > 0 ? ((predicted - actual) / actual) * 100 : 0;
      const commodity = doc.commodity_name || `Komoditas #${idx + 1}`;
      const tierNum = parseTierNumber(doc.predicted_risk_tier);

      return {
        id: `sample-${idx + 1}`,
        source: "sample_predictions",
        commodity_name: commodity,
        province: doc.province || "Nasional",
        market_type: doc.market_type || "Pasar Eceran",
        actual_price_idr: actual,
        predicted_price_idr: predicted,
        price_diff_pct: Number(diffPct.toFixed(2)),
        actual_risk_tier: doc.inflation_spike_risk_tier || doc.predicted_risk_tier,
        predicted_risk_tier: doc.predicted_risk_tier,
        tier_number: tierNum,
        saran_belanja: buildShoppingAdvice(doc.predicted_risk_tier),
        unit_label: inferUnitLabel(commodity),
      };
    });

    const normalizedRecos: UnifiedShoppingItem[] = recoDocs.map((doc, idx) => {
      const actual = Number(doc.actual_price_idr) || 0;
      const predicted = Number(doc.predicted_price_idr) || 0;
      const diffPct = actual > 0 ? ((predicted - actual) / actual) * 100 : 0;
      const commodity =
        doc.commodity_name ||
        `Simulasi Komoditas ${doc.commodity_record_id ? `(${doc.commodity_record_id})` : `#${idx + 1}`}`;
      const tierNum = parseTierNumber(doc.predicted_risk_tier);

      return {
        id: `reco-${doc.commodity_record_id || idx + 1}`,
        source: "shopping_recommendations",
        commodity_name: commodity,
        record_code: doc.commodity_record_id,
        province: doc.province || "Nasional",
        market_type: doc.market_type || "Pasar Tradisional",
        actual_price_idr: actual,
        predicted_price_idr: predicted,
        price_diff_pct: Number(diffPct.toFixed(2)),
        actual_risk_tier: doc.actual_risk_tier || doc.predicted_risk_tier,
        predicted_risk_tier: doc.predicted_risk_tier,
        tier_number: tierNum,
        saran_belanja: doc.saran_belanja || buildShoppingAdvice(doc.predicted_risk_tier),
        unit_label: inferUnitLabel(commodity),
      };
    });

    // Combine with named commodity samples first, followed by pipeline recommendations
    const allItems = [...normalizedSamples, ...normalizedRecos];

    const tierCounts: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0 };
    const provinceSet = new Set<string>();
    for (const item of allItems) {
      tierCounts[String(item.tier_number)] = (tierCounts[String(item.tier_number)] || 0) + 1;
      if (item.province) provinceSet.add(item.province);
    }

    const allowedTiers = tierParam && tierParam.toLowerCase() !== "all"
      ? tierParam
          .split(",")
          .map((t) => parseTierNumber(t))
          .filter((n) => n >= 1 && n <= 4)
      : [];

    const filteredItems = allItems.filter((item) => {
      if (sourceParam !== "all" && item.source !== sourceParam) return false;
      if (allowedTiers.length > 0 && !allowedTiers.includes(item.tier_number)) return false;
      if (provinceParam && provinceParam !== "all" && item.province.toLowerCase() !== provinceParam) {
        return false;
      }
      if (searchQuery) {
        const haystack = [
          item.commodity_name,
          item.record_code || "",
          item.province,
          item.market_type,
          item.predicted_risk_tier,
          item.saran_belanja,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(searchQuery)) return false;
      }
      return true;
    });

    const payload: RecommendationsResponse = {
      shopping_recommendations: recoDocs,
      sample_predictions: sampleDocs,
      items: filteredItems,
      summary: {
        total_items: allItems.length,
        total_recommendations: recoDocs.length,
        total_samples: sampleDocs.length,
        tier_counts: tierCounts,
        provinces: Array.from(provinceSet).sort((a, b) => a.localeCompare(b, "id")),
      },
    };

    return NextResponse.json(payload);
  } catch (error) {
    const formatted = formatMongoError(error);
    return NextResponse.json(formatted, { status: 503 });
  }
}
