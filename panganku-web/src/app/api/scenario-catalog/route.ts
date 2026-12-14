import { NextRequest, NextResponse } from "next/server";
import { formatMongoError, getDatabase } from "@/lib/mongodb";
import {
  buildShoppingAdvice,
  getTierMeta,
  inferUnitLabel,
  parseTierNumber,
} from "@/lib/format";
import { DEFAULT_MARKET_SCENARIO } from "@/lib/scenarios";
import type { UnifiedShoppingItem } from "@/lib/types";

interface ProvinceCommodityPredictionDoc {
  province: string;
  commodity_name: string;
  record_count: number;
  avg_actual_price_idr: number;
  avg_predicted_price_idr: number;
  dominant_risk_tier: string;
}

interface MarketScenarioDoc {
  commodity_name: string;
  weather_shock_severity: string;
  consumer_purchasing_intensity: string;
  government_market_intervention: string;
  supply_pressure_index: number;
  market_intervention_effectiveness_score: number;
  primary_inflation_driver: string;
  predicted_price_idr: number;
  baseline_normal_price_idr: number;
  scenario_price_multiplier: number;
  predicted_risk_tier: string;
}

interface MarketTypeMultiplierDoc {
  market_type: string;
  avg_price_idr: number;
  price_multiplier: number;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const province = (searchParams.get("province") || DEFAULT_MARKET_SCENARIO.province).trim();
    const marketType = (searchParams.get("market_type") || DEFAULT_MARKET_SCENARIO.marketType).trim();
    const weather = (searchParams.get("weather") || DEFAULT_MARKET_SCENARIO.weather).trim();
    const demand = (searchParams.get("demand") || DEFAULT_MARKET_SCENARIO.demand).trim();
    const intervention = (
      searchParams.get("intervention") || DEFAULT_MARKET_SCENARIO.intervention
    ).trim();
    const searchQuery = (searchParams.get("q") || "").trim().toLowerCase();
    const tierParam = (searchParams.get("tier") || "all").trim();

    const db = await getDatabase();

    const [provDocs, scenarioDocs, marketMultDocs] = await Promise.all([
      db
        .collection<ProvinceCommodityPredictionDoc>("province_commodity_predictions")
        .find({}, { projection: { _id: 0 } })
        .toArray(),
      db
        .collection<MarketScenarioDoc>("market_scenario_predictions")
        .find(
          {
            weather_shock_severity: weather,
            consumer_purchasing_intensity: demand,
            government_market_intervention: intervention,
          },
          { projection: { _id: 0 } }
        )
        .toArray(),
      db
        .collection<MarketTypeMultiplierDoc>("market_type_multipliers")
        .find({}, { projection: { _id: 0 } })
        .toArray(),
    ]);

    const provinceList = Array.from(new Set(provDocs.map((d) => d.province))).sort((a, b) =>
      a.localeCompare(b, "id")
    );

    const mktEntry = marketMultDocs.find((m) => m.market_type === marketType);
    const marketMult = mktEntry ? Number(mktEntry.price_multiplier) || 1.0 : 1.0;

    // Build baseline price per commodity for selected province (with national avg fallback)
    const provSelected = provDocs.filter(
      (d) => d.province.toLowerCase() === province.toLowerCase()
    );
    const baseByCommodity = new Map<
      string,
      { actual: number; predicted: number; tier: string }
    >();
    for (const d of provSelected) {
      baseByCommodity.set(d.commodity_name, {
        actual: Number(d.avg_actual_price_idr) || 0,
        predicted: Number(d.avg_predicted_price_idr) || 0,
        tier: d.dominant_risk_tier || "Tier 1 - Stable Baseline",
      });
    }

    // Fallback for any commodity not in selected province
    const natGrouped = new Map<string, { act: number; pred: number; cnt: number; tier: string }>();
    for (const d of provDocs) {
      if (baseByCommodity.has(d.commodity_name)) continue;
      const cur = natGrouped.get(d.commodity_name) || {
        act: 0,
        pred: 0,
        cnt: 0,
        tier: d.dominant_risk_tier,
      };
      cur.act += Number(d.avg_actual_price_idr) || 0;
      cur.pred += Number(d.avg_predicted_price_idr) || 0;
      cur.cnt += 1;
      natGrouped.set(d.commodity_name, cur);
    }
    for (const [cname, agg] of natGrouped.entries()) {
      baseByCommodity.set(cname, {
        actual: Math.round(agg.act / agg.cnt),
        predicted: Math.round(agg.pred / agg.cnt),
        tier: agg.tier,
      });
    }

    const scenarioByCommodity = new Map<string, MarketScenarioDoc>();
    for (const s of scenarioDocs) {
      scenarioByCommodity.set(s.commodity_name, s);
    }

    const allCommodities = Array.from(
      new Set([...baseByCommodity.keys(), ...scenarioByCommodity.keys()])
    ).sort((a, b) => a.localeCompare(b, "id"));

    const tierCounts: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0 };
    const allItems: UnifiedShoppingItem[] = [];

    let spiSum = 0;
    let intervSum = 0;
    let driverSample = "Normal-Equilibrium";
    let scenarioHits = 0;

    for (const cname of allCommodities) {
      const base = baseByCommodity.get(cname);
      const scen = scenarioByCommodity.get(cname);

      const baseActual = Math.round((base?.actual || scen?.baseline_normal_price_idr || 25000) * marketMult);
      const scenMult = scen ? Number(scen.scenario_price_multiplier) || 1.0 : 1.0;
      const predictedPrice = Math.round(
        (base?.predicted || scen?.predicted_price_idr || baseActual) * marketMult * scenMult
      );
      const diffPct =
        baseActual > 0 ? Number((((predictedPrice - baseActual) / baseActual) * 100).toFixed(2)) : 0;

      const predictedTier = scen?.predicted_risk_tier || base?.tier || "Tier 1 - Stable Baseline";
      const tierNum = parseTierNumber(predictedTier);
      tierCounts[String(tierNum)] = (tierCounts[String(tierNum)] || 0) + 1;

      if (scen) {
        spiSum += Number(scen.supply_pressure_index) || 0;
        intervSum += Number(scen.market_intervention_effectiveness_score) || 0;
        driverSample = scen.primary_inflation_driver || driverSample;
        scenarioHits += 1;
      }

      const interventionBonus =
        intervention !== "Tidak Ada Intervensi Pasar" && tierNum <= 2
          ? ` Intervensi (${intervention}) membantu meredam lonjakan harga.`
          : "";

      allItems.push({
        id: `scen-${province}-${cname}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        source: "sample_predictions",
        commodity_name: cname,
        province,
        market_type: marketType,
        actual_price_idr: baseActual,
        predicted_price_idr: predictedPrice,
        price_diff_pct: diffPct,
        actual_risk_tier: base?.tier || predictedTier,
        predicted_risk_tier: predictedTier,
        tier_number: tierNum,
        saran_belanja: `${buildShoppingAdvice(predictedTier)}${interventionBonus}`,
        unit_label: inferUnitLabel(cname),
      });
    }

    // Dominant overall tier for the scenario banner
    const avgTierNum =
      allItems.length > 0
        ? allItems.reduce((s, i) => s + i.tier_number, 0) / allItems.length
        : 1;
    const dominantNum = Math.min(4, Math.max(1, Math.round(avgTierNum))) as 1 | 2 | 3 | 4;
    const tierFullMap: Record<1 | 2 | 3 | 4, string> = {
      1: "Tier 1 - Stable Baseline",
      2: "Tier 2 - Moderate Price Drift",
      3: "Tier 3 - High Supply Strain",
      4: "Tier 4 - Severe Inflationary Spike",
    };
    const dominantTierStr = tierFullMap[dominantNum];
    const dominantMeta = getTierMeta(dominantTierStr);

    const allowedTiers =
      tierParam && tierParam.toLowerCase() !== "all"
        ? tierParam
            .split(",")
            .map((t) => parseTierNumber(t))
            .filter((n) => n >= 1 && n <= 4)
        : [];

    const filteredItems = allItems.filter((item) => {
      if (allowedTiers.length > 0 && !allowedTiers.includes(item.tier_number)) return false;
      if (searchQuery) {
        const hay = `${item.commodity_name} ${item.saran_belanja} ${item.predicted_risk_tier}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    });

    return NextResponse.json({
      scenario: {
        province,
        market_type: marketType,
        weather,
        demand,
        intervention,
        dominant_risk_tier: dominantTierStr,
        dominant_friendly_label: dominantMeta.friendlyLabel,
        dominant_friendly_hint: dominantMeta.friendlyHint,
        dominant_tier_number: dominantNum,
        avg_supply_pressure_index:
          scenarioHits > 0 ? Number((spiSum / scenarioHits).toFixed(2)) : 4.5,
        avg_intervention_score:
          scenarioHits > 0 ? Number((intervSum / scenarioHits).toFixed(2)) : 2.7,
        primary_inflation_driver: driverSample,
        market_price_multiplier: marketMult,
      },
      items: filteredItems,
      summary: {
        total_items: allItems.length,
        tier_counts: tierCounts,
        provinces: provinceList,
      },
    });
  } catch (error) {
    const formatted = formatMongoError(error);
    return NextResponse.json(formatted, { status: 503 });
  }
}
