export function formatRupiah(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "Rp 0";
  }
  const rounded = Math.round(value);
  const formatted = new Intl.NumberFormat("id-ID").format(Math.abs(rounded));
  return rounded < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "0";
  }
  return new Intl.NumberFormat("id-ID").format(value);
}

export function formatPercent(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "0%";
  }
  return `${value.toFixed(digits).replace(".", ",")}%`;
}

export function parseTierNumber(tierText: string | null | undefined): 1 | 2 | 3 | 4 {
  const t = String(tierText || "").toLowerCase();
  if (t.includes("4") || t.includes("severe") || t.includes("kritis")) return 4;
  if (t.includes("3") || t.includes("high") || t.includes("strain")) return 3;
  if (t.includes("2") || t.includes("moderate") || t.includes("drift")) return 2;
  return 1;
}

export interface TierMeta {
  number: 1 | 2 | 3 | 4;
  shortLabel: string;
  indonesianLabel: string;
  friendlyLabel: string;
  friendlyHint: string;
  fullName: string;
  hex: string;
  softBg: string;
  badgeClass: string;
  dotClass: string;
  barClass: string;
}

export function getTierMeta(tierText: string | null | undefined): TierMeta {
  const num = parseTierNumber(tierText);
  switch (num) {
    case 4:
      return {
        number: 4,
        shortLabel: "Tier 4",
        indonesianLabel: "Lonjakan Kritis",
        friendlyLabel: "Lonjakan Tajam",
        friendlyHint: "Cari pengganti / beli harian",
        fullName: "Tier 4 - Severe Inflationary Spike",
        hex: "#DC2626",
        softBg: "#FEF2F2",
        badgeClass: "bg-red-50 text-red-700 border-red-200",
        dotClass: "bg-red-500",
        barClass: "bg-red-500",
      };
    case 3:
      return {
        number: 3,
        shortLabel: "Tier 3",
        indonesianLabel: "Risiko Tinggi",
        friendlyLabel: "Lagi Mahal",
        friendlyHint: "Beli seperlunya",
        fullName: "Tier 3 - High Supply Strain",
        hex: "#D97706",
        softBg: "#FFFBEB",
        badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
        dotClass: "bg-amber-500",
        barClass: "bg-amber-500",
      };
    case 2:
      return {
        number: 2,
        shortLabel: "Tier 2",
        indonesianLabel: "Risiko Ringan",
        friendlyLabel: "Naik Tipis",
        friendlyHint: "Aman dibeli wajar",
        fullName: "Tier 2 - Moderate Price Drift",
        hex: "#2563EB",
        softBg: "#EFF6FF",
        badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
        dotClass: "bg-blue-500",
        barClass: "bg-blue-500",
      };
    default:
      return {
        number: 1,
        shortLabel: "Tier 1",
        indonesianLabel: "Harga Stabil",
        friendlyLabel: "Harga Stabil",
        friendlyHint: "Cocok untuk stok",
        fullName: "Tier 1 - Stable Baseline",
        hex: "#059669",
        softBg: "#ECFDF5",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
        dotClass: "bg-emerald-500",
        barClass: "bg-emerald-500",
      };
  }
}

export function buildShoppingAdvice(tierText: string | null | undefined): string {
  const num = parseTierNumber(tierText);
  if (num === 4) {
    return "Risiko lonjakan TINGGI: tunda pembelian berlebih, cari bahan substitusi, atau beli porsi harian saja.";
  }
  if (num === 3) {
    return "Risiko MENENGAH-TINGGI: beli secukupnya dan bandingkan harga di pasar tradisional vs operasi pasar.";
  }
  if (num === 2) {
    return "Risiko RINGAN: masih aman dibeli, pantau tren harga untuk kebutuhan stok mingguan.";
  }
  return "Harga STABIL: momen yang tepat untuk belanja rutin atau stok bahan tahan lama.";
}

export function inferUnitLabel(commodityName: string): string {
  const lower = commodityName.toLowerCase();
  if (lower.includes("minyak")) return "liter";
  return "kg";
}

export function prettifyFeatureName(raw: string): string {
  if (raw.startsWith("commodity_name_ohe_")) {
    return `Komoditas: ${raw.replace("commodity_name_ohe_", "")}`;
  }
  if (raw.startsWith("market_type_ohe_")) {
    return `Tipe Pasar: ${raw.replace("market_type_ohe_", "")}`;
  }
  if (raw.startsWith("province_ohe_")) {
    return `Provinsi: ${raw.replace("province_ohe_", "")}`;
  }
  return raw
    .replace(/_idr$/i, " (Rp)")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (m) => m.toUpperCase());
}
