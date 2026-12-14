"use client";

import { AlertTriangle, Database, RefreshCw, Sparkles } from "lucide-react";
import { getTierMeta } from "@/lib/format";

export function TierBadge({
  tier,
  compact = false,
  friendly = false,
  showTierCode = false,
}: {
  tier: string;
  compact?: boolean;
  friendly?: boolean;
  showTierCode?: boolean;
}) {
  const meta = getTierMeta(tier);
  const label = friendly
    ? showTierCode
      ? `${meta.friendlyLabel} (${meta.shortLabel})`
      : meta.friendlyLabel
    : compact
    ? `${meta.shortLabel} · ${meta.indonesianLabel}`
    : `${meta.shortLabel} — ${meta.indonesianLabel}`;

  return (
    <span
      title={`${meta.fullName} — ${meta.friendlyHint}`}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      <span>{label}</span>
    </span>
  );
}

export function MintInsightCallout({
  title,
  body,
  badge,
}: {
  title: string;
  body: string;
  badge?: string;
}) {
  return (
    <div className="flex items-start gap-3.5 rounded-2xl border border-emerald-200/90 bg-emerald-50/85 px-4 py-3.5 sm:px-5 sm:py-4">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
        <Sparkles className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-mono text-[11px] font-semibold tracking-wider text-emerald-900 uppercase">
            {title}
          </p>
          {badge && (
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
              {badge}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm leading-relaxed text-emerald-950/85">{body}</p>
      </div>
    </div>
  );
}

export function MongoErrorState({
  message,
  detail,
  hint,
  onRetry,
}: {
  message: string;
  detail?: string;
  hint?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="flex items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-600 ring-1 ring-red-200">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[11px] font-semibold tracking-wider text-red-700 uppercase">
            Koneksi Database Terputus
          </p>
          <h2 className="mt-1 font-editorial text-2xl font-semibold text-[#14171A]">
            {message}
          </h2>
          {hint && <p className="mt-2 text-sm leading-relaxed text-[#4B515A]">{hint}</p>}

          <div className="mt-4 rounded-xl border border-[#E6E3DA] bg-[#F7F6F2] p-3.5">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-[#4B515A]">
              <Database className="h-3.5 w-3.5 text-emerald-700" />
              <span>DIAGNOSTIK CEPAT</span>
            </div>
            <p className="mt-1.5 font-mono text-xs text-[#14171A]">
              docker compose up -d mongodb
            </p>
            {detail && (
              <p className="mt-1.5 break-all font-mono text-[11px] text-[#727780]">{detail}</p>
            )}
          </div>

          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#18181B] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#2A2D34]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Coba Muat Ulang Data</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function KpiGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-2xl border border-[#E6E3DA] bg-white p-5"
        >
          <div className="h-3 w-28 rounded bg-[#ECEAE3]" />
          <div className="mt-3.5 h-8 w-36 rounded bg-[#E6E3DA]" />
          <div className="mt-3 h-3 w-44 rounded bg-[#F1EFE9]" />
        </div>
      ))}
    </div>
  );
}

export function PanelSkeleton({ height = "h-72" }: { height?: string }) {
  return (
    <div
      className={`animate-pulse rounded-2xl border border-[#E6E3DA] bg-white p-6 ${height}`}
    >
      <div className="h-4 w-48 rounded bg-[#ECEAE3]" />
      <div className="mt-2 h-3 w-72 rounded bg-[#F1EFE9]" />
      <div className="mt-6 h-[calc(100%-5rem)] w-full rounded-xl bg-[#F7F6F2]" />
    </div>
  );
}
