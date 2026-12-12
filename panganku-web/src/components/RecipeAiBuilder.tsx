"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChefHat,
  Cpu,
  Database,
  Edit3,
  Info,
  Loader2,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  MintInsightCallout,
  MongoErrorState,
  TierBadge,
} from "@/components/StatusComponents";
import {
  INGREDIENT_CATEGORIES,
  INGREDIENT_UNITS,
} from "@/lib/defaultIngredients";
import { formatPercent, formatRupiah } from "@/lib/format";
import type {
  AiRecipeResponse,
  CustomIngredientDoc,
  IngredientsApiResponse,
  RecipeIngredientLine,
} from "@/lib/types";

const EXAMPLE_PROMPTS = [
  "Saya hari ini mau bikin ayam katsu 2 porsi untuk 2 hari",
  "Rendang daging sapi 5 porsi untuk 2 hari",
  "Opor ayam kuah santan 4 porsi",
  "Nasi goreng rumahan spesial 3 porsi",
  "Sayur sop ayam & tempe 2 porsi untuk 2 hari",
];

const MARKET_TYPES = [
  "Pasar Tradisional Rakyat",
  "Pasar Induk Grosir Regional",
  "Kios Toko Kelontong Permukiman",
  "Ritel Modern & Supermarket",
];

const DEFAULT_PROVINCES = [
  "Jawa Timur",
  "Jawa Tengah",
  "Jawa Barat",
  "DKI Jakarta",
  "Banten",
  "DI Yogyakarta",
  "Bali",
  "Sumatera Utara",
  "Sumatera Barat",
  "Sulawesi Selatan",
  "Kalimantan Timur",
  "Papua",
];

interface ApiError {
  message: string;
  detail?: string;
  hint?: string;
}

export default function RecipeAiBuilder() {
  const [activeTab, setActiveTab] = useState<"recipe" | "ingredients">("recipe");

  // Recipe Prompt Form State
  const [prompt, setPrompt] = useState(
    "Saya hari ini mau bikin ayam katsu 2 porsi untuk 2 hari"
  );
  const [province, setProvince] = useState("Jawa Timur");
  const [marketType, setMarketType] = useState("Pasar Tradisional Rakyat");
  const [provinces, setProvinces] = useState<string[]>(DEFAULT_PROVINCES);

  // Recipe Output & Editable Ingredient Lines
  const [recipeLoading, setRecipeLoading] = useState(false);
  const [recipeData, setRecipeData] = useState<AiRecipeResponse | null>(null);
  const [editableIngredients, setEditableIngredients] = useState<RecipeIngredientLine[]>([]);
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [recipeError, setRecipeError] = useState<ApiError | null>(null);

  // Add Ingredient to Recipe Mini-Panel
  const [showAddToRecipe, setShowAddToRecipe] = useState(false);
  const [addSourceChoice, setAddSourceChoice] = useState<"ml_model" | "custom_api">("custom_api");
  const [selectedAddItem, setSelectedAddItem] = useState("");
  const [selectedAddQty, setSelectedAddQty] = useState("1");

  // Custom Ingredients Database State (/api/ingredients)
  const [customItems, setCustomItems] = useState<CustomIngredientDoc[]>([]);
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [customLoading, setCustomLoading] = useState(true);
  const [customError, setCustomError] = useState<ApiError | null>(null);
  const [ingSearch, setIngSearch] = useState("");
  const [ingCatFilter, setIngCatFilter] = useState("all");

  // Add New Custom Ingredient Form
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<string>(INGREDIENT_CATEGORIES[0]);
  const [newUnit, setNewUnit] = useState<string>("kg");
  const [newPrice, setNewPrice] = useState("");
  const [newProvince, setNewProvince] = useState("Nasional");
  const [newNotes, setNewNotes] = useState("");
  const [savingNew, setSavingNew] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Inline Edit Price in Custom Ingredients Table
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingPrice, setEditingPrice] = useState("");

  const showToast = (type: "ok" | "err", text: string) => {
    setToastMsg({ type, text });
    setTimeout(() => {
      setToastMsg((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  };

  const [refreshIngTick, setRefreshIngTick] = useState(0);

  const reloadCustomIngredients = useCallback(() => {
    setRefreshIngTick((t) => t + 1);
  }, []);

  // Load custom ingredients from /api/ingredients
  useEffect(() => {
    let active = true;
    async function loadIngredients() {
      try {
        const res = await fetch("/api/ingredients", { cache: "no-store" });
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setCustomError({
            message: json.message || "Gagal memuat database bahan pelengkap.",
            detail: json.detail,
            hint: json.hint,
          });
        } else {
          const data = json as IngredientsApiResponse;
          setCustomItems(data.items || []);
          setCustomCategories(data.categories || []);
          setCustomError(null);
        }
      } catch (err) {
        if (!active) return;
        setCustomError({
          message: "Gagal menghubungi endpoint /api/ingredients.",
          detail: err instanceof Error ? err.message : String(err),
          hint: "Pastikan MongoDB lokal (localhost:27019) sedang menyala.",
        });
      } finally {
        if (active) setCustomLoading(false);
      }
    }
    loadIngredients();
    return () => {
      active = false;
    };
  }, [refreshIngTick]);

  // Load provinces list from /api/overview on mount
  useEffect(() => {
    let active = true;
    fetch("/api/overview", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active) return;
        if (json?.province_map && Array.isArray(json.province_map) && json.province_map.length > 0) {
          const list = json.province_map.map((p: { province: string }) => p.province);
          setProvinces(list);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleGenerateRecipe = async (customPrompt?: string) => {
    const activePrompt = (customPrompt ?? prompt).trim();
    if (!activePrompt) return;
    if (customPrompt !== undefined) setPrompt(customPrompt);

    setRecipeLoading(true);
    setRecipeError(null);
    try {
      const res = await fetch("/api/ai-recipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: activePrompt,
          province,
          market_type: marketType,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setRecipeError({
          message: json.message || "Gagal membuat resep dan estimasi modal.",
          detail: json.detail,
          hint: json.hint,
        });
      } else {
        const data = json as AiRecipeResponse;
        setRecipeData(data);
        setEditableIngredients(data.ingredients);
        setCheckedSteps({});
        setShowAddToRecipe(false);
      }
    } catch (err) {
      setRecipeError({
        message: "Gagal menghubungi server API /api/ai-recipe.",
        detail: err instanceof Error ? err.message : String(err),
        hint: "Pastikan server Next.js dan container MongoDB (localhost:27019) menyala.",
      });
    } finally {
      setRecipeLoading(false);
    }
  };

  // Live recalculated totals when user edits quantities or adds/removes ingredients
  const liveTotals = useMemo(() => {
    const totalActual = editableIngredients.reduce((s, i) => s + i.subtotal_actual_idr, 0);
    const totalPredicted = editableIngredients.reduce((s, i) => s + i.subtotal_predicted_idr, 0);
    const diffPct =
      totalActual > 0 ? ((totalPredicted - totalActual) / totalActual) * 100 : 0;
    const totalPortions = recipeData?.total_portions || 1;
    const mlCount = editableIngredients.filter((i) => i.source === "ml_model").length;
    const apiCount = editableIngredients.filter((i) => i.source === "custom_api").length;

    return {
      totalActual,
      totalPredicted,
      diffPct,
      costPerPortion: Math.round(totalPredicted / Math.max(1, totalPortions)),
      mlCount,
      apiCount,
    };
  }, [editableIngredients, recipeData]);

  const updateIngredientQty = (id: string, nextQty: number) => {
    const safeQty = Math.max(0.05, Number(nextQty.toFixed(2)));
    setEditableIngredients((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              quantity: safeQty,
              subtotal_actual_idr: Math.round(safeQty * item.actual_unit_price_idr),
              subtotal_predicted_idr: Math.round(safeQty * item.predicted_unit_price_idr),
            }
          : item
      )
    );
  };

  const removeIngredientFromRecipe = (id: string) => {
    setEditableIngredients((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddLineToRecipe = () => {
    if (!selectedAddItem) return;
    const qty = Math.max(0.05, Number(selectedAddQty) || 1);

    if (addSourceChoice === "ml_model" && recipeData) {
      const found = recipeData.ml_catalog.find((m) => m.commodity_name === selectedAddItem);
      if (!found) return;
      const newLine: RecipeIngredientLine = {
        id: `ml-added-${Date.now()}`,
        name: found.commodity_name,
        source: "ml_model",
        source_label: "Model ML Terlatih",
        matched_commodity: found.commodity_name,
        quantity: qty,
        unit: found.unit,
        actual_unit_price_idr: found.actual_price_idr,
        predicted_unit_price_idr: found.predicted_price_idr,
        subtotal_actual_idr: Math.round(qty * found.actual_price_idr),
        subtotal_predicted_idr: Math.round(qty * found.predicted_price_idr),
        risk_tier: found.risk_tier,
        notes: "Ditambahkan manual dari Katalog Model ML",
      };
      setEditableIngredients((prev) => [...prev, newLine]);
    } else {
      const found = customItems.find((c) => c.id === selectedAddItem);
      if (!found) return;
      const newLine: RecipeIngredientLine = {
        id: `api-added-${Date.now()}`,
        name: found.name,
        source: "custom_api",
        source_label: "API Bahan Pelengkap",
        matched_commodity: found.name,
        quantity: qty,
        unit: found.unit,
        actual_unit_price_idr: found.price_idr,
        predicted_unit_price_idr: found.price_idr,
        subtotal_actual_idr: Math.round(qty * found.price_idr),
        subtotal_predicted_idr: Math.round(qty * found.price_idr),
        in_custom_db: true,
        notes: found.notes || "Ditambahkan manual dari API Bahan Pelengkap",
      };
      setEditableIngredients((prev) => [...prev, newLine]);
    }
    setSelectedAddItem("");
    setSelectedAddQty("1");
    setShowAddToRecipe(false);
  };

  const handleQuickSaveMissingToDb = async (line: RecipeIngredientLine) => {
    try {
      const res = await fetch("/api/ingredients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: line.name,
          category: "Bumbu & Saus",
          unit: line.unit,
          price_idr: line.predicted_unit_price_idr,
          province: recipeData?.province || "Nasional",
          notes: line.notes || "Disimpan dari Asisten Resep AI",
          upsert: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.message || "Gagal menyimpan bahan ke API.");
        return;
      }
      setEditableIngredients((prev) =>
        prev.map((item) =>
          item.id === line.id
            ? { ...item, in_custom_db: true, source_label: "API Bahan Pelengkap" }
            : item
        )
      );
      reloadCustomIngredients();
      showToast("ok", `"${line.name}" berhasil disimpan ke database API MongoDB.`);
    } catch {
      showToast("err", "Gagal menyimpan bahan baru ke API.");
    }
  };

  const handleCreateCustomIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(newPrice.replace(/[^\d]/g, ""));
    if (!newName.trim() || numericPrice <= 0) {
      showToast("err", "Isi nama bahan dan harga satuan (Rp) dengan benar.");
      return;
    }

    setSavingNew(true);
    try {
      const res = await fetch("/api/ingredients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          category: newCategory,
          unit: newUnit,
          price_idr: numericPrice,
          province: newProvince,
          notes: newNotes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.message || "Gagal menambahkan bahan baru.");
      } else {
        setNewName("");
        setNewPrice("");
        setNewNotes("");
        await reloadCustomIngredients();
        showToast("ok", json.message || "Bahan baru berhasil ditambahkan ke MongoDB!");
      }
    } catch {
      showToast("err", "Gagal menghubungi API /api/ingredients.");
    } finally {
      setSavingNew(false);
    }
  };

  const handleSaveEditPrice = async (id: string) => {
    const numericPrice = Number(editingPrice.replace(/[^\d]/g, ""));
    if (numericPrice <= 0) return;
    try {
      const res = await fetch("/api/ingredients", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, price_idr: numericPrice }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.message || "Gagal memperbarui harga.");
      } else {
        setEditingId(null);
        await reloadCustomIngredients();
        showToast("ok", json.message || "Harga bahan diperbarui.");
      }
    } catch {
      showToast("err", "Gagal memperbarui harga.");
    }
  };

  const handleDeleteIngredient = async (item: CustomIngredientDoc) => {
    try {
      const res = await fetch(`/api/ingredients?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.message || "Gagal menghapus bahan.");
      } else {
        await reloadCustomIngredients();
        showToast("ok", `"${item.name}" telah dihapus dari database API.`);
      }
    } catch {
      showToast("err", "Gagal menghapus bahan.");
    }
  };

  const filteredCustomItems = useMemo(() => {
    const q = ingSearch.trim().toLowerCase();
    return customItems.filter((item) => {
      if (ingCatFilter !== "all" && item.category !== ingCatFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.category} ${item.unit} ${item.province} ${item.notes || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [customItems, ingSearch, ingCatFilter]);

  return (
    <div className="space-y-7">
      {/* Top Section Header + Tab Switcher (directly inspired by Screenshot 1) */}
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
            Asisten Resep AI &amp; Katalog API Bahan Tambahan
          </p>
          <h1 className="mt-1 font-editorial text-3xl font-semibold tracking-tight text-[#14171A] sm:text-4xl">
            Asisten Resep AI Bebas &amp; Custom Builder
          </h1>
        </div>

        <div className="inline-flex rounded-full border border-[#DFDCD2] bg-[#ECEAE3] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab("recipe")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition-all ${
              activeTab === "recipe"
                ? "bg-[#18181B] text-white shadow-xs"
                : "text-[#525760] hover:text-[#14171A]"
            }`}
          >
            <ChefHat className="h-3.5 w-3.5" />
            <span>Asisten Resep AI</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ingredients")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition-all ${
              activeTab === "ingredients"
                ? "bg-[#18181B] text-white shadow-xs"
                : "text-[#525760] hover:text-[#14171A]"
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            <span>API Bahan Tambahan ({customItems.length})</span>
          </button>
        </div>
      </div>

      {/* Feedback Toast */}
      {toastMsg && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-medium ${
            toastMsg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span>{toastMsg.text}</span>
          <button type="button" onClick={() => setToastMsg(null)} aria-label="Tutup notifikasi">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 1: ASISTEN RESEP AI BEBAS (HYBRID MODEL ML + API BAHAN PELENGKAP) */}
      {/* ===================================================================== */}
      {activeTab === "recipe" && (
        <div className="space-y-6">
          {/* Prompt Input Card (matching Screenshot 1 centered card!) */}
          <section className="rounded-2xl border border-[#E6E3DA] bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] sm:p-8">
            <div className="mx-auto max-w-3xl text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-800 uppercase">
                <Sparkles className="h-3 w-3" />
                Hybrid: 12 Komoditas Model ML + API Bahan Pelengkap MongoDB
              </span>
              <h2 className="mt-3 font-editorial text-2xl font-semibold text-[#14171A] sm:text-3xl">
                Mau Masak atau Bikin Apa Hari Ini?
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5B616A] sm:text-sm">
                Ketik rencana masakan, jumlah porsi, dan lama hari (contoh:{" "}
                <em>&ldquo;Saya hari ini mau bikin ayam katsu 2 porsi untuk 2 hari&rdquo;</em>). AI akan
                mengurai bahan proporsional lalu memisahkan harga dari{" "}
                <strong className="text-emerald-700">Model ML Terlatih</strong> dan{" "}
                <strong className="text-blue-700">API Bahan Pelengkap</strong>.
              </p>

              {/* Main Prompt Input + Emerald CTA */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleGenerateRecipe();
                }}
                className="mt-5 flex flex-col gap-2.5 sm:flex-row"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#7A7F88]" />
                  <input
                    type="text"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Contoh: Saya hari ini mau bikin ayam katsu 2 porsi untuk 2 hari"
                    className="w-full rounded-full border border-[#DFDCD2] bg-[#FAF9F5] py-3 pr-4 pl-11 text-sm text-[#14171A] placeholder:text-[#888D96] focus:border-emerald-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={recipeLoading || !prompt.trim()}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-emerald-600 px-6 py-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:bg-[#CFCBBF]"
                >
                  {recipeLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Menyusun Resep...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Buat Resep &amp; Hitung Modal</span>
                    </>
                  )}
                </button>
              </form>

              {/* Example Prompt Chips */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
                <span className="mr-1 font-mono text-[10px] text-[#727780] uppercase">
                  Contoh cepat:
                </span>
                {EXAMPLE_PROMPTS.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => handleGenerateRecipe(ex)}
                    className="rounded-full border border-[#E2DFD7] bg-[#FAF9F5] px-3 py-1 text-[11px] font-medium text-[#474C54] transition-colors hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800"
                  >
                    {ex}
                  </button>
                ))}
              </div>

              {/* Province & Market Type Selectors */}
              <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[#F0EDE6] pt-5 text-left sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="recipe-province"
                    className="block font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase"
                  >
                    Provinsi Referensi Harga ML
                  </label>
                  <select
                    id="recipe-province"
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#DFDCD2] bg-[#FAF9F5] px-3.5 py-2 text-xs font-semibold text-[#14171A] focus:border-emerald-600 focus:bg-white focus:outline-none"
                  >
                    {provinces.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="recipe-market"
                    className="block font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase"
                  >
                    Tipe Pasar Belanja
                  </label>
                  <select
                    id="recipe-market"
                    value={marketType}
                    onChange={(e) => setMarketType(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#DFDCD2] bg-[#FAF9F5] px-3.5 py-2 text-xs font-semibold text-[#14171A] focus:border-emerald-600 focus:bg-white focus:outline-none"
                  >
                    {MARKET_TYPES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </section>

          {/* Error State */}
          {recipeError && (
            <MongoErrorState
              message={recipeError.message}
              detail={recipeError.detail}
              hint={recipeError.hint}
              onRetry={() => handleGenerateRecipe()}
            />
          )}

          {/* Recipe Result Output (styled directly like Screenshot 1!) */}
          {recipeData && (
            <div className="space-y-5">
              {/* Dark Emerald Recipe Hero Banner */}
              <section className="rounded-2xl bg-[#0B4F3C] px-6 py-6 text-white shadow-sm sm:px-8">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white/15 px-3 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-100 uppercase">
                    {recipeData.mode === "gemini" ? "Gemini AI Aktif" : "Asisten Resep Cerdas"}
                  </span>
                  <span className="rounded-full bg-emerald-400/20 px-3 py-0.5 font-mono text-[10px] font-semibold text-emerald-100">
                    {recipeData.portions_per_day} Porsi/Hari &times; {recipeData.days} Hari ={" "}
                    {recipeData.total_portions} Total Porsi
                  </span>
                  <span className="rounded-full bg-white/10 px-3 py-0.5 font-mono text-[10px] text-emerald-100/90">
                    {recipeData.province} &middot; {recipeData.market_type}
                  </span>
                </div>
                <h2 className="mt-3 font-editorial text-2xl font-semibold text-white sm:text-3xl">
                  {recipeData.recipe_title}
                </h2>
                <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-emerald-100/90 sm:text-sm">
                  {recipeData.recipe_subtitle}
                </p>
              </section>

              {/* 4 KPI Cards (matching Screenshot 1!) */}
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
                  <span className="font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
                    Total Modal Aktual
                  </span>
                  <p className="mt-2.5 text-2xl font-bold text-[#14171A] tabular-nums">
                    {formatRupiah(liveTotals.totalActual)}
                  </p>
                  <p className="mt-1.5 text-xs text-[#6B7078]">
                    Acuan harga pasar {recipeData.province}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
                      Estimasi Prediksi ML
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        liveTotals.diffPct > 0.5
                          ? "bg-amber-50 text-amber-800"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {liveTotals.diffPct >= 0 ? "+" : ""}
                      {formatPercent(liveTotals.diffPct, 1)}
                    </span>
                  </div>
                  <p className="mt-2.5 text-2xl font-bold text-emerald-700 tabular-nums">
                    {formatRupiah(liveTotals.totalPredicted)}
                  </p>
                  <p className="mt-1.5 text-xs text-[#6B7078]">
                    Gabungan prediksi ML &amp; API pelengkap
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
                  <span className="font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
                    Komposisi Sumber Data
                  </span>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">
                      <Cpu className="h-3.5 w-3.5" />
                      {liveTotals.mlCount} Model ML
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-800">
                      <Database className="h-3.5 w-3.5" />
                      {liveTotals.apiCount} API Bahan
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#6B7078]">
                    Total {editableIngredients.length} jenis bahan aktif
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
                  <span className="font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
                    Biaya per Porsi
                  </span>
                  <p className="mt-2.5 text-2xl font-bold text-[#14171A] tabular-nums">
                    {formatRupiah(liveTotals.costPerPortion)}
                  </p>
                  <p className="mt-1.5 text-xs text-[#6B7078]">
                    Untuk {recipeData.total_portions} porsi ({recipeData.days} hari)
                  </p>
                </div>
              </section>

              {/* Mint Rationale Callout */}
              <MintInsightCallout
                title="Analisis Asisten AI PanganKu"
                badge={`${liveTotals.mlCount} ML · ${liveTotals.apiCount} API`}
                body={recipeData.rationale}
              />

              {recipeData.gemini_notice && (
                <div className="flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs leading-relaxed text-blue-950">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <p>{recipeData.gemini_notice}</p>
                </div>
              )}

              {/* Interactive Ingredient Editor Table (matching Screenshot 1!) */}
              <section className="rounded-2xl border border-[#E6E3DA] bg-white p-5 sm:p-6">
                <div className="flex flex-col items-start justify-between gap-3 border-b border-[#F0EDE6] pb-4 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="font-editorial text-xl font-semibold text-[#14171A]">
                      Daftar Bahan &amp; Estimasi Modal (Interactive Ingredient Editor)
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6B7078]">
                      Ubah takaran bahan untuk melihat simulasi modal real-time. Badge hijau berasal dari{" "}
                      <strong>Model ML Terlatih</strong>, badge biru dari{" "}
                      <strong>API Bahan Pelengkap</strong>.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddToRecipe((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Tambah Bahan ke Resep</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("ingredients")}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDCD2] bg-[#FAF9F5] px-3.5 py-2 text-xs font-semibold text-[#14171A] hover:border-[#18181B]"
                    >
                      <Database className="h-3.5 w-3.5 text-blue-600" />
                      <span>Tambah Bahan Baru (API)</span>
                    </button>
                  </div>
                </div>

                {/* Inline Add-Ingredient-to-Recipe Drawer */}
                {showAddToRecipe && (
                  <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                      <div className="md:col-span-3">
                        <label className="block font-mono text-[10px] font-semibold text-[#474C54] uppercase">
                          Sumber Data
                        </label>
                        <select
                          value={addSourceChoice}
                          onChange={(e) => {
                            setAddSourceChoice(e.target.value as "ml_model" | "custom_api");
                            setSelectedAddItem("");
                          }}
                          className="mt-1 w-full rounded-lg border border-[#DFDCD2] bg-white px-3 py-2 text-xs font-semibold"
                        >
                          <option value="custom_api">API Bahan Pelengkap ({customItems.length})</option>
                          <option value="ml_model">Model ML Terlatih ({recipeData.ml_catalog.length})</option>
                        </select>
                      </div>

                      <div className="md:col-span-5">
                        <label className="block font-mono text-[10px] font-semibold text-[#474C54] uppercase">
                          Pilih Bahan
                        </label>
                        <select
                          value={selectedAddItem}
                          onChange={(e) => setSelectedAddItem(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#DFDCD2] bg-white px-3 py-2 text-xs"
                        >
                          <option value="">-- Pilih bahan --</option>
                          {addSourceChoice === "ml_model"
                            ? recipeData.ml_catalog.map((m) => (
                                <option key={m.commodity_name} value={m.commodity_name}>
                                  {m.commodity_name} ({formatRupiah(m.predicted_price_idr)}/{m.unit})
                                </option>
                              ))
                            : customItems.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name} ({formatRupiah(c.price_idr)}/{c.unit})
                                </option>
                              ))}
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block font-mono text-[10px] font-semibold text-[#474C54] uppercase">
                          Takaran
                        </label>
                        <input
                          type="number"
                          step="0.05"
                          min="0.05"
                          value={selectedAddQty}
                          onChange={(e) => setSelectedAddQty(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#DFDCD2] bg-white px-3 py-2 text-xs tabular-nums"
                        />
                      </div>

                      <div className="flex items-end gap-2 md:col-span-2">
                        <button
                          type="button"
                          onClick={handleAddLineToRecipe}
                          disabled={!selectedAddItem}
                          className="w-full rounded-lg bg-[#18181B] px-3 py-2 text-xs font-semibold text-white hover:bg-[#2B2E36] disabled:opacity-40"
                        >
                          Masukkan
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Ingredients Table */}
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[780px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E6E3DA] font-mono text-[10px] tracking-wider text-[#6B7078] uppercase">
                        <th className="py-3 pr-3 font-semibold">Nama Bahan</th>
                        <th className="px-3 py-3 font-semibold">Sumber Data</th>
                        <th className="px-3 py-3 font-semibold">Takaran</th>
                        <th className="px-3 py-3 text-right font-semibold">Harga Satuan</th>
                        <th className="px-3 py-3 text-right font-semibold">Subtotal</th>
                        <th className="px-3 py-3 font-semibold">Risiko / Status</th>
                        <th className="py-3 pl-3 text-center font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EDE6] tabular-nums">
                      {editableIngredients.map((item) => (
                        <tr key={item.id} className="hover:bg-[#FAF9F5]">
                          <td className="py-3.5 pr-3">
                            <p className="font-bold text-[#14171A]">{item.name}</p>
                            {item.notes && (
                              <p className="mt-0.5 text-[11px] text-[#6B7078]">{item.notes}</p>
                            )}
                          </td>

                          <td className="px-3 py-3.5">
                            {item.source === "ml_model" ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap text-emerald-800">
                                <Cpu className="h-3 w-3" />
                                Model ML Terlatih
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap text-blue-800">
                                <Database className="h-3 w-3" />
                                API Bahan Pelengkap
                              </span>
                            )}
                          </td>

                          <td className="px-3 py-3.5">
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                step={item.unit === "kg" || item.unit === "liter" ? "0.05" : "1"}
                                min="0.05"
                                value={item.quantity}
                                onChange={(e) =>
                                  updateIngredientQty(item.id, Number(e.target.value) || 0.05)
                                }
                                aria-label={`Takaran ${item.name}`}
                                className="w-20 rounded-lg border border-[#DFDCD2] bg-white px-2.5 py-1 text-xs font-semibold text-[#14171A] focus:border-emerald-600 focus:outline-none"
                              />
                              <span className="text-[11px] text-[#6B7078]">{item.unit}</span>
                            </div>
                          </td>

                          <td className="px-3 py-3.5 text-right font-medium text-[#474C54]">
                            {formatRupiah(item.predicted_unit_price_idr)}
                            <span className="text-[10px] text-[#8B9098]">/{item.unit}</span>
                          </td>

                          <td className="px-3 py-3.5 text-right font-bold text-[#14171A]">
                            {formatRupiah(item.subtotal_predicted_idr)}
                          </td>

                          <td className="px-3 py-3.5">
                            {item.source === "ml_model" && item.risk_tier ? (
                              <TierBadge tier={item.risk_tier} compact />
                            ) : item.in_custom_db ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F3EE] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#5B616A]">
                                <Check className="h-3 w-3 text-emerald-600" />
                                Tersimpan di API
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleQuickSaveMissingToDb(item)}
                                className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
                              >
                                <Plus className="h-3 w-3" />
                                Simpan ke API
                              </button>
                            )}
                          </td>

                          <td className="py-3.5 pl-3 text-center">
                            <button
                              type="button"
                              onClick={() => removeIngredientFromRecipe(item.id)}
                              aria-label={`Hapus ${item.name}`}
                              className="rounded-lg p-1.5 text-[#8B9098] hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-[#E6E3DA] bg-[#FAF9F5] font-bold text-[#14171A] tabular-nums">
                        <td colSpan={4} className="px-3 py-3.5 text-right font-mono text-[11px] uppercase">
                          Total Estimasi Modal ({recipeData.total_portions} Porsi)
                        </td>
                        <td className="px-3 py-3.5 text-right text-base text-emerald-700">
                          {formatRupiah(liveTotals.totalPredicted)}
                        </td>
                        <td colSpan={2} className="px-3 py-3.5 text-xs font-medium text-[#5B616A]">
                          &asymp; {formatRupiah(liveTotals.costPerPortion)} / porsi
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>

              {/* Cooking Steps Checklist (matching Screenshot 1!) */}
              <section className="rounded-2xl border border-[#E6E3DA] bg-white p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <ChefHat className="h-4 w-4 text-emerald-700" />
                  <h3 className="font-editorial text-xl font-semibold text-[#14171A]">
                    Langkah Pembuatan Singkat (Checklist Memasak)
                  </h3>
                </div>

                <div className="mt-4 space-y-2.5">
                  {recipeData.steps.map((step, idx) => {
                    const done = Boolean(checkedSteps[idx]);
                    return (
                      <label
                        key={idx}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                          done
                            ? "border-emerald-200 bg-emerald-50/50 text-[#6B7078] line-through"
                            : "border-[#ECEAE3] bg-[#FCFBF8] text-[#14171A] hover:border-[#D8D4C9]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() =>
                            setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          className="mt-0.5 h-4 w-4 rounded border-[#CFCBBF] accent-emerald-600"
                        />
                        <span className="text-xs leading-relaxed sm:text-sm">
                          <strong className="font-semibold text-emerald-800">
                            Langkah {idx + 1}:
                          </strong>{" "}
                          {step}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: MANAJEMEN API BAHAN TAMBAHAN (/api/ingredients -> MongoDB)     */}
      {/* ===================================================================== */}
      {activeTab === "ingredients" && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left: Form Tambah Bahan Baru */}
          <section className="rounded-2xl border border-[#E6E3DA] bg-white p-6 lg:col-span-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
                <Plus className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#14171A]">
                  Tambah Bahan Pokok / Pelengkap Baru
                </h2>
                <p className="font-mono text-[10px] text-[#6B7078]">
                  POST /api/ingredients &rarr; panganku_db.custom_ingredients
                </p>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[#5B616A]">
              Tambahkan bahan yang <strong>belum tersedia di dataset 12 komoditas ML</strong> (seperti
              tepung roti, saus teriyaki, kol, tahu, tempe, keju, dll.). Bahan yang disimpan akan
              otomatis dikenali oleh <strong>Asisten Resep AI</strong>.
            </p>

            <form onSubmit={handleCreateCustomIngredient} className="mt-5 space-y-3.5">
              <div>
                <label className="block font-mono text-[10px] font-semibold tracking-wider text-[#5B616A] uppercase">
                  Nama Bahan *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Misal: Tepung Roti Panko / Saus Mentai / Ikan Kembung"
                  className="mt-1 w-full rounded-xl border border-[#DFDCD2] bg-[#FAF9F5] px-3.5 py-2.5 text-xs text-[#14171A] focus:border-emerald-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono text-[10px] font-semibold tracking-wider text-[#5B616A] uppercase">
                    Kategori
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DFDCD2] bg-[#FAF9F5] px-3 py-2.5 text-xs text-[#14171A] focus:border-emerald-600 focus:bg-white focus:outline-none"
                  >
                    {INGREDIENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-mono text-[10px] font-semibold tracking-wider text-[#5B616A] uppercase">
                    Satuan
                  </label>
                  <select
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DFDCD2] bg-[#FAF9F5] px-3 py-2.5 text-xs text-[#14171A] focus:border-emerald-600 focus:bg-white focus:outline-none"
                  >
                    {INGREDIENT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono text-[10px] font-semibold tracking-wider text-[#5B616A] uppercase">
                    Harga Satuan (Rp) *
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value.replace(/[^\d]/g, ""))}
                    placeholder="28000"
                    className="mt-1 w-full rounded-xl border border-[#DFDCD2] bg-[#FAF9F5] px-3.5 py-2.5 text-xs font-semibold text-[#14171A] tabular-nums focus:border-emerald-600 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[10px] font-semibold tracking-wider text-[#5B616A] uppercase">
                    Cakupan Wilayah
                  </label>
                  <select
                    value={newProvince}
                    onChange={(e) => setNewProvince(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DFDCD2] bg-[#FAF9F5] px-3 py-2.5 text-xs text-[#14171A] focus:border-emerald-600 focus:bg-white focus:outline-none"
                  >
                    <option value="Nasional">Nasional</option>
                    {provinces.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-mono text-[10px] font-semibold tracking-wider text-[#5B616A] uppercase">
                  Catatan Singkat (Opsional)
                </label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Misal: Kemasan 200gr di pasar tradisional"
                  className="mt-1 w-full rounded-xl border border-[#DFDCD2] bg-[#FAF9F5] px-3.5 py-2.5 text-xs text-[#14171A] focus:border-emerald-600 focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingNew}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:bg-[#CFCBBF]"
              >
                {savingNew ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Menyimpan ke MongoDB...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>Simpan Bahan ke API Database</span>
                  </>
                )}
              </button>
            </form>
          </section>

          {/* Right: Daftar Bahan API Tersimpan */}
          <section className="rounded-2xl border border-[#E6E3DA] bg-white p-6 lg:col-span-7">
            <div className="flex flex-col items-start justify-between gap-3 border-b border-[#F0EDE6] pb-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-editorial text-xl font-semibold text-[#14171A]">
                  Daftar Bahan Pelengkap di MongoDB ({filteredCustomItems.length})
                </h2>
                <p className="text-xs text-[#6B7078]">
                  Klik ikon edit untuk memperbarui harga pasaran kapan saja.
                </p>
              </div>
              <div className="flex w-full gap-2 sm:w-auto">
                <div className="relative flex-1 sm:w-44">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#7A7F88]" />
                  <input
                    type="text"
                    value={ingSearch}
                    onChange={(e) => setIngSearch(e.target.value)}
                    placeholder="Cari bahan..."
                    className="w-full rounded-full border border-[#DFDCD2] bg-[#FAF9F5] py-1.5 pr-3 pl-8 text-xs focus:border-emerald-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Filter Kategori Bahan"
                  value={ingCatFilter}
                  onChange={(e) => setIngCatFilter(e.target.value)}
                  className="rounded-full border border-[#DFDCD2] bg-[#FAF9F5] px-3 py-1.5 text-xs"
                >
                  <option value="all">Semua Kategori</option>
                  {customCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {customError ? (
              <div className="mt-4">
                <MongoErrorState
                  message={customError.message}
                  detail={customError.detail}
                  hint={customError.hint}
                  onRetry={reloadCustomIngredients}
                />
              </div>
            ) : customLoading ? (
              <div className="mt-6 flex items-center justify-center py-10 text-xs text-[#6B7078]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Memuat daftar bahan dari MongoDB...
              </div>
            ) : (
              <div className="mt-4 max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
                {filteredCustomItems.map((item) => {
                  const isEditing = editingId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-[#ECEAE3] bg-[#FCFBF8] p-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#14171A]">{item.name}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold ${
                              item.source_type === "user_added"
                                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                                : "bg-blue-50 text-blue-700 ring-1 ring-blue-200"
                            }`}
                          >
                            {item.source_type === "user_added" ? "Ditambahkan User" : "Seed API"}
                          </span>
                          <span className="text-[10px] text-[#727780]">{item.category}</span>
                        </div>
                        {item.notes && (
                          <p className="mt-1 text-[11px] text-[#6B7078]">{item.notes}</p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {isEditing ? (
                          <>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={editingPrice}
                              onChange={(e) =>
                                setEditingPrice(e.target.value.replace(/[^\d]/g, ""))
                              }
                              className="w-24 rounded-lg border border-emerald-500 bg-white px-2 py-1 text-xs font-semibold tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEditPrice(item.id)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-lg border border-[#DFDCD2] bg-white px-2 py-1 text-[11px]"
                            >
                              Batal
                            </button>
                          </>
                        ) : (
                          <>
                            <div className="text-right tabular-nums">
                              <span className="text-sm font-bold text-[#14171A]">
                                {formatRupiah(item.price_idr)}
                              </span>
                              <span className="text-[11px] text-[#727780]">/{item.unit}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(item.id);
                                setEditingPrice(String(item.price_idr));
                              }}
                              aria-label={`Edit harga ${item.name}`}
                              className="rounded-lg p-1.5 text-[#6B7078] hover:bg-white hover:text-[#14171A]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteIngredient(item)}
                              aria-label={`Hapus ${item.name}`}
                              className="rounded-lg p-1.5 text-[#8B9098] hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
