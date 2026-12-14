"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Check,
  ChefHat,
  Filter,
  Info,
  Loader2,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Search,
  ShoppingBasket,
  SlidersHorizontal,
  Sparkles,
  Store,
  Trash2,
  Wallet,
} from "lucide-react";
import MarketScenarioBar from "@/components/MarketScenarioBar";
import {
  KpiGridSkeleton,
  MintInsightCallout,
  MongoErrorState,
  PanelSkeleton,
  TierBadge,
} from "@/components/StatusComponents";
import { formatNumber, formatRupiah, getTierMeta } from "@/lib/format";
import {
  DEFAULT_MARKET_SCENARIO,
  type MarketScenarioState,
} from "@/lib/scenarios";
import type {
  CartItemInput,
  RecipeSuggestionResponse,
  RecommendationsResponse,
  UnifiedShoppingItem,
} from "@/lib/types";

interface ApiError {
  message: string;
  detail?: string;
  hint?: string;
}

interface ScenarioCatalogResponse {
  scenario: {
    province: string;
    market_type: string;
    weather: string;
    demand: string;
    intervention: string;
    dominant_risk_tier: string;
    dominant_friendly_label: string;
    dominant_friendly_hint: string;
    dominant_tier_number: 1 | 2 | 3 | 4;
    avg_supply_pressure_index: number;
    avg_intervention_score: number;
    primary_inflation_driver: string;
    market_price_multiplier: number;
  };
  items: UnifiedShoppingItem[];
  summary: {
    total_items: number;
    tier_counts: Record<string, number>;
    provinces: string[];
  };
}

const FRIENDLY_STATUS_FILTERS = [
  { key: "all", label: "Semua Kondisi" },
  { key: "1", label: "Harga Stabil" },
  { key: "2", label: "Naik Tipis" },
  { key: "3", label: "Lagi Mahal" },
  { key: "4", label: "Lonjakan Tajam" },
];

const DEFAULT_PROVINCES = [
  "Jawa Timur",
  "Jawa Tengah",
  "Jawa Barat",
  "DKI Jakarta",
  "Banten",
  "DI Yogyakarta",
  "Bali",
];

export default function ShoppingAssistant() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") || "";
  const initialTier = searchParams.get("tier") || "all";
  const initialProvince = searchParams.get("province") || "";

  // Mode: Live 5-Dropdown ML Scenario (default) vs Raw Pipeline Samples (110)
  const [catalogMode, setCatalogMode] = useState<"scenario" | "samples">(
    initialTier === "3,4" ? "samples" : "scenario"
  );

  // 5-Dropdown Market Scenario State
  const [scenario, setScenario] = useState<MarketScenarioState>({
    ...DEFAULT_MARKET_SCENARIO,
    province:
      initialProvince && initialProvince !== "all"
        ? initialProvince
        : DEFAULT_MARKET_SCENARIO.province,
  });

  // Scenario Catalog Data
  const [scenarioData, setScenarioData] = useState<ScenarioCatalogResponse | null>(null);
  // Raw Pipeline Samples Data
  const [samplesData, setSamplesData] = useState<RecommendationsResponse | null>(null);

  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  // Search & Status Filters
  const [searchTerm, setSearchTerm] = useState(initialQuery);
  const [selectedTier, setSelectedTier] = useState(initialTier);
  const [selectedSource, setSelectedSource] = useState<
    "all" | "sample_predictions" | "shopping_recommendations"
  >("all");

  // Interactive Cart
  const [cart, setCart] = useState<CartItemInput[]>([]);
  const [budgetInput, setBudgetInput] = useState<string>("250000");

  // Recipe AI / Fallback Suggestion
  const [recipeLoading, setRecipeLoading] = useState(false);
  const [recipeResult, setRecipeResult] = useState<RecipeSuggestionResponse | null>(null);
  const [recipeError, setRecipeError] = useState<string | null>(null);

  const handleRetry = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        if (catalogMode === "scenario") {
          const params = new URLSearchParams({
            province: scenario.province,
            market_type: scenario.marketType,
            weather: scenario.weather,
            demand: scenario.demand,
            intervention: scenario.intervention,
          });
          if (selectedTier && selectedTier !== "all") params.set("tier", selectedTier);
          if (searchTerm.trim()) params.set("q", searchTerm.trim());

          const res = await fetch(`/api/scenario-catalog?${params.toString()}`, {
            cache: "no-store",
          });
          const json = await res.json();
          if (!active) return;
          if (!res.ok) {
            setError({
              message: json.message || "Gagal memuat simulasi skenario belanja.",
              detail: json.detail,
              hint: json.hint,
            });
            setScenarioData(null);
          } else {
            setScenarioData(json as ScenarioCatalogResponse);
          }
        } else {
          const params = new URLSearchParams();
          if (selectedTier && selectedTier !== "all") params.set("tier", selectedTier);
          if (selectedSource !== "all") params.set("source", selectedSource);
          if (scenario.province && scenario.province !== "all") {
            params.set("province", scenario.province);
          }
          if (searchTerm.trim()) params.set("q", searchTerm.trim());

          const res = await fetch(`/api/recommendations?${params.toString()}`, {
            cache: "no-store",
          });
          const json = await res.json();
          if (!active) return;
          if (!res.ok) {
            setError({
              message: json.message || "Gagal memuat data rekomendasi belanja.",
              detail: json.detail,
              hint: json.hint,
            });
            setSamplesData(null);
          } else {
            setSamplesData(json as RecommendationsResponse);
          }
        }
      } catch (err) {
        if (!active) return;
        setError({
          message: "Gagal menghubungi API asisten belanja PanganKu.",
          detail: err instanceof Error ? err.message : String(err),
          hint: "Pastikan server Next.js dan MongoDB lokal (localhost:27019) sedang berjalan.",
        });
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [catalogMode, scenario, selectedTier, selectedSource, searchTerm, refreshTick]);

  const activeItems = useMemo(() => {
    if (catalogMode === "scenario") return scenarioData?.items || [];
    return samplesData?.items || [];
  }, [catalogMode, scenarioData, samplesData]);

  const activeTierCounts = useMemo(() => {
    if (catalogMode === "scenario") return scenarioData?.summary.tier_counts || {};
    return samplesData?.summary.tier_counts || {};
  }, [catalogMode, scenarioData, samplesData]);

  const activeTotalCount = useMemo(() => {
    if (catalogMode === "scenario") return scenarioData?.summary.total_items ?? 0;
    return samplesData?.summary.total_items ?? 0;
  }, [catalogMode, scenarioData, samplesData]);

  const provinceOptions = useMemo(() => {
    const list =
      scenarioData?.summary.provinces?.length
        ? scenarioData.summary.provinces
        : samplesData?.summary.provinces?.length
        ? samplesData.summary.provinces
        : DEFAULT_PROVINCES;
    return list;
  }, [scenarioData, samplesData]);

  const cartMap = useMemo(() => {
    const map = new Map<string, CartItemInput>();
    for (const item of cart) map.set(item.id, item);
    return map;
  }, [cart]);

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.predicted_price_idr * item.quantity, 0),
    [cart]
  );

  const highRiskInCartCount = useMemo(
    () => cart.filter((item) => getTierMeta(item.predicted_risk_tier).number >= 3).length,
    [cart]
  );

  const parsedBudget = useMemo(() => {
    const numeric = Number(budgetInput.replace(/[^\d]/g, ""));
    return numeric > 0 ? numeric : null;
  }, [budgetInput]);

  const budgetProgressPct = useMemo(() => {
    if (!parsedBudget || parsedBudget <= 0) return 0;
    return Math.min(100, Math.round((cartTotal / parsedBudget) * 100));
  }, [cartTotal, parsedBudget]);

  const addToCart = (item: UnifiedShoppingItem) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.id === item.id ? { ...c, quantity: Number((c.quantity + 1).toFixed(1)) } : c
        );
      }
      return [
        ...prev,
        {
          id: item.id,
          commodity_name: item.commodity_name,
          province: item.province,
          market_type: item.market_type,
          predicted_price_idr: item.predicted_price_idr,
          predicted_risk_tier: item.predicted_risk_tier,
          quantity: 1,
          unit_label: item.unit_label,
        },
      ];
    });
  };

  const updateCartQuantity = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id !== id) return item;
          const next = Number((item.quantity + delta).toFixed(1));
          return { ...item, quantity: next };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const applyQuickPreset = (mode: "hemat" | "mingguan") => {
    if (activeItems.length === 0) return;
    const picked: UnifiedShoppingItem[] = [];
    const usedNames = new Set<string>();

    const candidates =
      mode === "hemat"
        ? [...activeItems].sort(
            (a, b) => a.tier_number - b.tier_number || a.predicted_price_idr - b.predicted_price_idr
          )
        : activeItems;

    const targetCount = mode === "hemat" ? 3 : 5;
    for (const item of candidates) {
      if (usedNames.has(item.commodity_name)) continue;
      usedNames.add(item.commodity_name);
      picked.push(item);
      if (picked.length >= targetCount) break;
    }

    setCart(
      picked.map((item) => ({
        id: item.id,
        commodity_name: item.commodity_name,
        province: item.province,
        market_type: item.market_type,
        predicted_price_idr: item.predicted_price_idr,
        predicted_risk_tier: item.predicted_risk_tier,
        quantity: 1,
        unit_label: item.unit_label,
      }))
    );
    setRecipeResult(null);
  };

  const handleRequestRecipe = async () => {
    if (cart.length === 0) {
      setRecipeError("Tambahkan minimal 1 bahan ke keranjang sebelum meminta saran menu hemat.");
      return;
    }
    setRecipeLoading(true);
    setRecipeError(null);
    try {
      const res = await fetch("/api/recipe-suggestion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart,
          budget_idr: parsedBudget,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setRecipeError(json.message || "Gagal membuat saran menu hemat.");
      } else {
        setRecipeResult(json as RecipeSuggestionResponse);
      }
    } catch {
      setRecipeError("Gagal menghubungi endpoint saran menu hemat.");
    } finally {
      setRecipeLoading(false);
    }
  };

  const isScenarioModified =
    scenario.weather !== DEFAULT_MARKET_SCENARIO.weather ||
    scenario.demand !== DEFAULT_MARKET_SCENARIO.demand ||
    scenario.intervention !== DEFAULT_MARKET_SCENARIO.intervention ||
    scenario.marketType !== DEFAULT_MARKET_SCENARIO.marketType;

  if (error) {
    return (
      <div className="py-10">
        <MongoErrorState
          message={error.message}
          detail={error.detail}
          hint={error.hint}
          onRetry={handleRetry}
        />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Page Header & 5-Dropdown Scenario Simulator Card */}
      <section className="rounded-2xl border border-[#E6E3DA] bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] sm:p-8">
        <div className="flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-800 uppercase">
              <ShoppingBasket className="h-3 w-3" />
              Asisten Belanja &amp; Simulasi Kondisi Pasar ML
            </span>
            <h1 className="mt-2.5 font-editorial text-3xl font-semibold tracking-tight text-[#14171A] sm:text-4xl">
              Prediktor &amp; Kalkulator Belanja Sembako Cerdas
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[#5B616A]">
              Pilih <strong>kondisi pasar nyata</strong> di bawah ini (cuaca, intensitas belanja hari
              raya, dan bantuan/intervensi pemerintah). Model Machine Learning otomatis menentukan
              status harga ramah ibu rumah tangga dan saran belanjanya.
            </p>
          </div>

          {/* Mode Toggle: Scenario ML (default) vs Raw Pipeline Samples */}
          <div className="inline-flex rounded-full border border-[#DFDCD2] bg-[#F4F3EE] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setCatalogMode("scenario");
                setSelectedTier("all");
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors ${
                catalogMode === "scenario"
                  ? "bg-[#18181B] text-white shadow-xs"
                  : "text-[#5B616A] hover:text-[#14171A]"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Simulasi Skenario ML</span>
            </button>
            <button
              type="button"
              onClick={() => setCatalogMode("samples")}
              className={`rounded-full px-3.5 py-1.5 transition-colors ${
                catalogMode === "samples"
                  ? "bg-[#18181B] text-white shadow-xs"
                  : "text-[#5B616A] hover:text-[#14171A]"
              }`}
            >
              Sampel Pipeline (110)
            </button>
          </div>
        </div>

        {/* 5-Dropdown Market Scenario Bar (matching user's screenshot!) */}
        <div className="mt-6 rounded-2xl border border-[#ECEAE3] bg-[#FAF9F5] p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-semibold tracking-wider text-emerald-800 uppercase">
              Atur Kondisi Pasar &amp; Musim Belanja
            </span>
            {isScenarioModified && (
              <button
                type="button"
                onClick={() =>
                  setScenario((prev) => ({
                    ...DEFAULT_MARKET_SCENARIO,
                    province: prev.province,
                  }))
                }
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                Kembalikan ke kondisi normal
              </button>
            )}
          </div>

          <MarketScenarioBar
            value={scenario}
            provinces={provinceOptions}
            onChange={(next) => {
              setScenario(next);
              if (catalogMode !== "scenario") setCatalogMode("scenario");
            }}
          />

          {/* Live ML Scenario Verdict Strip */}
          {catalogMode === "scenario" && scenarioData && (
            <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-[#E6E3DA] bg-white px-4 py-3 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className="font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
                  Prediksi Model ML:
                </span>
                <TierBadge
                  tier={scenarioData.scenario.dominant_risk_tier}
                  friendly
                  showTierCode
                />
                <span className="text-[#474C54]">
                  &mdash; <strong>{scenarioData.scenario.dominant_friendly_hint}</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-[#6B7078] tabular-nums">
                <span>
                  Tekanan Pasokan:{" "}
                  <strong className="text-[#14171A]">
                    {scenarioData.scenario.avg_supply_pressure_index}/10
                  </strong>
                </span>
                <span>&middot;</span>
                <span>
                  Efektivitas Intervensi:{" "}
                  <strong className="text-emerald-700">
                    {scenarioData.scenario.avg_intervention_score}/10
                  </strong>
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Search, Friendly Status Filters & Quick Presets */}
        <div className="mt-5 flex flex-col gap-4 border-t border-[#F0EDE6] pt-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            {/* Search box */}
            <div className="relative flex-1 md:max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7A7F88]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari bahan sembako (mis. Beras, Cabai, Daging, Telur)..."
                className="w-full rounded-full border border-[#DFDCD2] bg-[#FAF9F5] py-2 pr-4 pl-10 text-xs text-[#14171A] placeholder:text-[#888D96] focus:border-emerald-600 focus:bg-white focus:outline-none"
              />
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-[#727780] uppercase">
                Preset Keranjang:
              </span>
              <button
                type="button"
                onClick={() => applyQuickPreset("hemat")}
                disabled={activeItems.length === 0}
                className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-50"
              >
                Paket Hemat 3 Bahan
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset("mingguan")}
                disabled={activeItems.length === 0}
                className="rounded-full border border-[#DFDCD2] bg-[#FAF9F5] px-3 py-1.5 text-xs font-semibold text-[#14171A] transition-colors hover:border-[#18181B] disabled:opacity-50"
              >
                Belanja Mingguan (5)
              </button>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCart([]);
                    setRecipeResult(null);
                  }}
                  className="rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  Kosongkan
                </button>
              )}
            </div>
          </div>

          {/* Housewife-Friendly Condition Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold tracking-wider text-[#727780] uppercase">
                <Filter className="h-3 w-3" />
                Saring Kondisi Harga:
              </span>
              {FRIENDLY_STATUS_FILTERS.map((tf) => {
                const active = selectedTier === tf.key;
                const count =
                  tf.key === "all" ? activeTotalCount : activeTierCounts[tf.key] ?? 0;

                return (
                  <button
                    key={tf.key}
                    type="button"
                    onClick={() => setSelectedTier(tf.key)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? "border-[#18181B] bg-[#18181B] text-white shadow-xs"
                        : "border-[#E2DFD7] bg-white text-[#474C54] hover:border-[#18181B]"
                    }`}
                  >
                    <span>{tf.label}</span>
                    <span
                      className={`rounded-full px-1.5 font-mono text-[10px] ${
                        active ? "bg-white/15 text-white" : "bg-[#F4F3EE] text-[#6B7078]"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {catalogMode === "samples" && (
              <div className="inline-flex rounded-full border border-[#DFDCD2] bg-[#F4F3EE] p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setSelectedSource("all")}
                  className={`rounded-full px-3 py-1 ${
                    selectedSource === "all" ? "bg-[#18181B] text-white" : "text-[#5B616A]"
                  }`}
                >
                  Semua
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSource("sample_predictions")}
                  className={`rounded-full px-3 py-1 ${
                    selectedSource === "sample_predictions"
                      ? "bg-[#18181B] text-white"
                      : "text-[#5B616A]"
                  }`}
                >
                  Sampel (100)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSource("shopping_recommendations")}
                  className={`rounded-full px-3 py-1 ${
                    selectedSource === "shopping_recommendations"
                      ? "bg-[#18181B] text-white"
                      : "text-[#5B616A]"
                  }`}
                >
                  Simulasi (10)
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Split Workspace: Catalog (left) + Sticky Cart Calculator (right) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Commodity Recommendation Catalog */}
        <div className="space-y-4 lg:col-span-7 xl:col-span-8">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#5B616A]">
              Menampilkan{" "}
              <strong className="text-[#14171A] tabular-nums">
                {formatNumber(activeItems.length)}
              </strong>{" "}
              komoditas untuk <strong>{scenario.province}</strong> ({scenario.marketType})
            </p>
            {(searchTerm || selectedTier !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm("");
                  setSelectedTier("all");
                }}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                Reset filter pencarian
              </button>
            )}
          </div>

          {loading ? (
            <div className="space-y-3">
              <KpiGridSkeleton count={2} />
              <PanelSkeleton height="h-56" />
              <PanelSkeleton height="h-56" />
            </div>
          ) : activeItems.length > 0 ? (
            <div className="space-y-3">
              {activeItems.map((item) => {
                const inCart = cartMap.get(item.id);
                const isUp = item.price_diff_pct > 0.5;
                const isDown = item.price_diff_pct < -0.5;

                return (
                  <article
                    key={item.id}
                    className={`rounded-2xl border bg-white p-5 transition-all ${
                      inCart
                        ? "border-emerald-300 ring-1 ring-emerald-100"
                        : "border-[#E6E3DA] hover:border-[#CFCBBF]"
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-bold text-[#14171A]">
                            {item.commodity_name}
                          </h2>
                          <TierBadge tier={item.predicted_risk_tier} friendly showTierCode />
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B7078]">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                            {item.province}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Store className="h-3.5 w-3.5 text-[#7A7F88]" />
                            {item.market_type}
                          </span>
                        </div>

                        <p className="mt-3 rounded-xl bg-[#F7F6F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#474C54]">
                          <strong className="text-[#14171A]">Saran Belanja:</strong>{" "}
                          {item.saran_belanja}
                        </p>
                      </div>

                      {/* Price & Add to Cart Action */}
                      <div className="flex shrink-0 flex-row items-center justify-between gap-4 border-t border-[#F0EDE6] pt-3 sm:w-48 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                        <div className="sm:text-right">
                          <span className="block font-mono text-[10px] font-semibold tracking-wider text-[#727780] uppercase">
                            Estimasi Harga ML
                          </span>
                          <div className="mt-0.5 flex items-baseline gap-1 sm:justify-end">
                            <span className="text-xl font-bold text-[#14171A] tabular-nums">
                              {formatRupiah(item.predicted_price_idr)}
                            </span>
                            <span className="text-xs text-[#727780]">/{item.unit_label}</span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] tabular-nums sm:justify-end">
                            <span className="text-[#727780]">
                              Normal: {formatRupiah(item.actual_price_idr)}
                            </span>
                            <span
                              className={`font-mono font-semibold ${
                                isUp
                                  ? "text-red-600"
                                  : isDown
                                  ? "text-emerald-700"
                                  : "text-[#6B7078]"
                              }`}
                            >
                              {item.price_diff_pct > 0 ? "+" : ""}
                              {item.price_diff_pct.toFixed(1)}%
                            </span>
                          </div>
                        </div>

                        {inCart ? (
                          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 p-1">
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(item.id, -0.5)}
                              aria-label="Kurangi jumlah"
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-emerald-800 shadow-2xs hover:bg-emerald-100"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-14 text-center font-mono text-xs font-bold text-emerald-900 tabular-nums">
                              {inCart.quantity} {inCart.unit_label}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(item.id, 0.5)}
                              aria-label="Tambah jumlah"
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(item)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Tambah ke Keranjang</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E6E3DA] bg-white p-10 text-center">
              <p className="font-editorial text-xl font-semibold text-[#14171A]">
                Tidak ada komoditas pada kondisi filter ini
              </p>
              <p className="mt-1.5 text-sm text-[#6B7078]">
                Coba klik <strong>Semua Kondisi</strong> atau ubah skenario cuaca/permintaan di atas.
              </p>
            </div>
          )}
        </div>

        {/* Right: Sticky Interactive Cart Calculator */}
        <aside className="lg:sticky lg:top-20 lg:col-span-5 xl:col-span-4">
          <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.04)] sm:p-6">
            <div className="flex items-center justify-between border-b border-[#F0EDE6] pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#18181B] text-emerald-400">
                  <ShoppingBasket className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#14171A]">Keranjang Belanja</h2>
                  <p className="text-[11px] text-[#6B7078]">{cart.length} komoditas dipilih</p>
                </div>
              </div>
              {cart.length > 0 && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                  Real-time
                </span>
              )}
            </div>

            {/* Budget Target Input */}
            <div className="mt-4 rounded-xl border border-[#ECEAE3] bg-[#FAF9F5] p-3.5">
              <label
                htmlFor="budget-input"
                className="flex items-center justify-between font-mono text-[10px] font-semibold tracking-wider text-[#5B616A] uppercase"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Wallet className="h-3.5 w-3.5 text-emerald-700" />
                  Target Anggaran (Opsional)
                </span>
                {parsedBudget && (
                  <span className="text-emerald-700">{formatRupiah(parsedBudget)}</span>
                )}
              </label>
              <div className="mt-2 flex items-center rounded-lg border border-[#DFDCD2] bg-white px-3 py-1.5 focus-within:border-emerald-600">
                <span className="mr-2 font-mono text-xs font-semibold text-[#727780]">Rp</span>
                <input
                  id="budget-input"
                  type="text"
                  inputMode="numeric"
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value.replace(/[^\d]/g, ""))}
                  placeholder="250000"
                  className="w-full bg-transparent text-sm font-semibold text-[#14171A] tabular-nums focus:outline-none"
                />
              </div>

              {parsedBudget && cart.length > 0 && (
                <div className="mt-2.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E6E3DA]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        cartTotal > parsedBudget
                          ? "bg-red-500"
                          : cartTotal > parsedBudget * 0.85
                          ? "bg-amber-500"
                          : "bg-emerald-600"
                      }`}
                      style={{ width: `${budgetProgressPct}%` }}
                    />
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] tabular-nums">
                    <span className="text-[#6B7078]">Terpakai {budgetProgressPct}%</span>
                    <span
                      className={
                        cartTotal > parsedBudget
                          ? "font-semibold text-red-600"
                          : "font-semibold text-emerald-700"
                      }
                    >
                      {cartTotal > parsedBudget
                        ? `Lebih ${formatRupiah(cartTotal - parsedBudget)}`
                        : `Sisa ${formatRupiah(parsedBudget - cartTotal)}`}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Cart Items List */}
            {cart.length === 0 ? (
              <div className="my-6 rounded-xl border border-dashed border-[#DAD6CA] bg-[#FAF9F5] p-6 text-center">
                <ShoppingBasket className="mx-auto h-7 w-7 text-[#9CA1AA]" />
                <p className="mt-2 text-sm font-semibold text-[#14171A]">Keranjang masih kosong</p>
                <p className="mt-1 text-xs leading-relaxed text-[#6B7078]">
                  Klik tombol <strong>+ Tambah ke Keranjang</strong> pada bahan di samping atau pilih{" "}
                  <strong>Preset Keranjang</strong>.
                </p>
              </div>
            ) : (
              <div className="mt-4 max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {cart.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#ECEAE3] bg-[#FCFBF8] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#14171A]">
                          {item.commodity_name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#6B7078]">
                          {formatRupiah(item.predicted_price_idr)}/{item.unit_label} &middot;{" "}
                          {getTierMeta(item.predicted_risk_tier).friendlyLabel}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.id)}
                        aria-label={`Hapus ${item.commodity_name}`}
                        className="rounded-lg p-1 text-[#8B9098] hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex items-center gap-1 rounded-full border border-[#DFDCD2] bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item.id, -0.5)}
                          aria-label="Kurangi"
                          className="flex h-6 w-6 items-center justify-center rounded-full text-[#474C54] hover:bg-[#F4F3EE]"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-12 text-center font-mono text-[11px] font-semibold tabular-nums">
                          {item.quantity} {item.unit_label}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item.id, 0.5)}
                          aria-label="Tambah"
                          className="flex h-6 w-6 items-center justify-center rounded-full text-[#474C54] hover:bg-[#F4F3EE]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <span className="text-xs font-bold text-[#14171A] tabular-nums">
                        {formatRupiah(item.predicted_price_idr * item.quantity)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Total Summary & CTA */}
            <div className="mt-4 border-t border-[#F0EDE6] pt-4">
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-[11px] font-semibold tracking-wider text-[#6B7078] uppercase">
                  Estimasi Total Belanja
                </span>
                <span className="text-2xl font-bold text-[#14171A] tabular-nums">
                  {formatRupiah(cartTotal)}
                </span>
              </div>

              {highRiskInCartCount > 0 && (
                <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-800">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    {highRiskInCartCount} bahan di keranjang sedang berstatus Lagi Mahal / Lonjakan
                    Tajam.
                  </span>
                </p>
              )}

              <button
                type="button"
                onClick={handleRequestRecipe}
                disabled={cart.length === 0 || recipeLoading}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-emerald-600 px-5 py-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-[#CFCBBF]"
              >
                {recipeLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Menyusun Saran Menu Hemat...</span>
                  </>
                ) : (
                  <>
                    <ChefHat className="h-4 w-4" />
                    <span>Minta Saran Menu Hemat</span>
                  </>
                )}
              </button>

              {recipeError && (
                <p className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {recipeError}
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Recipe & Budget Strategy Output */}
      {recipeResult && (
        <section className="space-y-4">
          <div className="rounded-2xl bg-[#0B4F3C] px-6 py-6 text-white shadow-sm sm:px-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-100 uppercase">
                <Sparkles className="h-3 w-3 text-emerald-300" />
                {recipeResult.mode === "gemini" ? "Gemini AI Aktif" : "Asisten Hemat Berbasis Aturan"}
              </span>
              <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-100">
                Estimasi: {formatRupiah(recipeResult.estimated_total_idr)}
              </span>
            </div>
            <h2 className="mt-2.5 font-editorial text-2xl font-semibold text-white sm:text-3xl">
              {recipeResult.headline}
            </h2>
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-emerald-100/90">
              {recipeResult.summary}
            </p>
          </div>

          {recipeResult.gemini_notice && (
            <div className="flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50/80 px-4 py-3.5 text-xs leading-relaxed text-blue-950">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
              <p>{recipeResult.gemini_notice}</p>
            </div>
          )}

          {/* Menu Ideas Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {recipeResult.menu_ideas.map((menu, idx) => (
              <div
                key={idx}
                className="flex flex-col justify-between rounded-2xl border border-[#E6E3DA] bg-white p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
                      Ide Menu #{idx + 1}
                    </span>
                    <span className="rounded-full bg-[#F4F3EE] px-2.5 py-0.5 text-[11px] font-medium text-[#5B616A]">
                      {menu.estimated_portion}
                    </span>
                  </div>
                  <h3 className="mt-2 font-editorial text-lg font-semibold text-[#14171A]">
                    {menu.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#5B616A]">{menu.description}</p>
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#F0EDE6] pt-3">
                  {menu.key_ingredients.map((ing, i) => (
                    <span
                      key={i}
                      className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800"
                    >
                      {ing}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Saving Tips + Substitutions */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
              <h3 className="font-mono text-[11px] font-semibold tracking-wider text-emerald-700 uppercase">
                Tips Belanja Hemat Keluarga
              </h3>
              <ul className="mt-3 space-y-2.5">
                {recipeResult.saving_tips.map((tip, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-[#474C54]">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                      <Check className="h-3 w-3" />
                    </span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
              <h3 className="font-mono text-[11px] font-semibold tracking-wider text-amber-700 uppercase">
                Saran Substitusi Bahan Lagi Mahal
              </h3>
              {recipeResult.high_risk_substitutions.length > 0 ? (
                <div className="mt-3 space-y-3">
                  {recipeResult.high_risk_substitutions.map((sub, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#14171A]">{sub.commodity}</span>
                        <TierBadge tier={sub.tier} friendly showTierCode />
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#474C54]">
                        {sub.alternative}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-3">
                  <MintInsightCallout
                    title="Keranjang Aman Dari Lonjakan"
                    body="Seluruh bahan di keranjang Anda berstatus Harga Stabil / Naik Tipis sehingga aman untuk rencana masak mingguan."
                  />
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
