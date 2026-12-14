"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, MapPin, Search, X } from "lucide-react";
import rawGeoJson from "@/data/indonesia-provinces.json";
import { TierBadge } from "@/components/StatusComponents";
import { formatRupiah, getTierMeta } from "@/lib/format";
import type { ProvinceCommodityPoint, ProvinceMapSummary } from "@/lib/types";

interface GeoFeature {
  type: "Feature";
  properties: {
    Propinsi?: string;
    kode?: number;
  };
  geometry: {
    type: "Polygon" | "MultiPolygon";
    coordinates: number[][][] | number[][][][];
  };
}

const GEO_FEATURES = (rawGeoJson as { features: GeoFeature[] }).features;

const GEO_TO_DB_PROVINCE: Record<string, string> = {
  "DI. ACEH": "Aceh",
  "SUMATERA UTARA": "Sumatera Utara",
  "SUMATERA BARAT": "Sumatera Barat",
  RIAU: "Riau",
  JAMBI: "Jambi",
  "SUMATERA SELATAN": "Sumatera Selatan",
  BENGKULU: "Bengkulu",
  LAMPUNG: "Lampung",
  "BANGKA BELITUNG": "Bangka Belitung",
  PROBANTEN: "Banten",
  "DKI JAKARTA": "DKI Jakarta",
  "JAWA BARAT": "Jawa Barat",
  "JAWA TENGAH": "Jawa Tengah",
  "DAERAH ISTIMEWA YOGYAKARTA": "DI Yogyakarta",
  "JAWA TIMUR": "Jawa Timur",
  BALI: "Bali",
  "NUSATENGGARA BARAT": "Nusa Tenggara Barat",
  "NUSA TENGGARA TIMUR": "Nusa Tenggara Timur",
  "KALIMANTAN BARAT": "Kalimantan Barat",
  "KALIMANTAN TENGAH": "Kalimantan Tengah",
  "KALIMANTAN SELATAN": "Kalimantan Selatan",
  "KALIMANTAN TIMUR": "Kalimantan Timur",
  "SULAWESI UTARA": "Sulawesi Utara",
  "SULAWESI TENGAH": "Sulawesi Tengah",
  "SULAWESI SELATAN": "Sulawesi Selatan",
  "SULAWESI TENGGARA": "Sulawesi Tenggara",
  GORONTALO: "Gorontalo",
  MALUKU: "Maluku",
  "MALUKU UTARA": "Maluku Utara",
  "IRIAN JAYA BARAT": "Papua Barat Daya",
  "IRIAN JAYA TENGAH": "Papua Tengah",
  "IRIAN JAYA TIMUR": "Papua",
};

const SVG_W = 960;
const SVG_H = 360;
const LON_MIN = 94.8;
const LON_MAX = 141.3;
const LAT_MIN = -11.3;
const LAT_MAX = 6.2;

function projectPoint(lon: number, lat: number): [number, number] {
  const x = ((lon - LON_MIN) / (LON_MAX - LON_MIN)) * SVG_W;
  const y = ((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * SVG_H;
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

function ringToPath(ring: number[][]): string {
  if (!ring.length) return "";
  return (
    ring
      .map((pt, idx) => {
        const [x, y] = projectPoint(pt[0], pt[1]);
        return `${idx === 0 ? "M" : "L"}${x},${y}`;
      })
      .join(" ") + " Z"
  );
}

function geometryToPath(geometry: GeoFeature["geometry"]): string {
  if (geometry.type === "Polygon") {
    return (geometry.coordinates as number[][][]).map(ringToPath).join(" ");
  }
  return (geometry.coordinates as number[][][][])
    .flatMap((poly) => poly.map(ringToPath))
    .join(" ");
}

const PROJECTED_PATHS = GEO_FEATURES.map((feat, idx) => {
  const rawName = (feat.properties.Propinsi || "").trim().toUpperCase();
  const provinceName = GEO_TO_DB_PROVINCE[rawName] || rawName;
  return {
    id: `${rawName}-${idx}`,
    provinceName,
    d: geometryToPath(feat.geometry),
  };
});

interface ComputedProvinceView {
  province: string;
  sample_count: number;
  avg_price_idr: number;
  min_price_idr: number;
  max_price_idr: number;
  dominant_risk_tier: string;
  tier_number: 1 | 2 | 3 | 4;
  commodities: ProvinceCommodityPoint[];
}

export default function IndonesiaMapPanel({
  provinceMap,
  availableCommodities,
}: {
  provinceMap: ProvinceMapSummary[];
  availableCommodities: string[];
}) {
  const [selectedCommodity, setSelectedCommodity] = useState<string>("ALL");
  const [selectedProvince, setSelectedProvince] = useState<string>("Jawa Timur");
  const [hoveredProvince, setHoveredProvince] = useState<string | null>(null);
  const [provinceSearch, setProvinceSearch] = useState("");
  const [sortBy, setSortBy] = useState<"name" | "cheapest" | "priciest" | "risk">("name");

  const computedByProvince = useMemo(() => {
    const map = new Map<string, ComputedProvinceView>();
    const tierLabelByNumber: Record<1 | 2 | 3 | 4, string> = {
      1: "Tier 1 - Stable Baseline",
      2: "Tier 2 - Moderate Price Drift",
      3: "Tier 3 - High Supply Strain",
      4: "Tier 4 - Severe Inflationary Spike",
    };

    for (const p of provinceMap) {
      const filteredCommodities =
        selectedCommodity === "ALL"
          ? p.commodities
          : p.commodities.filter((c) => c.commodity_name === selectedCommodity);

      if (filteredCommodities.length === 0) continue;

      const totalCount = filteredCommodities.reduce((a, c) => a + (c.record_count || 1), 0);
      const weightedPrice = filteredCommodities.reduce(
        (a, c) => a + (c.predicted_price_idr || c.current_retail_price_idr) * (c.record_count || 1),
        0
      );
      const weightedTier = filteredCommodities.reduce(
        (a, c) => a + c.tier_number * (c.record_count || 1),
        0
      );
      const avg = Math.round(weightedPrice / totalCount);
      const min = Math.round(
        Math.min(...filteredCommodities.map((c) => c.min_predicted_price_idr ?? c.predicted_price_idr))
      );
      const max = Math.round(
        Math.max(...filteredCommodities.map((c) => c.max_predicted_price_idr ?? c.predicted_price_idr))
      );
      const avgTier = weightedTier / totalCount;
      const tierNum = Math.min(4, Math.max(1, Math.round(avgTier))) as 1 | 2 | 3 | 4;

      map.set(p.province, {
        province: p.province,
        sample_count: totalCount,
        avg_price_idr: avg,
        min_price_idr: min,
        max_price_idr: max,
        dominant_risk_tier: tierLabelByNumber[tierNum],
        tier_number: tierNum,
        commodities: filteredCommodities,
      });
    }
    return map;
  }, [provinceMap, selectedCommodity]);

  const sortedProvinceList = useMemo(() => {
    const q = provinceSearch.trim().toLowerCase();
    const list = Array.from(computedByProvince.values()).filter((p) =>
      q ? p.province.toLowerCase().includes(q) : true
    );
    list.sort((a, b) => {
      if (sortBy === "cheapest") return a.avg_price_idr - b.avg_price_idr;
      if (sortBy === "priciest") return b.avg_price_idr - a.avg_price_idr;
      if (sortBy === "risk") {
        return b.tier_number - a.tier_number || b.avg_price_idr - a.avg_price_idr;
      }
      return a.province.localeCompare(b.province, "id");
    });
    return list;
  }, [computedByProvince, provinceSearch, sortBy]);

  const activeProvinceData = useMemo(() => {
    if (selectedProvince && computedByProvince.has(selectedProvince)) {
      return computedByProvince.get(selectedProvince) || null;
    }
    return sortedProvinceList[0] || null;
  }, [selectedProvince, computedByProvince, sortedProvinceList]);

  const nationalStats = useMemo(() => {
    const vals = Array.from(computedByProvince.values());
    if (vals.length === 0) return { avg: 0, min: 0, max: 0 };
    const totalCount = vals.reduce((s, p) => s + p.sample_count, 0);
    const weightedAvg =
      totalCount > 0
        ? Math.round(vals.reduce((s, p) => s + p.avg_price_idr * p.sample_count, 0) / totalCount)
        : 0;
    const min = Math.min(...vals.map((p) => p.min_price_idr));
    const max = Math.max(...vals.map((p) => p.max_price_idr));
    return { avg: weightedAvg, min, max };
  }, [computedByProvince]);

  const hoveredData = hoveredProvince ? computedByProvince.get(hoveredProvince) || null : null;
  const allProvinceNames = useMemo(
    () => Array.from(computedByProvince.keys()).sort((a, b) => a.localeCompare(b, "id")),
    [computedByProvince]
  );

  return (
    <section className="space-y-6">
      {/* Compact Centered Pill Controls Row (directly matching reference screenshot) */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <select
          aria-label="Pilih Komoditas untuk Peta"
          value={selectedCommodity}
          onChange={(e) => setSelectedCommodity(e.target.value)}
          className="rounded-full border border-[#DFDCD2] bg-white px-4 py-2 text-xs font-medium text-[#14171A] shadow-2xs transition-colors hover:border-[#BDB8AA] focus:border-emerald-600 focus:outline-none"
        >
          <option value="ALL">Semua Komoditas ({availableCommodities.length})</option>
          {availableCommodities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Pilih Provinsi pada Peta"
          value={activeProvinceData?.province || selectedProvince}
          onChange={(e) => setSelectedProvince(e.target.value)}
          className="rounded-full border border-[#DFDCD2] bg-white px-4 py-2 text-xs font-medium text-[#14171A] shadow-2xs transition-colors hover:border-[#BDB8AA] focus:border-emerald-600 focus:outline-none"
        >
          {allProvinceNames.map((provName) => (
            <option key={provName} value={provName}>
              {provName}
            </option>
          ))}
        </select>

        {activeProvinceData && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 px-3.5 py-2 text-xs font-semibold text-emerald-900 tabular-nums">
            <MapPin className="h-3.5 w-3.5 text-emerald-600" />
            <span>Harga: {formatRupiah(activeProvinceData.avg_price_idr)}</span>
          </div>
        )}

        <div className="inline-flex items-center rounded-full border border-[#E6E3DA] bg-[#F1EFE9] px-3.5 py-2 text-xs font-medium text-[#5B616A] tabular-nums">
          Rata-rata Nasional: {formatRupiah(nationalStats.avg)}
        </div>

        {selectedCommodity !== "ALL" && (
          <button
            type="button"
            onClick={() => setSelectedCommodity("ALL")}
            className="inline-flex items-center gap-1 rounded-full border border-[#DFDCD2] bg-white px-3 py-2 text-xs font-medium text-[#5B616A] hover:text-[#14171A]"
          >
            <X className="h-3 w-3" />
            Reset
          </button>
        )}
      </div>

      {/* Borderless Open Floating Indonesia SVG Map directly on canvas */}
      <div className="mx-auto max-w-5xl">
        {/* Fixed-height hover readout (never causes layout shift) */}
        <div className="mb-1 flex h-8 items-center justify-center overflow-hidden">
          {hoveredData ? (
            <div className="inline-flex max-w-full items-center gap-2.5 overflow-hidden rounded-full border border-[#DFDCD2] bg-white px-3.5 py-1 text-xs whitespace-nowrap shadow-xs">
              <span className="truncate font-bold text-[#14171A]">{hoveredData.province}</span>
              <span className="shrink-0 font-semibold text-emerald-700 tabular-nums">
                {formatRupiah(hoveredData.avg_price_idr)}
              </span>
              <span className="hidden shrink-0 sm:inline-flex">
                <TierBadge tier={hoveredData.dominant_risk_tier} friendly showTierCode />
              </span>
              <span className="shrink-0 font-mono text-[10px] text-[#727780]">
                ({hoveredData.sample_count} data)
              </span>
            </div>
          ) : hoveredProvince ? (
            <div className="inline-flex items-center gap-2 rounded-full border border-[#DFDCD2] bg-white px-3.5 py-1 text-xs whitespace-nowrap text-[#6B7078]">
              <span className="font-semibold text-[#14171A]">{hoveredProvince}</span>
              <span>Belum ada sampel untuk filter ini</span>
            </div>
          ) : (
            <span className="font-mono text-[11px] text-[#8B9098]">
              Arahkan kursor atau klik provinsi pada peta
            </span>
          )}
        </div>

        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="mx-auto h-auto w-full select-none"
          role="img"
          aria-label="Peta Choropleth Risiko Inflasi & Harga Sembako Indonesia"
          onMouseLeave={() => setHoveredProvince(null)}
        >
          {PROJECTED_PATHS.map((item) => {
            const pData = computedByProvince.get(item.provinceName);
            const isSelected = activeProvinceData?.province === item.provinceName;
            const isHovered = hoveredProvince === item.provinceName;

            let fill = "#E2DFD7";
            if (pData) {
              fill = getTierMeta(pData.dominant_risk_tier).hex;
            }

            return (
              <path
                key={item.id}
                d={item.d}
                fill={fill}
                fillOpacity={pData ? (isSelected || isHovered ? 1 : 0.88) : 0.72}
                stroke={isSelected ? "#14171A" : "#F7F6F2"}
                strokeWidth={isSelected ? 1.8 : 0.9}
                className="cursor-pointer transition-opacity duration-150"
                onMouseEnter={() => setHoveredProvince(item.provinceName)}
                onClick={() => {
                  if (pData) setSelectedProvince(item.provinceName);
                }}
              />
            );
          })}
        </svg>

        {/* Minimal Divider & Segmented Legend Bar directly under open map (matching screenshot!) */}
        <div className="mt-4 flex flex-col items-start justify-between gap-3 border-t border-[#E6E3DA] pt-3 sm:flex-row sm:items-center">
          <div>
            <p className="font-editorial text-sm font-semibold text-[#14171A]">
              {selectedCommodity === "ALL"
                ? `Semua Komoditas Sembako (${computedByProvince.size} Provinsi)`
                : `${selectedCommodity} (${computedByProvince.size} Provinsi)`}
            </p>
            <p className="font-mono text-[11px] text-[#727780] tabular-nums">
              Rentang Nasional: {formatRupiah(nationalStats.min)} &ndash;{" "}
              {formatRupiah(nationalStats.max)}
            </p>
          </div>

          {/* Segmented Color Bar + Labels */}
          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <div className="flex h-2 w-56 overflow-hidden rounded-full">
              <span className="flex-1" style={{ backgroundColor: "#059669" }} />
              <span className="flex-1" style={{ backgroundColor: "#2563EB" }} />
              <span className="flex-1" style={{ backgroundColor: "#D97706" }} />
              <span className="flex-1" style={{ backgroundColor: "#DC2626" }} />
              <span className="flex-1" style={{ backgroundColor: "#D4D0C5" }} />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[10px] text-[#6B7078]">
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: "#059669" }}
                />
                Stabil (T1)
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: "#2563EB" }}
                />
                Naik Tipis (T2)
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: "#D97706" }}
                />
                Lagi Mahal (T3)
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: "#DC2626" }}
                />
                Lonjakan (T4)
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: "#D4D0C5" }}
                />
                Kosong
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Separate White Card Below: Tabel Pantauan Harga 38 Provinsi + Detail Provinsi */}
      <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] sm:p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Province Grid */}
          <div className="lg:col-span-7">
            <div className="flex flex-col items-start justify-between gap-2.5 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-blue-600" />
                <h3 className="text-sm font-bold text-[#14171A]">
                  Tabel Pantauan Harga {sortedProvinceList.length} Provinsi
                </h3>
              </div>
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <div className="relative flex-1 sm:w-44">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#7A7F88]" />
                  <input
                    type="text"
                    value={provinceSearch}
                    onChange={(e) => setProvinceSearch(e.target.value)}
                    placeholder="Cari provinsi..."
                    className="w-full rounded-full border border-[#DFDCD2] bg-[#FAF9F5] py-1 pr-3 pl-8 text-xs text-[#14171A] focus:border-emerald-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="inline-flex rounded-full border border-[#DFDCD2] bg-[#F4F3EE] p-0.5 text-[10px] font-semibold">
                  {(
                    [
                      ["name", "A-Z"],
                      ["cheapest", "Termurah"],
                      ["priciest", "Termahal"],
                      ["risk", "Risiko"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSortBy(key)}
                      className={`rounded-full px-2.5 py-1 transition-colors ${
                        sortBy === key
                          ? "bg-[#18181B] text-white"
                          : "text-[#5B616A] hover:text-[#14171A]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div
              className="mt-4 grid grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3"
              style={{ maxHeight: "420px" }}
            >
              {sortedProvinceList.map((prov) => {
                const isActive = activeProvinceData?.province === prov.province;
                const meta = getTierMeta(prov.dominant_risk_tier);
                return (
                  <button
                    key={prov.province}
                    type="button"
                    onClick={() => setSelectedProvince(prov.province)}
                    style={
                      isActive
                        ? {
                            backgroundColor: "#2563EB",
                            borderColor: "#2563EB",
                            color: "#FFFFFF",
                          }
                        : undefined
                    }
                    className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      isActive
                        ? "shadow-xs"
                        : "border-[#E6E3DA] bg-[#FCFBF8] text-[#14171A] hover:border-[#BDB8AA]"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 truncate text-[11px] font-semibold">
                        <span
                          className="inline-block h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: isActive ? "#FFFFFF" : meta.hex }}
                        />
                        <span className="truncate">{prov.province}</span>
                      </span>
                      <span
                        className="font-mono text-[9px]"
                        style={{ color: isActive ? "#DBEAFE" : "#727780" }}
                      >
                        {prov.sample_count}x
                      </span>
                    </div>
                    <span
                      className="mt-1 text-xs font-bold tabular-nums"
                      style={{ color: isActive ? "#FFFFFF" : "#14171A" }}
                    >
                      {formatRupiah(prov.avg_price_idr)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Active Province Detail */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#ECEAE3] bg-[#FAF9F5] p-5 lg:col-span-5">
            {activeProvinceData ? (
              <>
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
                        <MapPin className="h-3 w-3" />
                        Detail Provinsi Terpilih
                      </span>
                      <h3 className="mt-1 font-editorial text-2xl font-semibold text-[#14171A]">
                        {activeProvinceData.province}
                      </h3>
                    </div>
                    <TierBadge
                      tier={activeProvinceData.dominant_risk_tier}
                      friendly
                      showTierCode
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[#E6E3DA] bg-white p-3 text-center tabular-nums">
                    <div>
                      <span className="block font-mono text-[9px] text-[#727780] uppercase">
                        Minimum
                      </span>
                      <span className="text-xs font-bold text-[#14171A]">
                        {formatRupiah(activeProvinceData.min_price_idr)}
                      </span>
                    </div>
                    <div className="border-x border-[#E2DFD7]">
                      <span className="block font-mono text-[9px] text-[#727780] uppercase">
                        Rata-rata
                      </span>
                      <span className="text-xs font-bold text-emerald-700">
                        {formatRupiah(activeProvinceData.avg_price_idr)}
                      </span>
                    </div>
                    <div>
                      <span className="block font-mono text-[9px] text-[#727780] uppercase">
                        Maksimum
                      </span>
                      <span className="text-xs font-bold text-[#14171A]">
                        {formatRupiah(activeProvinceData.max_price_idr)}
                      </span>
                    </div>
                  </div>

                  <p className="mt-4 font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
                    Prediksi Komoditas di {activeProvinceData.province}
                  </p>
                  <div
                    className="mt-2 space-y-2 overflow-y-auto pr-1"
                    style={{ maxHeight: "230px" }}
                  >
                    {activeProvinceData.commodities.map((c, i) => (
                      <div
                        key={`${c.commodity_name}-${i}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#E6E3DA] bg-white px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#14171A]">
                            {c.commodity_name}
                          </p>
                          <p className="truncate text-[10px] text-[#6B7078]">{c.market_type}</p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="font-bold text-[#14171A]">
                            {formatRupiah(c.predicted_price_idr)}
                          </p>
                          <p
                            className="font-mono text-[10px] font-semibold"
                            style={{ color: getTierMeta(c.predicted_risk_tier).hex }}
                          >
                            {getTierMeta(c.predicted_risk_tier).friendlyLabel}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <Link
                  href={`/belanja?province=${encodeURIComponent(activeProvinceData.province)}`}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                >
                  <span>Belanja Komoditas di {activeProvinceData.province}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            ) : (
              <div className="py-10 text-center text-xs text-[#6B7078]">
                Pilih provinsi untuk melihat detail komoditas.
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
