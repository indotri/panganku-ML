"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  Database,
  Filter,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  KpiGridSkeleton,
  MintInsightCallout,
  MongoErrorState,
  PanelSkeleton,
} from "@/components/StatusComponents";
import {
  formatNumber,
  formatPercent,
  formatRupiah,
  getTierMeta,
  parseTierNumber,
  prettifyFeatureName,
} from "@/lib/format";
import type { MlAuditResponse } from "@/lib/types";

interface ApiError {
  message: string;
  detail?: string;
  hint?: string;
}

const TIER_ORDER = [
  "Tier 1 - Stable Baseline",
  "Tier 2 - Moderate Price Drift",
  "Tier 3 - High Supply Strain",
  "Tier 4 - Severe Inflationary Spike",
];

function getAuditCategory(status: string): "KEPT" | "DROPPED" | "SKIPPED" {
  const upper = status.toUpperCase();
  if (upper.startsWith("DROPPED")) return "DROPPED";
  if (upper.startsWith("KEPT")) return "KEPT";
  return "SKIPPED";
}

export default function MlAuditDashboard() {
  const [data, setData] = useState<MlAuditResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);

  const [auditFilter, setAuditFilter] = useState<"ALL" | "KEPT" | "DROPPED" | "SKIPPED">("ALL");
  const [auditSearch, setAuditSearch] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setError(null);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/ml-audit", { cache: "no-store" });
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError({
            message: json.message || "Gagal memuat data evaluasi & audit model ML.",
            detail: json.detail,
            hint: json.hint,
          });
          setData(null);
        } else {
          setData(json as MlAuditResponse);
          setError(null);
        }
      } catch (err) {
        if (!active) return;
        setError({
          message: "Gagal menghubungi server API audit ML PanganKu.",
          detail: err instanceof Error ? err.message : String(err),
          hint: "Pastikan server Next.js dan container MongoDB lokal (localhost:27019) sedang berjalan.",
        });
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const regressionComparison = useMemo(() => {
    if (!data) return [];
    const oldMap = new Map(
      data.model_benchmark
        .filter((m) => m.task === "regression")
        .map((m) => [m.algorithm, m])
    );
    const cleanMap = new Map(
      data.model_benchmark_clean
        .filter((m) => m.task === "regression")
        .map((m) => [m.algorithm, m])
    );
    const algos = Array.from(new Set([...oldMap.keys(), ...cleanMap.keys()]));
    return algos.map((algorithm) => {
      const before = oldMap.get(algorithm);
      const after = cleanMap.get(algorithm);
      return {
        algorithm,
        shortName: algorithm.replace("Regressor", "").replace("Regression", "Reg"),
        rmse_before: Number((before?.rmse_idr ?? 0).toFixed(2)),
        rmse_after: Number((after?.rmse_idr ?? 0).toFixed(2)),
        mae_after: Number((after?.mae_idr ?? 0).toFixed(2)),
        r2_before: before?.r2_score ?? 0,
        r2_after: after?.r2_score ?? 0,
        is_winner_clean: Boolean(after?.is_winner),
      };
    });
  }, [data]);

  const classificationComparison = useMemo(() => {
    if (!data) return [];
    const oldMap = new Map(
      data.model_benchmark
        .filter((m) => m.task === "classification")
        .map((m) => [m.algorithm, m])
    );
    const cleanMap = new Map(
      data.model_benchmark_clean
        .filter((m) => m.task === "classification")
        .map((m) => [m.algorithm, m])
    );
    const algos = Array.from(new Set([...oldMap.keys(), ...cleanMap.keys()]));
    return algos.map((algorithm) => {
      const before = oldMap.get(algorithm);
      const after = cleanMap.get(algorithm);
      return {
        algorithm,
        shortName: algorithm.replace("Classifier", "").replace("Regression", "Reg"),
        f1_before_pct: Number(((before?.f1_score ?? 0) * 100).toFixed(2)),
        f1_after_pct: Number(((after?.f1_score ?? 0) * 100).toFixed(2)),
        acc_after_pct: Number(((after?.accuracy ?? 0) * 100).toFixed(2)),
        precision_after_pct: Number(((after?.weighted_precision ?? 0) * 100).toFixed(2)),
        recall_after_pct: Number(((after?.weighted_recall ?? 0) * 100).toFixed(2)),
        is_winner_clean: Boolean(after?.is_winner),
      };
    });
  }, [data]);

  const fiRegression = useMemo(() => {
    if (!data) return [];
    return data.feature_importance_clean
      .filter((f) => f.task === "regression")
      .sort((a, b) => b.importance_pct - a.importance_pct)
      .slice(0, 10)
      .map((f) => ({
        ...f,
        label: prettifyFeatureName(f.feature_name),
      }));
  }, [data]);

  const fiClassification = useMemo(() => {
    if (!data) return [];
    return data.feature_importance_clean
      .filter((f) => f.task === "classification")
      .sort((a, b) => b.importance_pct - a.importance_pct)
      .slice(0, 10)
      .map((f) => ({
        ...f,
        label: prettifyFeatureName(f.feature_name),
      }));
  }, [data]);

  const confusionGrid = useMemo(() => {
    if (!data) return { tiers: TIER_ORDER, matrix: new Map<string, number>(), maxVal: 1, total: 0, correct: 0, modelName: "-" };
    const matrix = new Map<string, number>();
    let maxVal = 1;
    let total = 0;
    let correct = 0;
    let modelName = "-";

    const discoveredTiers = new Set<string>(TIER_ORDER);
    for (const cell of data.confusion_matrix) {
      discoveredTiers.add(cell.actual_tier);
      discoveredTiers.add(cell.predicted_risk_tier);
      const key = `${cell.actual_tier}|||${cell.predicted_risk_tier}`;
      const val = Number(cell.jumlah) || 0;
      matrix.set(key, (matrix.get(key) || 0) + val);
      if (val > maxVal) maxVal = val;
      total += val;
      if (cell.actual_tier === cell.predicted_risk_tier) correct += val;
      if (cell.model) modelName = cell.model;
    }

    const tiers = Array.from(discoveredTiers).sort(
      (a, b) => parseTierNumber(a) - parseTierNumber(b)
    );

    return { tiers, matrix, maxVal, total, correct, modelName };
  }, [data]);

  const auditCounts = useMemo(() => {
    if (!data) return { ALL: 0, KEPT: 0, DROPPED: 0, SKIPPED: 0 };
    const counts = { ALL: data.leakage_audit_report.length, KEPT: 0, DROPPED: 0, SKIPPED: 0 };
    for (const row of data.leakage_audit_report) {
      const cat = getAuditCategory(row.status);
      counts[cat] += 1;
    }
    return counts;
  }, [data]);

  const filteredAuditRows = useMemo(() => {
    if (!data) return [];
    const q = auditSearch.trim().toLowerCase();
    return data.leakage_audit_report.filter((row) => {
      const cat = getAuditCategory(row.status);
      if (auditFilter !== "ALL" && cat !== auditFilter) return false;
      if (q) {
        const hay = `${row.column_name} ${row.data_type} ${row.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, auditFilter, auditSearch]);

  if (loading) {
    return (
      <div className="space-y-8">
        <PanelSkeleton height="h-44" />
        <KpiGridSkeleton count={4} />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <PanelSkeleton height="h-80" />
          <PanelSkeleton height="h-80" />
        </div>
        <PanelSkeleton height="h-80" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="py-10">
        <MongoErrorState
          message={error?.message || "Data audit ML belum tersedia."}
          detail={error?.detail}
          hint={error?.hint}
          onRetry={handleRetry}
        />
      </div>
    );
  }

  const regWinnerClean = data.model_benchmark_clean.find(
    (m) => m.task === "regression" && m.is_winner
  );
  const clfWinnerClean = data.model_benchmark_clean.find(
    (m) => m.task === "classification" && m.is_winner
  );

  return (
    <div className="space-y-8">
      {/* Deep Navy Hero Banner (directly matching Screenshot 3's ML Analytics Banner) */}
      <section className="rounded-2xl bg-[#121A32] px-6 py-7 text-white shadow-sm sm:px-8 sm:py-8">
        <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-3 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-300 uppercase ring-1 ring-emerald-400/30">
                <ShieldCheck className="h-3 w-3" />
                Audit Produksi Anti-Leakage
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[10px] text-slate-200">
                PySpark MLlib &middot; HDFS
              </span>
            </div>
            <h1 className="mt-3 font-editorial text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Evaluasi &amp; Audit Model Machine Learning
            </h1>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              Transparansi penuh perbandingan performa sebelum dan sesudah pembersihan data leakage,
              kontribusi fitur fundamental, confusion matrix klasifikasi risiko, serta audit status
              setiap kolom dataset harga sembako.
            </p>
          </div>

          <div className="shrink-0 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-left backdrop-blur-xs">
            <div className="flex items-center gap-2 font-mono text-[10px] font-semibold tracking-wider text-emerald-300 uppercase">
              <Database className="h-3.5 w-3.5" />
              Sumber Koleksi MongoDB
            </div>
            <p className="mt-1 font-mono text-xs text-white">
              5 koleksi audit aktif (panganku_db)
            </p>
            <p className="mt-0.5 text-[11px] text-slate-300">
              {auditCounts.KEPT} fitur KEPT &middot; {auditCounts.DROPPED} kolom DROPPED
            </p>
          </div>
        </div>
      </section>

      {/* 4 Production Summary KPI Cards (matching Screenshot 3 metric row) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
          <span className="font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
            R² Regresi Produksi
          </span>
          <p className="mt-2.5 text-3xl font-bold text-emerald-700 tabular-nums">
            {regWinnerClean?.r2_score ? formatPercent(regWinnerClean.r2_score * 100, 2) : "-"}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7078]">
            {regWinnerClean?.algorithm ?? "-"} (Bersih)
          </p>
        </div>

        <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
          <span className="font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
            RMSE Regresi Bersih
          </span>
          <p className="mt-2.5 text-3xl font-bold text-[#14171A] tabular-nums">
            {formatRupiah(regWinnerClean?.rmse_idr)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7078] tabular-nums">
            MAE {formatRupiah(regWinnerClean?.mae_idr)} (realistis tanpa bocor target)
          </p>
        </div>

        <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
          <span className="font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
            F1-Score Klasifikasi
          </span>
          <p className="mt-2.5 text-3xl font-bold text-blue-700 tabular-nums">
            {clfWinnerClean?.f1_score ? formatPercent(clfWinnerClean.f1_score * 100, 2) : "-"}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7078]">
            {clfWinnerClean?.algorithm ?? "-"} (Akurasi{" "}
            {clfWinnerClean?.accuracy ? formatPercent(clfWinnerClean.accuracy * 100, 2) : "-"})
          </p>
        </div>

        <div className="rounded-2xl border border-red-200/80 bg-white p-5">
          <span className="font-mono text-[10px] font-semibold tracking-wider text-red-700 uppercase">
            Kolom Leakage Dibuang
          </span>
          <p className="mt-2.5 text-3xl font-bold text-red-600 tabular-nums">
            {auditCounts.DROPPED} Kolom
          </p>
          <p className="mt-1.5 text-xs text-[#6B7078]">
            Dari {auditCounts.ALL} kolom diaudit ({auditCounts.KEPT} dipertahankan)
          </p>
        </div>
      </section>

      {/* Methodology & Leakage Rationale Callout (echoing Screenshot 3 methodology note) */}
      <MintInsightCallout
        title="Mengapa Pembersihan Data Leakage Penting?"
        badge="Audit Integritas Model"
        body={`Sebelum audit, LinearRegression menghasilkan RMSE semu Rp 1 (R² = 1,0000) karena kolom turunan/post-hoc ikut masuk ke fitur latih. Setelah ${auditCounts.DROPPED} kolom berstatus DROPPED disingkirkan, model produksi RandomForestRegressor (R² = 99,31%, MAE = Rp 1.334) dan DecisionTreeClassifier (Akurasi = 96,24%) belajar murni dari sinyal fundamental pasar.`}
      />

      {/* Before vs After Comparison Charts */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Regression RMSE Before vs After */}
        <div className="rounded-2xl border border-[#E6E3DA] bg-white p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
                Benchmark Regresi Harga
              </p>
              <h2 className="mt-1 font-editorial text-xl font-semibold text-[#14171A]">
                RMSE (Rp): Before Leakage vs After Bersih
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7078]">
                Makin kecil nilai RMSE makin akurat &mdash; perhatikan lonjakan realistis setelah kolom bocor dihapus.
              </p>
            </div>
          </div>

          <div className="mt-5 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={regressionComparison}
                margin={{ top: 8, right: 10, left: 10, bottom: 4 }}
                barGap={8}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEAE3" vertical={false} />
                <XAxis
                  dataKey="shortName"
                  tick={{ fill: "#474C54", fontSize: 12, fontWeight: 600 }}
                  axisLine={{ stroke: "#E6E3DA" }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => `Rp ${Math.round(v).toLocaleString("id-ID")}`}
                  tick={{ fill: "#6B7078", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                />
                <Tooltip
                  formatter={(value, name) => [formatRupiah(Number(value)), String(name)]}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.algorithm || ""}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #E6E3DA",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar
                  dataKey="rmse_before"
                  name="Before (Ada Leakage)"
                  fill="#F59E0B"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                />
                <Bar
                  dataKey="rmse_after"
                  name="After (Produksi Bersih)"
                  fill="#059669"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 overflow-x-auto border-t border-[#F0EDE6] pt-3">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="font-mono text-[10px] text-[#727780] uppercase">
                  <th className="py-1.5">Algoritma</th>
                  <th className="py-1.5 text-right">RMSE Before</th>
                  <th className="py-1.5 text-right">RMSE After</th>
                  <th className="py-1.5 text-right">MAE After</th>
                  <th className="py-1.5 text-right">R² After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F2EC]">
                {regressionComparison.map((row) => (
                  <tr key={row.algorithm}>
                    <td className="py-2 font-semibold text-[#14171A]">
                      <span className="inline-flex items-center gap-1.5">
                        {row.algorithm}
                        {row.is_winner_clean && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                            <Award className="h-2.5 w-2.5" />
                            WINNER
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-2 text-right text-amber-700">
                      {formatRupiah(row.rmse_before)}
                    </td>
                    <td className="py-2 text-right font-semibold text-emerald-700">
                      {formatRupiah(row.rmse_after)}
                    </td>
                    <td className="py-2 text-right text-[#474C54]">
                      {formatRupiah(row.mae_after)}
                    </td>
                    <td className="py-2 text-right font-mono text-[#14171A]">
                      {row.r2_after.toFixed(4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Classification F1-Score Before vs After */}
        <div className="rounded-2xl border border-[#E6E3DA] bg-white p-6">
          <div>
            <p className="font-mono text-[10px] font-semibold tracking-wider text-blue-700 uppercase">
              Benchmark Klasifikasi Risiko Inflasi
            </p>
            <h2 className="mt-1 font-editorial text-xl font-semibold text-[#14171A]">
              F1-Score (%): Before Leakage vs After Bersih
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7078]">
              Makin tinggi F1-Score makin seimbang antara presisi dan recall antar 4 kelas Tier Risiko.
            </p>
          </div>

          <div className="mt-5 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={classificationComparison}
                margin={{ top: 8, right: 10, left: 0, bottom: 4 }}
                barGap={8}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEAE3" vertical={false} />
                <XAxis
                  dataKey="shortName"
                  tick={{ fill: "#474C54", fontSize: 12, fontWeight: 600 }}
                  axisLine={{ stroke: "#E6E3DA" }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fill: "#6B7078", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={46}
                />
                <Tooltip
                  formatter={(value, name) => [`${Number(value).toFixed(2)}%`, String(name)]}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.algorithm || ""}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #E6E3DA",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar
                  dataKey="f1_before_pct"
                  name="Before (Ada Leakage)"
                  fill="#94A3B8"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                />
                <Bar
                  dataKey="f1_after_pct"
                  name="After (Produksi Bersih)"
                  fill="#2563EB"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 overflow-x-auto border-t border-[#F0EDE6] pt-3">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="font-mono text-[10px] text-[#727780] uppercase">
                  <th className="py-1.5">Algoritma</th>
                  <th className="py-1.5 text-right">F1 Before</th>
                  <th className="py-1.5 text-right">F1 After</th>
                  <th className="py-1.5 text-right">Akurasi After</th>
                  <th className="py-1.5 text-right">Presisi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F2EC]">
                {classificationComparison.map((row) => (
                  <tr key={row.algorithm}>
                    <td className="py-2 font-semibold text-[#14171A]">
                      <span className="inline-flex items-center gap-1.5">
                        {row.algorithm}
                        {row.is_winner_clean && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-blue-700 ring-1 ring-blue-200">
                            <Award className="h-2.5 w-2.5" />
                            WINNER
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-2 text-right text-[#6B7078]">
                      {formatPercent(row.f1_before_pct, 2)}
                    </td>
                    <td className="py-2 text-right font-semibold text-blue-700">
                      {formatPercent(row.f1_after_pct, 2)}
                    </td>
                    <td className="py-2 text-right text-[#14171A]">
                      {formatPercent(row.acc_after_pct, 2)}
                    </td>
                    <td className="py-2 text-right text-[#474C54]">
                      {formatPercent(row.precision_after_pct, 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Top 10 Feature Importance Horizontal Bar Charts (echoing Screenshot 3) */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Regression Feature Importance */}
        <div className="rounded-2xl border border-[#E6E3DA] bg-white p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
                Feature Importance Bersih
              </p>
              <h2 className="mt-1 font-editorial text-xl font-semibold text-[#14171A]">
                Top 10 Penentu Harga (Regresi)
              </h2>
            </div>
            <SlidersHorizontal className="h-4 w-4 text-[#8B9098]" />
          </div>

          <div className="mt-4 h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={fiRegression}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEAE3" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fill: "#6B7078", fontSize: 11 }}
                  axisLine={{ stroke: "#E6E3DA" }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={175}
                  tick={{ fill: "#374151", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => [`${Number(value).toFixed(2)}%`, "Kontribusi"]}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #E6E3DA",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="importance_pct" radius={[0, 6, 6, 0]} maxBarSize={18}>
                  {fiRegression.map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={idx === 0 ? "#059669" : idx < 3 ? "#10B981" : "#6EE7B7"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Classification Feature Importance */}
        <div className="rounded-2xl border border-[#E6E3DA] bg-white p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] font-semibold tracking-wider text-blue-700 uppercase">
                Feature Importance Bersih
              </p>
              <h2 className="mt-1 font-editorial text-xl font-semibold text-[#14171A]">
                Top 10 Penentu Risiko Inflasi (Klasifikasi)
              </h2>
            </div>
            <SlidersHorizontal className="h-4 w-4 text-[#8B9098]" />
          </div>

          <div className="mt-4 h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={fiClassification}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEAE3" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fill: "#6B7078", fontSize: 11 }}
                  axisLine={{ stroke: "#E6E3DA" }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={175}
                  tick={{ fill: "#374151", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => [`${Number(value).toFixed(2)}%`, "Kontribusi"]}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #E6E3DA",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="importance_pct" radius={[0, 6, 6, 0]} maxBarSize={18}>
                  {fiClassification.map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={idx === 0 ? "#1D4ED8" : idx < 3 ? "#3B82F6" : "#93C5FD"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Confusion Matrix 4x4 Heatmap Table */}
      <section className="rounded-2xl border border-[#E6E3DA] bg-white p-6">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <p className="font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
              Evaluasi Klasifikasi &middot; {confusionGrid.modelName}
            </p>
            <h2 className="mt-1 font-editorial text-xl font-semibold text-[#14171A]">
              Tabel Confusion Matrix (Tier Aktual vs Tier Prediksi)
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-emerald-50 px-3 py-1 font-mono text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200 tabular-nums">
              Tepat: {formatNumber(confusionGrid.correct)} / {formatNumber(confusionGrid.total)} (
              {confusionGrid.total > 0
                ? formatPercent((confusionGrid.correct / confusionGrid.total) * 100, 2)
                : "0%"}
              )
            </span>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[640px] border-separate border-spacing-1.5 text-center text-xs">
            <thead>
              <tr>
                <th className="rounded-xl bg-[#F4F3EE] px-3 py-2.5 text-left font-mono text-[10px] font-semibold tracking-wider text-[#5B616A] uppercase">
                  Aktual \ Prediksi
                </th>
                {confusionGrid.tiers.map((tier) => {
                  const meta = getTierMeta(tier);
                  return (
                    <th
                      key={tier}
                      className="rounded-xl bg-[#F4F3EE] px-3 py-2.5 font-semibold text-[#14171A]"
                    >
                      <span className="block">{meta.shortLabel}</span>
                      <span className="block text-[10px] font-normal text-[#6B7078]">
                        {meta.indonesianLabel}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {confusionGrid.tiers.map((actualTier) => {
                const actualMeta = getTierMeta(actualTier);
                return (
                  <tr key={actualTier}>
                    <td className="rounded-xl bg-[#FAF9F5] px-3 py-3 text-left font-semibold text-[#14171A]">
                      <span className="inline-flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${actualMeta.dotClass}`} />
                        <span>{actualMeta.shortLabel}</span>
                        <span className="hidden text-[11px] font-normal text-[#6B7078] sm:inline">
                          ({actualMeta.indonesianLabel})
                        </span>
                      </span>
                    </td>
                    {confusionGrid.tiers.map((predTier) => {
                      const val = confusionGrid.matrix.get(`${actualTier}|||${predTier}`) || 0;
                      const isDiagonal = actualTier === predTier;
                      const ratio = confusionGrid.maxVal > 0 ? val / confusionGrid.maxVal : 0;

                      let cellStyle = "bg-[#FAF9F5] text-[#9CA1AA]";
                      if (val > 0 && isDiagonal) {
                        cellStyle =
                          ratio > 0.5
                            ? "bg-emerald-600 text-white font-bold shadow-2xs"
                            : "bg-emerald-100 text-emerald-900 font-bold";
                      } else if (val > 0 && !isDiagonal) {
                        cellStyle = "bg-amber-50 text-amber-900 font-semibold ring-1 ring-amber-200";
                      }

                      return (
                        <td
                          key={predTier}
                          className={`rounded-xl px-3 py-3 text-sm transition-colors ${cellStyle}`}
                        >
                          {formatNumber(val)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11px] text-[#6B7078]">
          Sel hijau diagonal menunjukkan jumlah prediksi tepat sasaran; sel oranye menunjukkan
          misklasifikasi antar tier berdekatan.
        </p>
      </section>

      {/* Leakage Audit Report Table with KEPT / DROPPED Filter */}
      <section className="rounded-2xl border border-[#E6E3DA] bg-white p-6">
        <div className="flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <p className="font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
              Koleksi: leakage_audit_report
            </p>
            <h2 className="mt-1 font-editorial text-xl font-semibold text-[#14171A]">
              Tabel Audit Kolom Data Leakage (KEPT vs DROPPED)
            </h2>
          </div>

          <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-center lg:w-auto">
            {/* Search column */}
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#7A7F88]" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Cari nama kolom..."
                className="w-full rounded-full border border-[#DFDCD2] bg-[#FAF9F5] py-1.5 pr-3 pl-8 text-xs text-[#14171A] focus:border-emerald-600 focus:bg-white focus:outline-none"
              />
            </div>

            {/* Status Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <Filter className="mr-0.5 hidden h-3.5 w-3.5 text-[#7A7F88] sm:block" />
              {(["ALL", "KEPT", "DROPPED", "SKIPPED"] as const).map((statusKey) => {
                const active = auditFilter === statusKey;
                const labelMap = {
                  ALL: `Semua (${auditCounts.ALL})`,
                  KEPT: `KEPT (${auditCounts.KEPT})`,
                  DROPPED: `DROPPED (${auditCounts.DROPPED})`,
                  SKIPPED: `SKIPPED (${auditCounts.SKIPPED})`,
                };
                return (
                  <button
                    key={statusKey}
                    type="button"
                    onClick={() => setAuditFilter(statusKey)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? "border-[#18181B] bg-[#18181B] text-white"
                        : "border-[#E2DFD7] bg-white text-[#474C54] hover:border-[#18181B]"
                    }`}
                  >
                    {labelMap[statusKey]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6E3DA] font-mono text-[10px] tracking-wider text-[#6B7078] uppercase">
                <th className="py-3 pr-4 font-semibold">Nama Kolom</th>
                <th className="px-4 py-3 font-semibold">Tipe Data</th>
                <th className="px-4 py-3 font-semibold">Korelasi dgn Harga</th>
                <th className="py-3 pl-4 font-semibold">Keputusan Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE6]">
              {filteredAuditRows.map((row) => {
                const category = getAuditCategory(row.status);
                const corr = row.corr_with_price;
                const absCorr = corr !== null && corr !== undefined ? Math.min(1, Math.abs(corr)) : 0;

                return (
                  <tr key={row.column_name} className="hover:bg-[#FAF9F5]">
                    <td className="py-3 pr-4 font-mono text-xs font-semibold text-[#14171A]">
                      {row.column_name}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#6B7078]">
                      {row.data_type}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {corr !== null && corr !== undefined ? (
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-14 font-mono font-semibold ${
                              Math.abs(corr) >= 0.9 ? "text-red-600" : "text-[#14171A]"
                            }`}
                          >
                            {corr.toFixed(4)}
                          </span>
                          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#ECEAE3]">
                            <div
                              className={`h-full rounded-full ${
                                category === "DROPPED" ? "bg-red-500" : "bg-emerald-600"
                              }`}
                              style={{ width: `${Math.round(absCorr * 100)}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="font-mono text-[#9CA1AA]">&mdash;</span>
                      )}
                    </td>
                    <td className="py-3 pl-4">
                      {category === "DROPPED" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-red-700">
                          <ShieldAlert className="h-3 w-3" />
                          {row.status}
                        </span>
                      ) : category === "KEPT" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          {row.status}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDCD2] bg-[#F4F3EE] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#5B616A]">
                          {row.status}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {filteredAuditRows.length === 0 && (
            <p className="py-8 text-center text-sm text-[#6B7078]">
              Tidak ada kolom yang cocok dengan filter tersebut.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
