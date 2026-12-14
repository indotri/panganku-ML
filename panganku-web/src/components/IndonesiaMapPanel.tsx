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

  const hoveredData = hoveredProvince ? computedByProvince.get(hoveredProvince) || null : null;

  return (
    <section className="rounded-2xl border border-[#E6E3DA] bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] sm:p-7">
      {/* Header & Commodity Filter Pill Row */}
      <div className="flex flex-col items-start justify-between gap-4 border-b border-[#F0EDE6] pb-5 lg:flex-row lg:items-center">
        <div>
          <p className="font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
            Peta Sebaran Harga &amp; Risiko Nasional
          </p>
          <h2 className="mt-1 font-editorial text-2xl font-semibold text-[#14171A]">
            Peta Pantauan Harga Sembako per Provinsi
          </h2>
          <p className="mt-1 text-xs text-[#6B7078]">
            Menampilkan {computedByProvince.size} provinsi dari hasil prediksi penuh model produksi HDFS
            di MongoDB (10.000 observasi). Klik provinsi untuk melihat rincian harga komoditasnya.
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 lg:w-auto">
          <select
            aria-label="Pilih Komoditas untuk Peta"
            value={selectedCommodity}
            onChange={(e) => setSelectedCommodity(e.target.value)}
            className="w-full rounded-full border border-[#DFDCD2] bg-[#FAF9F5] px-4 py-2 text-xs font-semibold text-[#14171A] focus:border-emerald-600 focus:bg-white focus:outline-none sm:w-auto"
          >
            <option value="ALL">Semua Komoditas ({availableCommodities.length})</option>
            {availableCommodities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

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
      </div>

      {/* SVG Choropleth Indonesia Map */}
      <div className="relative mt-5 overflow-hidden rounded-2xl border border-[#ECEAE3] bg-gradient-to-b from-[#FAF9F5] to-[#F3F1EA] p-3 sm:p-5">
        {/* Fixed-height status & legend bar so SVG never shifts vertically on hover */}
        <div className="mb-3 flex flex-col gap-2 lg:h-9 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex h-9 min-w-0 items-center overflow-hidden">
            {hoveredData ? (
              <div className="inline-flex max-w-full items-center gap-2.5 overflow-hidden rounded-full border border-[#DFDCD2] bg-white px-3.5 py-1 text-xs whitespace-nowrap shadow-xs">
                <span className="truncate font-bold text-[#14171A]">{hoveredData.province}</span>
                <span className="shrink-0 font-semibold text-emerald-700 tabular-nums">
                  Rata-rata {formatRupiah(hoveredData.avg_price_idr)}
                </span>
                <span className="hidden shrink-0 sm:inline-flex">
                  <TierBadge tier={hoveredData.dominant_risk_tier} compact />
                </span>
                <span className="shrink-0 font-mono text-[10px] text-[#727780]">
                  ({hoveredData.sample_count} data)
                </span>
              </div>
            ) : hoveredProvince ? (
              <div className="inline-flex max-w-full items-center gap-2 overflow-hidden rounded-full border border-[#DFDCD2] bg-white px-3.5 py-1 text-xs whitespace-nowrap text-[#6B7078]">
                <span className="truncate font-semibold text-[#14171A]">{hoveredProvince}</span>
                <span className="truncate">Belum ada sampel untuk filter komoditas ini</span>
              </div>
            ) : (
              <span className="truncate font-mono text-[11px] text-[#727780]">
                Arahkan kursor atau klik provinsi di peta untuk melihat detail harga
              </span>
            )}
          </div>

          {/* Legend */}
          <div className="flex shrink-0 flex-wrap items-center gap-3 text-[11px] text-[#5B616A]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: "#059669" }}
              />
              <span>Tier 1</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: "#2563EB" }}
              />
              <span>Tier 2</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: "#D97706" }}
              />
              <span>Tier 3</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: "#DC2626" }}
              />
              <span>Tier 4</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px] border border-[#C6C1B5]"
                style={{ backgroundColor: "#E2DFD7" }}
              />
              <span>Kosong</span>
            </span>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="h-auto w-full select-none"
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
                fillOpacity={pData ? (isSelected || isHovered ? 1 : 0.84) : 0.75}
                stroke={isSelected ? "#14171A" : "#FFFFFF"}
                strokeWidth={isSelected ? 1.8 : 0.8}
                className="cursor-pointer transition-opacity duration-150"
                onMouseEnter={() => setHoveredProvince(item.provinceName)}
                onClick={() => {
                  if (pData) setSelectedProvince(item.provinceName);
                }}
              />
            );
          })}
        </svg>
      </div>

      {/* Selected Province Detail Bar + Province Cards Grid (matching Screenshot's Tabel Pantauan Harga) */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Province Grid */}
        <div className="rounded-2xl border border-[#ECEAE3] bg-[#FAF9F5] p-4 lg:col-span-7">
          <div className="flex flex-col items-start justify-between gap-2.5 sm:flex-row sm:items-center">
            <h3 className="text-xs font-bold tracking-wide text-[#14171A] uppercase">
              Pantauan Harga per Provinsi ({sortedProvinceList.length})
            </h3>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <div className="relative flex-1 sm:w-44">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#7A7F88]" />
                <input
                  type="text"
                  value={provinceSearch}
                  onChange={(e) => setProvinceSearch(e.target.value)}
                  placeholder="Cari provinsi..."
                  className="w-full rounded-full border border-[#DFDCD2] bg-white py-1 pr-3 pl-8 text-xs text-[#14171A] focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div className="inline-flex rounded-full border border-[#DFDCD2] bg-white p-0.5 text-[10px] font-semibold">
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

          <div className="mt-3 grid max-h-64 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
            {sortedProvinceList.map((prov) => {
              const isActive = activeProvinceData?.province === prov.province;
              const meta = getTierMeta(prov.dominant_risk_tier);
              return (
                <button
                  key={prov.province}
                  type="button"
                  onClick={() => setSelectedProvince(prov.province)}
                  className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-all ${
                    isActive
                      ? "border-[#18181B] bg-[#18181B] text-white shadow-xs"
                      : "border-[#E6E3DA] bg-white text-[#14171A] hover:border-[#BDB8AA]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 truncate text-[11px] font-semibold">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: meta.hex }}
                      />
                      <span className="truncate">{prov.province}</span>
                    </span>
                    <span
                      className={`font-mono text-[9px] ${
                        isActive ? "text-white/75" : "text-[#727780]"
                      }`}
                    >
                      {prov.sample_count}x
                    </span>
                  </div>
                  <span
                    className={`mt-1 text-xs font-bold tabular-nums ${
                      isActive ? "text-emerald-300" : "text-[#14171A]"
                    }`}
                  >
                    {formatRupiah(prov.avg_price_idr)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Active Province Detail Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#E6E3DA] bg-white p-5 lg:col-span-5">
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
                  <TierBadge tier={activeProvinceData.dominant_risk_tier} compact />
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#F7F6F2] p-3 text-center tabular-nums">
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
                  Sampel Komoditas di {activeProvinceData.province}
                </p>
                <div className="mt-2 max-h-36 space-y-2 overflow-y-auto pr-1">
                  {activeProvinceData.commodities.map((c, i) => (
                    <div
                      key={`${c.commodity_name}-${i}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#F0EDE6] px-3 py-2 text-xs"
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
                          {getTierMeta(c.predicted_risk_tier).shortLabel}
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
    </section>
  );
}
