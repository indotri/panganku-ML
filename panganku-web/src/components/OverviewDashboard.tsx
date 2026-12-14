"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart2,
  CheckCircle2,
  ChefHat,
  Database,
  ShieldCheck,
  ShoppingBasket,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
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
  TierBadge,
} from "@/components/StatusComponents";
import IndonesiaMapPanel from "@/components/IndonesiaMapPanel";
import { formatNumber, formatPercent, formatRupiah, getTierMeta } from "@/lib/format";
import type { OverviewResponse } from "@/lib/types";

interface ApiError {
  message: string;
  detail?: string;
  hint?: string;
}

export default function OverviewDashboard() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [priceView, setPriceView] = useState<"all" | "avg">("all");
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
        const res = await fetch("/api/overview", { cache: "no-store" });
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError({
            message: json.message || "Gagal memuat ringkasan data PanganKu.",
            detail: json.detail,
            hint: json.hint,
          });
          setData(null);
        } else {
          setData(json as OverviewResponse);
          setError(null);
        }
      } catch (err) {
        if (!active) return;
        setError({
          message: "Gagal menghubungi server API lokal PanganKu.",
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

  const donutData = useMemo(() => {
    if (!data) return [];
    return data.risk_tier_summary.map((row) => {
      const meta = getTierMeta(row.inflation_spike_risk_tier);
      const pct = data.total_records > 0 ? (row.total_records / data.total_records) * 100 : 0;
      return {
        tier: row.inflation_spike_risk_tier,
        shortLabel: meta.shortLabel,
        indonesianLabel: meta.indonesianLabel,
        total_records: row.total_records,
        pct,
        color: meta.hex,
      };
    });
  }, [data]);

  const barData = useMemo(() => {
    if (!data) return [];
    return data.risk_tier_summary.map((row) => {
      const meta = getTierMeta(row.inflation_spike_risk_tier);
      return {
        name: `${meta.shortLabel}`,
        fullLabel: `${meta.shortLabel} (${meta.indonesianLabel})`,
        min_price_idr: Math.round(row.min_price_idr),
        avg_price_idr: Math.round(row.avg_price_idr),
        max_price_idr: Math.round(row.max_price_idr),
        color: meta.hex,
      };
    });
  }, [data]);

  if (loading) {
    return (
      <div className="space-y-8">
        <div className="mx-auto max-w-2xl space-y-3 text-center">
          <div className="mx-auto h-5 w-48 animate-pulse rounded-full bg-[#E6E3DA]" />
          <div className="mx-auto h-11 w-4/5 animate-pulse rounded-xl bg-[#E6E3DA]" />
          <div className="mx-auto h-4 w-3/5 animate-pulse rounded bg-[#ECEAE3]" />
        </div>
        <KpiGridSkeleton count={4} />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <PanelSkeleton height="h-88" />
          <PanelSkeleton height="h-88" />
        </div>
        <PanelSkeleton height="h-64" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="py-10">
        <MongoErrorState
          message={error?.message || "Data belum tersedia."}
          detail={error?.detail}
          hint={error?.hint}
          onRetry={handleRetry}
        />
      </div>
    );
  }

  const tier3And4Count = data.risk_tier_summary
    .filter((r) => getTierMeta(r.inflation_spike_risk_tier).number >= 3)
    .reduce((acc, r) => acc + r.total_records, 0);
  const tier3And4Pct = data.total_records > 0 ? (tier3And4Count / data.total_records) * 100 : 0;

  return (
    <div className="space-y-8">
      {/* Editorial Hero Header (matches PanganKu reference aesthetic) */}
      <section className="mx-auto max-w-3xl text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/90 px-3.5 py-1 font-mono text-[11px] font-semibold tracking-wider text-emerald-800 uppercase">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Data Aktual MongoDB &middot; {formatNumber(data.total_records)} Observasi Harga Pangan
        </div>

        <h1 className="mt-4 font-editorial text-4xl font-semibold tracking-tight text-[#14171A] sm:text-5xl">
          Pantauan Harga Sembako &amp; Risiko Inflasi Pangan
        </h1>

        <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-[#5B616A] sm:text-base">
          Dashboard analitik berbasis Hadoop HDFS dan PySpark MLlib untuk membantu ibu rumah tangga
          memantau harga eceran, mewaspadai lonjakan inflasi, dan merencanakan belanja harian secara hemat.
        </p>

        {/* Action Pills directly echoing reference hero CTA row */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Link
            href="/resep"
            className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
          >
            <ChefHat className="h-3.5 w-3.5" />
            <span>Buat Resep AI &amp; Hitung Modal</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href="/belanja"
            className="inline-flex items-center gap-2 rounded-full bg-[#18181B] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#2B2E36]"
          >
            <ShoppingBasket className="h-3.5 w-3.5" />
            <span>Asisten Belanja</span>
          </Link>
          <Link
            href="/audit-ml"
            className="inline-flex items-center gap-2 rounded-full border border-[#D8D4C9] bg-white px-5 py-2.5 text-xs font-semibold text-[#14171A] transition-colors hover:border-[#18181B]"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
            <span>Evaluasi &amp; Audit ML</span>
          </Link>
        </div>
      </section>

      {/* 4 Kartu KPI Utama */}
      <section aria-label="Ringkasan KPI Utama" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* KPI 1: Total Data */}
        <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
              Total Data Teranalisis
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F4F3EE] text-[#14171A]">
              <Database className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-[#14171A] tabular-nums">
            {formatNumber(data.total_records)}
          </p>
          <p className="mt-2 text-xs text-[#6B7078]">
            Baris harga eceran lintas 4 tier risiko inflasi
          </p>
        </div>

        {/* KPI 2: Model Regresi Terbaik */}
        <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
              Model Regresi Terbaik
            </span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
              R² {data.regression_winner?.r2_score?.toFixed(4).replace(".", ",") ?? "-"}
            </span>
          </div>
          <p className="mt-3 truncate text-lg font-bold tracking-tight text-[#14171A]">
            {data.regression_winner?.algorithm ?? "-"}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5B616A] tabular-nums">
            <span>
              MAE <strong className="text-[#14171A]">{formatRupiah(data.regression_winner?.mae_idr)}</strong>
            </span>
            <span className="text-[#D4D0C5]">&bull;</span>
            <span>
              RMSE <strong className="text-[#14171A]">{formatRupiah(data.regression_winner?.rmse_idr)}</strong>
            </span>
          </div>
        </div>

        {/* KPI 3: Akurasi Model Risiko Inflasi */}
        <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-semibold tracking-wider text-[#6B7078] uppercase">
              Akurasi Risiko Inflasi
            </span>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-blue-700 ring-1 ring-blue-200">
              F1 {data.classification_winner?.f1_score?.toFixed(4).replace(".", ",") ?? "-"}
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-emerald-700 tabular-nums">
            {data.classification_winner?.accuracy
              ? formatPercent(data.classification_winner.accuracy * 100, 2)
              : "-"}
          </p>
          <p className="mt-2 truncate text-xs text-[#6B7078]">
            {data.classification_winner?.algorithm ?? "-"} (Produksi Bersih)
          </p>
        </div>

        {/* KPI 4: Rata-rata Harga Tier 4 */}
        <div className="rounded-2xl border border-red-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-semibold tracking-wider text-red-700 uppercase">
              Rata-rata Harga Tier 4
            </span>
            <span className="rounded-full bg-red-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-red-700 ring-1 ring-red-200">
              Kritis
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-[#14171A] tabular-nums">
            {formatRupiah(data.tier4_avg_price_idr)}
          </p>
          <p className="mt-2 text-xs text-[#6B7078] tabular-nums">
            {formatNumber(data.tier4_total_records)} catatan berisiko lonjakan tajam
          </p>
        </div>
      </section>

      {/* Interactive Indonesia Province Map */}
      {data.province_map && data.province_map.length > 0 && (
        <IndonesiaMapPanel
          provinceMap={data.province_map}
          availableCommodities={data.available_commodities || []}
        />
      )}

      {/* Mint Rationale Callout */}
      <MintInsightCallout
        title="Ringkasan Kondisi Belanja Hari Ini"
        badge="Analisis Otomatis"
        body={`Dari ${formatNumber(data.total_records)} data harga sembako yang dianalisis, sebanyak ${formatPercent(
          tier3And4Pct,
          1
        )} (${formatNumber(
          tier3And4Count
        )} catatan) masuk kategori Risiko Tinggi hingga Kritis (Tier 3–4) dengan rata-rata harga Tier 4 mencapai ${formatRupiah(
          data.tier4_avg_price_idr
        )}. Prioritaskan pembelian stok mingguan pada komoditas Tier 1–2 yang lebih stabil.`}
      />

      {/* Charts Grid: Donut Proportion + Bar Price Comparison */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Donut Chart */}
        <div className="flex flex-col rounded-2xl border border-[#E6E3DA] bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] lg:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
                Proporsi Data Risiko
              </p>
              <h2 className="mt-1 font-editorial text-xl font-semibold text-[#14171A]">
                Distribusi Jumlah Data per Tier 1–4
              </h2>
            </div>
            <BarChart2 className="h-4 w-4 text-[#8B9098]" />
          </div>

          <div className="relative mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData}
                  dataKey="total_records"
                  nameKey="shortLabel"
                  cx="50%"
                  cy="50%"
                  innerRadius={62}
                  outerRadius={94}
                  paddingAngle={3}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                >
                  {donutData.map((entry) => (
                    <Cell key={entry.tier} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => [
                    `${formatNumber(Number(value))} rekaman`,
                    "Jumlah Data",
                  ]}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #E6E3DA",
                    boxShadow: "0 6px 20px rgba(15,23,42,0.08)",
                    fontSize: "12px",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            {/* Center Total Readout */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-[#7A7F88] uppercase">
                Total Data
              </span>
              <span className="text-xl font-bold text-[#14171A] tabular-nums">
                {formatNumber(data.total_records)}
              </span>
            </div>
          </div>

          {/* Legend Rows */}
          <div className="mt-4 space-y-2 border-t border-[#F0EDE6] pt-4">
            {donutData.map((item) => (
              <div
                key={item.tier}
                className="flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="font-semibold text-[#14171A]">{item.shortLabel}</span>
                  <span className="text-[#6B7078]">{item.indonesianLabel}</span>
                </div>
                <div className="flex items-center gap-2 tabular-nums">
                  <span className="font-semibold text-[#14171A]">
                    {formatNumber(item.total_records)}
                  </span>
                  <span className="w-12 text-right font-mono text-[11px] text-[#727780]">
                    {formatPercent(item.pct, 1)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bar Chart: Avg, Min, Max per Tier */}
        <div className="flex flex-col rounded-2xl border border-[#E6E3DA] bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] lg:col-span-7">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <p className="font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
                Perbandingan Harga Eceran
              </p>
              <h2 className="mt-1 font-editorial text-xl font-semibold text-[#14171A]">
                Harga Minimum, Rata-rata &amp; Maksimum per Tier
              </h2>
            </div>

            <div className="inline-flex rounded-full border border-[#E2DFD7] bg-[#F4F3EE] p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setPriceView("all")}
                className={`rounded-full px-3 py-1 transition-colors ${
                  priceView === "all"
                    ? "bg-[#18181B] text-white"
                    : "text-[#5B616A] hover:text-[#14171A]"
                }`}
              >
                Min / Rata-rata / Maks
              </button>
              <button
                type="button"
                onClick={() => setPriceView("avg")}
                className={`rounded-full px-3 py-1 transition-colors ${
                  priceView === "avg"
                    ? "bg-[#18181B] text-white"
                    : "text-[#5B616A] hover:text-[#14171A]"
                }`}
              >
                Fokus Rata-rata
              </button>
            </div>
          </div>

          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={barData}
                margin={{ top: 8, right: 12, left: 10, bottom: 4 }}
                barGap={6}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEAE3" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "#474C54", fontSize: 12, fontWeight: 600 }}
                  axisLine={{ stroke: "#E6E3DA" }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(val: number) =>
                    val >= 1000 ? `Rp ${Math.round(val / 1000)}rb` : `Rp ${val}`
                  }
                  tick={{ fill: "#6B7078", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip
                  formatter={(value, name) => [formatRupiah(Number(value)), String(name)]}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.fullLabel || ""
                  }
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #E6E3DA",
                    boxShadow: "0 6px 20px rgba(15,23,42,0.08)",
                    fontSize: "12px",
                  }}
                />
                {priceView === "all" ? (
                  <>
                    <Bar
                      dataKey="min_price_idr"
                      name="Harga Minimum"
                      fill="#94A3B8"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={26}
                    />
                    <Bar
                      dataKey="avg_price_idr"
                      name="Harga Rata-rata"
                      fill="#059669"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={26}
                    />
                    <Bar
                      dataKey="max_price_idr"
                      name="Harga Maksimum"
                      fill="#D97706"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={26}
                    />
                  </>
                ) : (
                  <Bar
                    dataKey="avg_price_idr"
                    name="Harga Rata-rata"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={54}
                  >
                    {barData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0EDE6] pt-3 text-[11px] text-[#6B7078]">
            <div className="flex flex-wrap items-center gap-4">
              {priceView === "all" ? (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
                      style={{ backgroundColor: "#94A3B8" }}
                    />
                    Minimum
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
                      style={{ backgroundColor: "#059669" }}
                    />
                    Rata-rata
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
                      style={{ backgroundColor: "#D97706" }}
                    />
                    Maksimum
                  </span>
                </>
              ) : (
                <span>Warna batang mewakili tingkat risiko Tier 1 (Hijau) hingga Tier 4 (Merah).</span>
              )}
            </div>
            <span className="font-mono text-[10px]">Satuan: Rupiah (IDR)</span>
          </div>
        </div>
      </section>

      {/* Dark Emerald Highlight Banner + Panel Peringatan Lonjakan Tinggi */}
      <section id="peringatan-lonjakan" className="space-y-4">
        <div className="rounded-2xl bg-[#0B4F3C] px-6 py-6 text-white shadow-sm sm:px-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-100 uppercase">
                  <AlertTriangle className="h-3 w-3 text-amber-300" />
                  Peringatan Dini Belanja
                </span>
                <span className="rounded-full bg-red-500/25 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-red-100 ring-1 ring-red-300/30">
                  Tier 3 &amp; Tier 4
                </span>
              </div>
              <h2 className="mt-2.5 font-editorial text-2xl font-semibold text-white sm:text-3xl">
                Komoditas Berisiko Lonjakan Harga Tinggi
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-emerald-100/85 sm:text-sm">
                Daftar komoditas berikut terdeteksi berada pada tekanan pasokan tinggi (Tier 3–4).
                Pertimbangkan membeli porsi harian secukupnya atau memilih bahan pengganti lebih hemat.
              </p>
            </div>
            <Link
              href="/belanja?tier=3,4"
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-4 py-2.5 text-xs font-semibold text-[#0B4F3C] transition-colors hover:bg-emerald-50"
            >
              <span>Kelola di Keranjang</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* High Risk Commodity Alert Cards */}
        {data.high_risk_alerts.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.high_risk_alerts.map((alert, idx) => (
              <div
                key={`${alert.commodity_name}-${alert.province}-${idx}`}
                className="flex flex-col justify-between rounded-2xl border border-[#E6E3DA] bg-white p-5 transition-colors hover:border-[#CFCBBF]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#14171A]">{alert.commodity_name}</h3>
                      <p className="mt-0.5 text-xs text-[#6B7078]">
                        {alert.province} &middot; {alert.market_type}
                      </p>
                    </div>
                    <TierBadge tier={alert.predicted_risk_tier} compact />
                  </div>

                  <div className="mt-4 flex items-baseline justify-between rounded-xl bg-[#F7F6F2] px-3.5 py-2.5">
                    <div>
                      <span className="block font-mono text-[10px] text-[#727780] uppercase">
                        Prediksi Harga
                      </span>
                      <span className="text-lg font-bold text-[#14171A] tabular-nums">
                        {formatRupiah(alert.predicted_price_idr)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block font-mono text-[10px] text-[#727780] uppercase">
                        Harga Eceran
                      </span>
                      <span className="text-xs font-semibold text-[#5B616A] tabular-nums">
                        {formatRupiah(alert.current_retail_price_idr)}
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-[#4B515A]">
                    {alert.saran_belanja}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#F0EDE6] pt-3">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                    <TrendingUp className="h-3.5 w-3.5" />
                    Pantau sebelum stok
                  </span>
                  <Link
                    href={`/belanja?q=${encodeURIComponent(alert.commodity_name)}`}
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Cek saran &rarr;
                  </Link>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-white p-5 text-sm text-[#474C54]">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <span>Tidak ada peringatan lonjakan ekstrem pada sampel prediksi terbaru.</span>
          </div>
        )}
      </section>

      {/* Summary Table of Risk Tiers */}
      <section className="rounded-2xl border border-[#E6E3DA] bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <p className="font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
              Tabel Ringkasan MongoDB
            </p>
            <h2 className="mt-1 font-editorial text-xl font-semibold text-[#14171A]">
              Statistik Lengkap Harga Berdasarkan Tier Risiko Inflasi
            </h2>
          </div>
          <span className="rounded-full bg-[#F4F3EE] px-3 py-1 font-mono text-[11px] text-[#5B616A]">
            Koleksi: risk_tier_summary
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E3DA] font-mono text-[11px] tracking-wider text-[#6B7078] uppercase">
                <th className="py-3 pr-4 font-semibold">Tingkat Risiko</th>
                <th className="px-4 py-3 text-right font-semibold">Jumlah Data</th>
                <th className="px-4 py-3 text-right font-semibold">Harga Minimum</th>
                <th className="px-4 py-3 text-right font-semibold">Harga Rata-rata</th>
                <th className="py-3 pl-4 text-right font-semibold">Harga Maksimum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE6] tabular-nums">
              {data.risk_tier_summary.map((row) => (
                <tr key={row.inflation_spike_risk_tier} className="hover:bg-[#FAF9F5]">
                  <td className="py-3.5 pr-4">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2.5">
                      <TierBadge tier={row.inflation_spike_risk_tier} compact />
                      <span className="text-xs text-[#6B7078]">
                        {row.inflation_spike_risk_tier}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-semibold text-[#14171A]">
                    {formatNumber(row.total_records)}
                  </td>
                  <td className="px-4 py-3.5 text-right text-[#4B515A]">
                    {formatRupiah(row.min_price_idr)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-bold text-emerald-700">
                    {formatRupiah(row.avg_price_idr)}
                  </td>
                  <td className="py-3.5 pl-4 text-right font-medium text-[#14171A]">
                    {formatRupiah(row.max_price_idr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
