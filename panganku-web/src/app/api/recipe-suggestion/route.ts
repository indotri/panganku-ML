import { NextRequest, NextResponse } from "next/server";
import { formatRupiah, parseTierNumber } from "@/lib/format";
import type { CartItemInput, RecipeSuggestionResponse } from "@/lib/types";

interface RequestBody {
  items?: CartItemInput[];
  budget_idr?: number | null;
}

const SUBSTITUTION_MAP: { keyword: string; alternative: string }[] = [
  {
    keyword: "daging sapi",
    alternative: "Ganti sebagian dengan daging ayam ras, telur ayam, atau tempe-tahu sebagai sumber protein harian lebih hemat.",
  },
  {
    keyword: "cabai",
    alternative: "Kurangi stok cabai segar dan padukan dengan cabai kering atau sambal secukupnya untuk porsi harian.",
  },
  {
    keyword: "bawang merah",
    alternative: "Beli ukuran sedang secara harian dan optimalkan bumbu dasar putih agar tidak menyusut saat disimpan.",
  },
  {
    keyword: "bawang putih",
    alternative: "Gunakan bawang putih kating secukupnya atau haluskan jadi bumbu dasar stok 3 hari di kulkas.",
  },
  {
    keyword: "minyak",
    alternative: "Prioritaskan metode memasak kukus, tumis tipis, atau panggang untuk menghemat penggunaan minyak goreng.",
  },
  {
    keyword: "beras",
    alternative: "Pertimbangkan beras medium lokal atau beli di operasi pasar / Pasar Induk untuk selisih harga lebih ringan.",
  },
];

function findSubstitution(commodityName: string): string {
  const lower = commodityName.toLowerCase();
  for (const rule of SUBSTITUTION_MAP) {
    if (lower.includes(rule.keyword)) {
      return rule.alternative;
    }
  }
  return "Beli porsi harian secukupnya, bandingkan harga di pasar tradisional, atau pilih bahan musiman berisiko Tier 1–2.";
}

function buildRuleBasedFallback(
  items: CartItemInput[],
  budgetIdr: number | null,
  customNotice?: string
): RecipeSuggestionResponse {
  const total = items.reduce(
    (sum, item) => sum + (Number(item.predicted_price_idr) || 0) * (Number(item.quantity) || 1),
    0
  );

  let budgetStatus: RecipeSuggestionResponse["budget_status"] = "tanpa_budget";
  if (budgetIdr && budgetIdr > 0) {
    if (total <= budgetIdr * 0.85) budgetStatus = "hemat";
    else if (total <= budgetIdr) budgetStatus = "pas";
    else budgetStatus = "melebihi";
  }

  const highRiskItems = items.filter((item) => parseTierNumber(item.predicted_risk_tier) >= 3);
  const stableItems = items.filter((item) => parseTierNumber(item.predicted_risk_tier) <= 2);

  const names = items.map((i) => i.commodity_name);
  const joinedLower = names.join(" ").toLowerCase();

  const menuIdeas: RecipeSuggestionResponse["menu_ideas"] = [];

  if (joinedLower.includes("ayam") || joinedLower.includes("telur")) {
    menuIdeas.push({
      title: "Tumis Buncis Telur & Ayam Suwir Gurih",
      description:
        "Menu protein keluarga tinggi gizi dengan pemakaian bumbu hemat. Bisa dimasak sekaligus untuk makan siang dan malam.",
      key_ingredients: names.slice(0, 4),
      estimated_portion: "4–5 porsi keluarga",
    });
  }

  if (joinedLower.includes("daging")) {
    menuIdeas.push({
      title: "Semur Daging Campur Tahu & Kentang",
      description:
        "Memperpanjang porsi daging dengan tambahan tahu/kentang sehingga satu kali masak cukup untuk 2 hari dengan biaya per porsi lebih ringan.",
      key_ingredients: names.slice(0, 4),
      estimated_portion: "5–6 porsi keluarga",
    });
  }

  if (joinedLower.includes("beras")) {
    menuIdeas.push({
      title: "Nasi Liwet Rice Cooker & Lauk Tumis Rumahan",
      description:
        "Mengolah beras dengan bumbu aromatik sederhana agar lauk pendamping tetap hemat minyak dan waktu masak lebih singkat.",
      key_ingredients: names.slice(0, 4),
      estimated_portion: "4–6 porsi keluarga",
    });
  }

  if (menuIdeas.length < 2) {
    menuIdeas.push({
      title: "Sayur Bening Segar & Lauk Goreng Tipis",
      description:
        "Kombinasi masakan kuah segar yang minim minyak goreng serta memaksimalkan bahan berisiko harga stabil (Tier 1–2) di keranjang Anda.",
      key_ingredients: names.slice(0, 4),
      estimated_portion: "4 porsi keluarga",
    });
  }

  if (menuIdeas.length < 3) {
    menuIdeas.push({
      title: "Orak-Arik Sayur & Bumbu Dasar Meal-Prep 2 Hari",
      description:
        "Strategi masak sekali untuk dua kali makan guna menekan pemakaian gas, minyak, dan menghindari bahan layu terbuang.",
      key_ingredients: names.slice(0, 3),
      estimated_portion: "4–5 porsi keluarga",
    });
  }

  const savingTips: string[] = [];
  if (budgetStatus === "melebihi" && budgetIdr) {
    const diff = total - budgetIdr;
    savingTips.push(
      `Estimasi keranjang (${formatRupiah(total)}) melebihi anggaran (${formatRupiah(budgetIdr)}) sebesar ${formatRupiah(diff)}. Kurangi kuantitas bahan Tier 3–4 terlebih dahulu.`
    );
  } else if (budgetStatus === "hemat" && budgetIdr) {
    savingTips.push(
      `Bagus! Total belanja masih menyisakan ${formatRupiah(budgetIdr - total)} dari anggaran ${formatRupiah(budgetIdr)} yang bisa dialokasikan ke dana cadangan pangan.`
    );
  } else if (budgetStatus === "pas" && budgetIdr) {
    savingTips.push(
      `Estimasi belanja (${formatRupiah(total)}) sudah sesuai dengan anggaran ${formatRupiah(budgetIdr)}. Prioritaskan pasar tradisional untuk menjaga selisih harga.`
    );
  }

  if (highRiskItems.length > 0) {
    savingTips.push(
      `Terdapat ${highRiskItems.length} bahan berisiko lonjakan (Tier 3–4). Sebaiknya beli untuk kebutuhan 1–2 hari saja dan hindari menyetok berlebih.`
    );
  } else {
    savingTips.push(
      "Seluruh bahan di keranjang berada di Tier 1–2 (relatif stabil). Aman untuk rencana belanja mingguan."
    );
  }

  if (stableItems.length > 0) {
    savingTips.push(
      `Manfaatkan harga stabil pada ${stableItems
        .slice(0, 2)
        .map((i) => i.commodity_name)
        .join(" & ")} sebagai bahan utama menu keluarga minggu ini.`
    );
  }

  savingTips.push(
    "Belanja di Pasar Tradisional Rakyat atau Pasar Induk pagi hari umumnya memberikan harga 5%–12% lebih hemat dibanding ritel modern."
  );

  const highRiskSubstitutions = highRiskItems.slice(0, 4).map((item) => ({
    commodity: item.commodity_name,
    tier: item.predicted_risk_tier,
    alternative: findSubstitution(item.commodity_name),
  }));

  return {
    mode: "fallback",
    headline:
      highRiskItems.length > 0
        ? "Rencana Menu Hemat & Strategi Anti-Lonjakan Harga"
        : "Rencana Menu Keluarga Hemat Berbasis Bahan Stabil",
    summary: `Berdasarkan ${items.length} item di keranjang Anda dengan estimasi total ${formatRupiah(
      total
    )}, berikut panduan belanja cerdas dan ide olahan rumahan ramah anggaran.`,
    estimated_total_idr: Math.round(total),
    budget_idr: budgetIdr,
    budget_status: budgetStatus,
    menu_ideas: menuIdeas.slice(0, 3),
    saving_tips: savingTips,
    high_risk_substitutions: highRiskSubstitutions,
    gemini_notice:
      customNotice ||
      "Mode Aturan Pintar aktif karena GEMINI_API_KEY belum diisi di file .env.local. Isi GEMINI_API_KEY untuk mengaktifkan rekomendasi resep kustom berbasis Gemini AI.",
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as RequestBody;
    const items = Array.isArray(body.items) ? body.items : [];
    const budgetIdr =
      typeof body.budget_idr === "number" && !Number.isNaN(body.budget_idr) && body.budget_idr > 0
        ? body.budget_idr
        : null;

    if (items.length === 0) {
      return NextResponse.json(
        { message: "Keranjang belanja masih kosong. Tambahkan minimal 1 bahan terlebih dahulu." },
        { status: 400 }
      );
    }

    const apiKey = (process.env.GEMINI_API_KEY || "").trim();

    if (!apiKey) {
      return NextResponse.json(buildRuleBasedFallback(items, budgetIdr));
    }

    // Siap pakai untuk Gemini API saat GEMINI_API_KEY sudah diisi oleh pengguna
    const total = items.reduce(
      (sum, item) => sum + (Number(item.predicted_price_idr) || 0) * (Number(item.quantity) || 1),
      0
    );

    const itemsSummary = items
      .map(
        (i) =>
          `- ${i.commodity_name} (${i.quantity} ${i.unit_label || "kg"}, estimasi ${formatRupiah(
            i.predicted_price_idr
          )}/${i.unit_label || "kg"}, status ${i.predicted_risk_tier}, ${i.province})`
      )
      .join("\n");

    const prompt = `Kamu adalah Asisten Belanja & Gizi Keluarga "PanganKu" berbahasa Indonesia yang ramah untuk ibu rumah tangga.
Berikut isi keranjang belanja saat ini:
${itemsSummary}
Total estimasi: ${formatRupiah(total)}
Anggaran pengguna: ${budgetIdr ? formatRupiah(budgetIdr) : "Tidak ditentukan"}

Balas HANYA dalam JSON valid dengan struktur persis berikut:
{
  "headline": "judul singkat ramah ibu rumah tangga",
  "summary": "ringkasan 1-2 kalimat",
  "menu_ideas": [
    { "title": "nama masakan", "description": "alasan hemat & cara singkat", "key_ingredients": ["bahan1", "bahan2"], "estimated_portion": "4 porsi" }
  ],
  "saving_tips": ["tip 1", "tip 2", "tip 3"],
  "high_risk_substitutions": [
    { "commodity": "nama bahan berisiko", "tier": "Tier 3/4", "alternative": "saran bahan pengganti hemat" }
  ]
}`;

    try {
      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.5,
            },
          }),
        }
      );

      if (!geminiRes.ok) {
        return NextResponse.json(
          buildRuleBasedFallback(
            items,
            budgetIdr,
            `Gagal menghubungi Gemini API (status ${geminiRes.status}). Menampilkan saran hemat berbasis aturan lokal.`
          )
        );
      }

      const geminiData = await geminiRes.json();
      const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        return NextResponse.json(buildRuleBasedFallback(items, budgetIdr));
      }

      const parsed = JSON.parse(rawText);
      const fallbackBase = buildRuleBasedFallback(items, budgetIdr);

      const response: RecipeSuggestionResponse = {
        mode: "gemini",
        headline: parsed.headline || fallbackBase.headline,
        summary: parsed.summary || fallbackBase.summary,
        estimated_total_idr: fallbackBase.estimated_total_idr,
        budget_idr: budgetIdr,
        budget_status: fallbackBase.budget_status,
        menu_ideas: Array.isArray(parsed.menu_ideas) && parsed.menu_ideas.length > 0
          ? parsed.menu_ideas
          : fallbackBase.menu_ideas,
        saving_tips: Array.isArray(parsed.saving_tips) && parsed.saving_tips.length > 0
          ? parsed.saving_tips
          : fallbackBase.saving_tips,
        high_risk_substitutions: Array.isArray(parsed.high_risk_substitutions)
          ? parsed.high_risk_substitutions
          : fallbackBase.high_risk_substitutions,
      };

      return NextResponse.json(response);
    } catch {
      return NextResponse.json(
        buildRuleBasedFallback(
          items,
          budgetIdr,
          "Koneksi Gemini API sedang tidak tersedia. Menampilkan saran hemat berbasis aturan lokal."
        )
      );
    }
  } catch {
    return NextResponse.json(
      { message: "Format permintaan tidak valid." },
      { status: 400 }
    );
  }
}
