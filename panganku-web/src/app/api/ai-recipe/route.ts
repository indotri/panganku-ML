import { NextRequest, NextResponse } from "next/server";
import { formatMongoError, getDatabase } from "@/lib/mongodb";
import { ensureSeededIngredients } from "@/app/api/ingredients/route";
import { formatRupiah, inferUnitLabel } from "@/lib/format";
import type {
  AiRecipeResponse,
  CustomIngredientDoc,
  RecipeIngredientLine,
  SamplePredictionDoc,
} from "@/lib/types";

interface ProvinceCommodityPredictionDoc {
  province: string;
  commodity_name: string;
  record_count: number;
  avg_actual_price_idr: number;
  avg_predicted_price_idr: number;
  dominant_risk_tier: string;
}

interface MlCommodityRef {
  commodity_name: string;
  actual_price_idr: number;
  predicted_price_idr: number;
  risk_tier: string;
  unit: string;
}

interface MarketScenarioDoc {
  commodity_name: string;
  weather_shock_severity: string;
  consumer_purchasing_intensity: string;
  government_market_intervention: string;
  scenario_price_multiplier: number;
  predicted_risk_tier: string;
}

interface MarketTypeMultiplierDoc {
  market_type: string;
  price_multiplier: number;
}

const FALLBACK_MARKET_MULTIPLIERS: Record<string, number> = {
  "Pasar Tradisional Rakyat": 1.0,
  "Pasar Induk Grosir Regional": 0.94,
  "Kios Toko Kelontong Permukiman": 1.03,
  "Ritel Modern & Supermarket": 1.08,
};

function parsePortionsAndDays(prompt: string): {
  portionsPerDay: number;
  days: number;
  totalPortions: number;
} {
  const lower = prompt.toLowerCase();
  const portionMatch = lower.match(/(\d+)\s*(porsi|orang|piring|bungkus|butir)/);
  const dayMatch = lower.match(/(\d+)\s*hari/);
  const weekMatch = lower.includes("seminggu") || lower.includes("1 minggu");

  const portionsPerDay = portionMatch ? Math.max(1, Math.min(30, Number(portionMatch[1]))) : 2;
  const days = dayMatch ? Math.max(1, Math.min(14, Number(dayMatch[1]))) : weekMatch ? 7 : 1;

  return {
    portionsPerDay,
    days,
    totalPortions: portionsPerDay * days,
  };
}

function roundQty(val: number, unit: string): number {
  if (unit === "kg" || unit === "liter") {
    return Math.max(0.05, Math.round(val * 20) / 20); // step 0.05 kg/L
  }
  return Math.max(1, Math.ceil(val));
}

function findBestMlMatch(
  name: string,
  mlMap: Map<string, MlCommodityRef>
): MlCommodityRef | null {
  const lower = name.toLowerCase();
  for (const [key, ref] of mlMap.entries()) {
    if (key === lower || key.includes(lower) || lower.includes(key)) {
      return ref;
    }
  }
  const aliases: [string, string][] = [
    ["ayam", "daging ayam ras"],
    ["fillet ayam", "daging ayam ras"],
    ["dada ayam", "daging ayam ras"],
    ["daging sapi", "daging sapi paha belakang"],
    ["sapi", "daging sapi paha belakang"],
    ["telur", "telur ayam ras"],
    ["beras premium", "beras premium"],
    ["beras", "beras medium"],
    ["nasi", "beras medium"],
    ["minyak goreng premium", "minyak goreng kemasan premium"],
    ["minyak", "minyak goreng minyakita"],
    ["gula", "gula pasir konsumsi"],
    ["bawang merah", "bawang merah"],
    ["bawang putih", "bawang putih honan"],
    ["cabai rawit", "cabai rawit merah"],
    ["cabe rawit", "cabai rawit merah"],
    ["cabai merah", "cabai merah keriting"],
    ["cabe merah", "cabai merah keriting"],
    ["cabai", "cabai merah keriting"],
    ["cabe", "cabai merah keriting"],
  ];

  for (const [kw, target] of aliases) {
    if (lower.includes(kw)) {
      const hit = mlMap.get(target);
      if (hit) return hit;
    }
  }
  return null;
}

function findBestCustomMatch(
  name: string,
  customList: CustomIngredientDoc[]
): CustomIngredientDoc | null {
  const lower = name.toLowerCase();
  for (const item of customList) {
    const itemLow = item.name.toLowerCase();
    if (itemLow === lower || itemLow.includes(lower) || lower.includes(itemLow)) {
      return item;
    }
  }
  // Token overlap matching (e.g., "panko" -> "Tepung Roti / Panko")
  const tokens = lower.split(/[\s/,&-]+/).filter((t) => t.length >= 3);
  for (const item of customList) {
    const itemLow = item.name.toLowerCase();
    if (tokens.some((t) => itemLow.includes(t))) {
      return item;
    }
  }
  return null;
}

interface RecipeBlueprint {
  title: string;
  subtitle: string;
  basePortions: number;
  items: {
    name: string;
    preferSource: "ml_model" | "custom_api";
    baseQty: number;
    unit: string;
    fallbackPriceIdr?: number;
    notes?: string;
  }[];
  steps: (days: number, totalPortions: number) => string[];
}

function selectLocalBlueprint(
  prompt: string,
  customList: CustomIngredientDoc[]
): RecipeBlueprint {
  const lower = prompt.toLowerCase();

  if (lower.includes("katsu")) {
    return {
      title: "Ayam Katsu Krispi & Salad Kol Rumahan",
      subtitle:
        "Fillet dada ayam renyah berbalur tepung roti panko dengan saus teriyaki/katsu dan salad kol segar hemat ala restoran.",
      basePortions: 4,
      items: [
        { name: "Daging Ayam Ras", preferSource: "ml_model", baseQty: 0.5, unit: "kg", notes: "Pilih bagian dada, iris tipis melebar menjadi 4 fillet" },
        { name: "Telur Ayam Ras", preferSource: "ml_model", baseQty: 0.15, unit: "kg", notes: "Sekitar 2–3 butir untuk kocokan celupan basah" },
        { name: "Minyak Goreng Minyakita", preferSource: "ml_model", baseQty: 0.3, unit: "liter", notes: "Untuk menggoreng katsu hingga kuning keemasan" },
        { name: "Bawang Putih Honan", preferSource: "ml_model", baseQty: 0.05, unit: "kg", notes: "Haluskan 3–4 siung untuk marinasi ayam" },
        { name: "Beras Medium", preferSource: "ml_model", baseQty: 0.4, unit: "kg", notes: "Nasi hangat pendamping untuk seluruh porsi" },
        { name: "Tepung Roti / Panko", preferSource: "custom_api", baseQty: 0.2, unit: "kg", fallbackPriceIdr: 28000, notes: "Baluran luar agar katsu renyah maksimal" },
        { name: "Tepung Terigu", preferSource: "custom_api", baseQty: 0.15, unit: "kg", fallbackPriceIdr: 14000, notes: "Baluran kering pertama sebelum celup telur" },
        { name: "Saus Katsu / Teriyaki", preferSource: "custom_api", baseQty: 1, unit: "sachet", fallbackPriceIdr: 4500, notes: "Saus siram katsu gurih manis" },
        { name: "Kol / Kubis Segar", preferSource: "custom_api", baseQty: 0.25, unit: "kg", fallbackPriceIdr: 12000, notes: "Iris halus rendam air es untuk salad kol" },
        { name: "Wortel Segar", preferSource: "custom_api", baseQty: 0.15, unit: "kg", fallbackPriceIdr: 16000, notes: "Serut tipis campur ke salad kol" },
        { name: "Mayones Sachet", preferSource: "custom_api", baseQty: 1, unit: "sachet", fallbackPriceIdr: 6000, notes: "Dressing salad kol & cocolan katsu" },
        { name: "Lada / Merica Bubuk", preferSource: "custom_api", baseQty: 1, unit: "sachet", fallbackPriceIdr: 2000, notes: "Bumbu marinasi bersama garam" },
        { name: "Garam Dapur", preferSource: "custom_api", baseQty: 1, unit: "bungkus", fallbackPriceIdr: 3000, notes: "Secukupnya untuk marinasi & adonan" },
      ],
      steps: (days, total) => [
        `Siapkan daging ayam fillet untuk total ${total} porsi, pukul perlahan agar ketebalan merata, lalu marinasi dengan bawang putih halus, garam, dan lada bubuk selama 15–20 menit.`,
        "Siapkan 3 wadah baluran: tepung terigu kering, kocokan telur ayam, dan tepung roti/panko.",
        "Balurkan setiap potong ayam ke tepung terigu → celupkan ke telur → tekan-tekan ke tepung roti panko hingga seluruh permukaan tertutup rata.",
        days > 1
          ? `Tips Meal-Prep ${days} Hari: Goreng porsi hari pertama sekarang di api sedang sampai keemasan. Simpan sisa katsu mentah berbalur panko dalam wadah kedap udara berlapis plastik di kulkas/freezer agar besok tinggal goreng dan tetap renyah!`
          : "Panaskan minyak goreng dengan api sedang, goreng ayam katsu sekitar 4–5 menit per sisi hingga matang dan kuning kecokelatan.",
        "Sajikan ayam katsu potong melintang bersama nasi hangat, irisan kol & wortel dengan mayones, serta siraman saus katsu/teriyaki.",
      ],
    };
  }

  if (lower.includes("rendang")) {
    return {
      title: "Rendang Daging Sapi Empuk Rumahan",
      subtitle: "Olahan daging sapi berbumbu rempah lengkap dan santan kental yang makin nikmat disimpan hingga beberapa hari.",
      basePortions: 5,
      items: [
        { name: "Daging Sapi Paha Belakang", preferSource: "ml_model", baseQty: 0.5, unit: "kg" },
        { name: "Bawang Merah", preferSource: "ml_model", baseQty: 0.1, unit: "kg" },
        { name: "Bawang Putih Honan", preferSource: "ml_model", baseQty: 0.05, unit: "kg" },
        { name: "Cabai Merah Keriting", preferSource: "ml_model", baseQty: 0.1, unit: "kg" },
        { name: "Minyak Goreng Minyakita", preferSource: "ml_model", baseQty: 0.1, unit: "liter" },
        { name: "Santan Instan 65ml", preferSource: "custom_api", baseQty: 2, unit: "sachet", fallbackPriceIdr: 4500 },
        { name: "Jahe & Lengkuas", preferSource: "custom_api", baseQty: 1, unit: "bungkus", fallbackPriceIdr: 5000 },
        { name: "Daun Salam, Serai & Daun Jeruk", preferSource: "custom_api", baseQty: 1, unit: "ikat", fallbackPriceIdr: 3000 },
        { name: "Garam Dapur", preferSource: "custom_api", baseQty: 1, unit: "bungkus", fallbackPriceIdr: 3000 },
      ],
      steps: (days) => [
        "Potong daging sapi melawan serat agar cepat empuk saat dimasak.",
        "Haluskan bawang merah, bawang putih, cabai merah keriting, dan jahe; memarkan lengkuas serta serai.",
        "Tumis bumbu halus bersama daun salam, serai, dan daun jeruk hingga harum dan matang.",
        "Masukkan daging sapi, aduk berubah warna, lalu tuang santan dan air secukupnya. Masak api kecil sambil sesekali diaduk hingga kuah menyusut dan berminyak.",
        days > 1
          ? `Untuk stok ${days} hari, simpan rendang dalam wadah tertutup di kulkas; panaskan porsi harian saja agar tekstur dan aroma tetap segar.`
          : "Koreksi rasa dengan garam, sajikan hangat bersama nasi putih.",
      ],
    };
  }

  if (lower.includes("opor") || lower.includes("soto")) {
    const isSoto = lower.includes("soto");
    return {
      title: isSoto ? "Soto Ayam Kuah Kuning Segar" : "Opor Ayam Kuah Santan Gurih",
      subtitle: isSoto
        ? "Kuah kaldu ayam kunyit harum dengan kol, telur rebus, dan sambal rawit rumahan."
        : "Ayam empuk berkuah santan bumbu kuning aromatik cocok untuk menu keluarga hemat.",
      basePortions: 4,
      items: [
        { name: "Daging Ayam Ras", preferSource: "ml_model", baseQty: 0.5, unit: "kg" },
        { name: "Telur Ayam Ras", preferSource: "ml_model", baseQty: 0.25, unit: "kg" },
        { name: "Bawang Merah", preferSource: "ml_model", baseQty: 0.08, unit: "kg" },
        { name: "Bawang Putih Honan", preferSource: "ml_model", baseQty: 0.05, unit: "kg" },
        { name: "Minyak Goreng Minyakita", preferSource: "ml_model", baseQty: 0.1, unit: "liter" },
        { name: "Kunyit & Kemiri", preferSource: "custom_api", baseQty: 1, unit: "bungkus", fallbackPriceIdr: 4500 },
        { name: "Daun Salam, Serai & Daun Jeruk", preferSource: "custom_api", baseQty: 1, unit: "ikat", fallbackPriceIdr: 3000 },
        ...(isSoto
          ? [
              { name: "Kol / Kubis Segar", preferSource: "custom_api" as const, baseQty: 0.2, unit: "kg", fallbackPriceIdr: 12000 },
              { name: "Tomat Merah", preferSource: "custom_api" as const, baseQty: 0.15, unit: "kg", fallbackPriceIdr: 15000 },
            ]
          : [{ name: "Santan Instan 65ml", preferSource: "custom_api" as const, baseQty: 2, unit: "sachet", fallbackPriceIdr: 4500 }]),
        { name: "Garam Dapur", preferSource: "custom_api", baseQty: 1, unit: "bungkus", fallbackPriceIdr: 3000 },
      ],
      steps: (days) => [
        "Haluskan bawang merah, bawang putih, kunyit, dan kemiri, lalu tumis bersama serai, daun salam, dan daun jeruk hingga matang.",
        "Masukkan potongan ayam, aduk hingga berubah warna, lalu tambahkan air secukupnya.",
        isSoto
          ? "Masak ayam hingga empuk, angkat dan suwir dagingnya; saring kaldu dan bumbui garam & kaldu bubuk."
          : "Tuang santan instan sambil terus diaduk perlahan di api kecil agar santan tidak pecah.",
        days > 1
          ? `Untuk konsumsi ${days} hari, pisahkan kuah dan isian (ayam/telur/sayur) di kulkas, lalu hangatkan sesuai porsi makan.`
          : "Sajikan hangat dengan telur rebus, nasi putih, dan taburan bawang goreng.",
      ],
    };
  }

  if (lower.includes("nasi goreng") || lower.includes("nasgor")) {
    return {
      title: "Nasi Goreng Rumahan Spesial",
      subtitle: "Menu cepat dan ekonomis dengan telur, ayam suwir, kecap manis, serta sayuran segar.",
      basePortions: 3,
      items: [
        { name: "Beras Medium", preferSource: "ml_model", baseQty: 0.35, unit: "kg" },
        { name: "Telur Ayam Ras", preferSource: "ml_model", baseQty: 0.2, unit: "kg" },
        { name: "Bawang Merah", preferSource: "ml_model", baseQty: 0.05, unit: "kg" },
        { name: "Bawang Putih Honan", preferSource: "ml_model", baseQty: 0.04, unit: "kg" },
        { name: "Cabai Rawit Merah", preferSource: "ml_model", baseQty: 0.03, unit: "kg" },
        { name: "Minyak Goreng Minyakita", preferSource: "ml_model", baseQty: 0.1, unit: "liter" },
        { name: "Kecap Manis", preferSource: "custom_api", baseQty: 1, unit: "botol", fallbackPriceIdr: 16000 },
        { name: "Kol / Kubis Segar", preferSource: "custom_api", baseQty: 0.15, unit: "kg", fallbackPriceIdr: 12000 },
        { name: "Kaldu Bubuk", preferSource: "custom_api", baseQty: 1, unit: "sachet", fallbackPriceIdr: 1500 },
      ],
      steps: () => [
        "Masak beras menjadi nasi pulen agak pera (dinginkan sebentar agar tidak menggumpal saat digoreng).",
        "Tumis bawang merah, bawang putih, dan cabai iris hingga harum, sisihkan di pinggir wajan lalu buat telur orak-arik.",
        "Masukkan nasi dan irisan kol, aduk rata dengan api besar.",
        "Tambahkan kecap manis, garam, dan kaldu bubuk; masak 3–4 menit hingga aroma smoky keluar dan sajikan.",
      ],
    };
  }

  if (lower.includes("sop") || lower.includes("sup")) {
    return {
      title: "Sayur Sop Ayam, Wortel, Kentang & Tempe",
      subtitle: "Masakan kuah hangat rendah minyak goreng yang cocok dan menyehatkan untuk menu keluarga.",
      basePortions: 4,
      items: [
        { name: "Daging Ayam Ras", preferSource: "ml_model", baseQty: 0.35, unit: "kg" },
        { name: "Bawang Putih Honan", preferSource: "ml_model", baseQty: 0.05, unit: "kg" },
        { name: "Bawang Merah", preferSource: "ml_model", baseQty: 0.05, unit: "kg" },
        { name: "Beras Medium", preferSource: "ml_model", baseQty: 0.4, unit: "kg" },
        { name: "Wortel Segar", preferSource: "custom_api", baseQty: 0.25, unit: "kg", fallbackPriceIdr: 16000 },
        { name: "Kentang", preferSource: "custom_api", baseQty: 0.25, unit: "kg", fallbackPriceIdr: 19000 },
        { name: "Kol / Kubis Segar", preferSource: "custom_api", baseQty: 0.2, unit: "kg", fallbackPriceIdr: 12000 },
        { name: "Tomat Merah", preferSource: "custom_api", baseQty: 0.15, unit: "kg", fallbackPriceIdr: 15000 },
        { name: "Tempe Papan", preferSource: "custom_api", baseQty: 1, unit: "papan", fallbackPriceIdr: 7000 },
        { name: "Lada / Merica Bubuk", preferSource: "custom_api", baseQty: 1, unit: "sachet", fallbackPriceIdr: 2000 },
      ],
      steps: (days) => [
        "Rebus potongan ayam hingga mendidih dan keluar kaldunya, buang buih di permukaan.",
        "Tumis tipis bawang putih geprek dan bawang merah, masukkan ke dalam panci kaldu.",
        "Masukkan potongan kentang dan wortel lebih dulu 7 menit, lalu tambahkan kol, tomat, garam, dan merica.",
        days > 1
          ? `Untuk ${days} hari, simpan sop yang sudah dingin dalam porsi terpisah di kulkas; goreng tempe dadakan tiap waktu makan.`
          : "Sajikan sayur sop hangat bersama tempe goreng dan nasi putih.",
      ],
    };
  }

  // Dynamic fallback blueprint for ANY dish prompt
  const cleanTitle = prompt.trim().replace(/^saya\s+(hari ini\s+)?(mau|ingin)\s+(bikin|masak|buat)\s+/i, "");
  const formattedTitle = cleanTitle
    ? cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1)
    : "Menu Masakan Rumahan Hemat";

  const dynamicItems: RecipeBlueprint["items"] = [];
  if (lower.includes("sapi") || lower.includes("daging")) {
    dynamicItems.push({ name: "Daging Sapi Paha Belakang", preferSource: "ml_model", baseQty: 0.4, unit: "kg" });
  } else if (lower.includes("ayam")) {
    dynamicItems.push({ name: "Daging Ayam Ras", preferSource: "ml_model", baseQty: 0.5, unit: "kg" });
  } else {
    dynamicItems.push({ name: "Telur Ayam Ras", preferSource: "ml_model", baseQty: 0.25, unit: "kg" });
  }

  dynamicItems.push(
    { name: "Beras Medium", preferSource: "ml_model", baseQty: 0.4, unit: "kg" },
    { name: "Bawang Merah", preferSource: "ml_model", baseQty: 0.08, unit: "kg" },
    { name: "Bawang Putih Honan", preferSource: "ml_model", baseQty: 0.05, unit: "kg" },
    { name: "Minyak Goreng Minyakita", preferSource: "ml_model", baseQty: 0.15, unit: "liter" }
  );

  if (lower.includes("pedas") || lower.includes("sambal") || lower.includes("balado") || lower.includes("geprek")) {
    dynamicItems.push({ name: "Cabai Rawit Merah", preferSource: "ml_model", baseQty: 0.08, unit: "kg" });
  }

  // Pull any matching custom ingredients from the user's MongoDB API catalog!
  const matchedCustom = customList.filter((item) => {
    const words = item.name.toLowerCase().split(/[\s/,&-]+/).filter((w) => w.length >= 4);
    return words.some((w) => lower.includes(w));
  });

  if (matchedCustom.length > 0) {
    for (const c of matchedCustom.slice(0, 4)) {
      dynamicItems.push({
        name: c.name,
        preferSource: "custom_api",
        baseQty: c.unit === "kg" || c.unit === "liter" ? 0.2 : 1,
        unit: c.unit,
        fallbackPriceIdr: c.price_idr,
      });
    }
  } else {
    dynamicItems.push(
      { name: "Tahu Putih", preferSource: "custom_api", baseQty: 1, unit: "bungkus", fallbackPriceIdr: 6000 },
      { name: "Kecap Manis", preferSource: "custom_api", baseQty: 1, unit: "botol", fallbackPriceIdr: 16000 },
      { name: "Garam Dapur", preferSource: "custom_api", baseQty: 1, unit: "bungkus", fallbackPriceIdr: 3000 },
      { name: "Kaldu Bubuk", preferSource: "custom_api", baseQty: 1, unit: "sachet", fallbackPriceIdr: 1500 }
    );
  }

  return {
    title: formattedTitle,
    subtitle: "Rancangan resep proporsional memadukan komoditas pokok model ML terlatih dengan bahan pelengkap dari API database Anda.",
    basePortions: 4,
    items: dynamicItems,
    steps: (days, total) => [
      `Cuci bersih seluruh bahan dan siapkan porsi masakan untuk total ${total} porsi.`,
      "Haluskan atau iris bumbu dasar (bawang merah, bawang putih, dan cabai bila suka pedas), lalu tumis dengan sedikit minyak hingga harum.",
      "Masukkan bahan protein utama dan bahan pelengkap, aduk rata hingga matang sempurna dan bumbu meresap.",
      "Tambahkan garam, kaldu bubuk, atau kecap manis secukupnya lalu koreksi rasa.",
      days > 1
        ? `Bagi hasil masakan ke dalam ${days} wadah terpisah untuk stok ${days} hari di kulkas agar higienis dan mudah dihangatkan.`
        : "Sajikan hangat bersama nasi putih untuk keluarga.",
    ],
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const prompt = String(body.prompt || "").trim();
    const province = String(body.province || "Jawa Timur").trim();
    const marketType = String(body.market_type || "Pasar Tradisional Rakyat").trim();
    const weather = String(body.weather || "Kondisi Normal Stabil").trim();
    const demand = String(body.demand || "Permintaan Normal Stabil").trim();
    const intervention = String(body.intervention || "Tidak Ada Intervensi Pasar").trim();

    if (!prompt || prompt.length < 3) {
      return NextResponse.json(
        { message: "Tuliskan masakan yang ingin Anda buat (misal: Saya mau bikin ayam katsu 2 porsi untuk 2 hari)." },
        { status: 400 }
      );
    }

    const db = await getDatabase();

    // 1. Load live ML commodity predictions + HDFS scenario matrix + custom complementary ingredients
    const [{ col: customCol }, provDocs, sampleDocs, scenarioDocs, mktDocs] = await Promise.all([
      ensureSeededIngredients(),
      db
        .collection<ProvinceCommodityPredictionDoc>("province_commodity_predictions")
        .find({}, { projection: { _id: 0 } })
        .toArray(),
      db
        .collection<SamplePredictionDoc>("sample_predictions")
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

    const mktFound = mktDocs.find((m) => m.market_type === marketType);
    const marketMult = mktFound
      ? Number(mktFound.price_multiplier) || 1.0
      : FALLBACK_MARKET_MULTIPLIERS[marketType] ?? 1.0;

    const scenarioByComm = new Map<string, MarketScenarioDoc>();
    for (const sc of scenarioDocs) {
      scenarioByComm.set(sc.commodity_name.toLowerCase(), sc);
    }

    const customRaw = await customCol.find({}).sort({ name: 1 }).toArray();
    const customList: CustomIngredientDoc[] = customRaw.map((d) => ({
      id: d._id ? d._id.toString() : d.name_lower,
      name: d.name,
      category: d.category,
      unit: d.unit,
      price_idr: Number(d.price_idr) || 0,
      province: d.province || "Nasional",
      notes: d.notes || "",
      source_type: d.source_type || "user_added",
    }));

    // Build ML Commodity Lookup Map for selected province + scenario multiplier & tier
    const mlMap = new Map<string, MlCommodityRef>();
    const selectedProvDocs = provDocs.filter(
      (d) => d.province.toLowerCase() === province.toLowerCase()
    );

    for (const d of selectedProvDocs) {
      const k = d.commodity_name.toLowerCase();
      const scen = scenarioByComm.get(k);
      const scenMult = scen ? Number(scen.scenario_price_multiplier) || 1.0 : 1.0;
      mlMap.set(k, {
        commodity_name: d.commodity_name,
        actual_price_idr: Math.round((Number(d.avg_actual_price_idr) || 0) * marketMult),
        predicted_price_idr: Math.round(
          (Number(d.avg_predicted_price_idr) || 0) * marketMult * scenMult
        ),
        risk_tier: scen?.predicted_risk_tier || d.dominant_risk_tier || "Tier 1 - Stable Baseline",
        unit: inferUnitLabel(d.commodity_name),
      });
    }

    // Fill any missing ML commodities from national averages
    const allMlSource = provDocs.length > 0 ? provDocs : [];
    const nationalGrouped = new Map<string, { actSum: number; predSum: number; count: number; tier: string }>();
    for (const d of allMlSource) {
      const k = d.commodity_name.toLowerCase();
      if (mlMap.has(k)) continue;
      const cur = nationalGrouped.get(k) || { actSum: 0, predSum: 0, count: 0, tier: d.dominant_risk_tier };
      cur.actSum += Number(d.avg_actual_price_idr) || 0;
      cur.predSum += Number(d.avg_predicted_price_idr) || 0;
      cur.count += 1;
      nationalGrouped.set(k, cur);
    }
    for (const [k, agg] of nationalGrouped.entries()) {
      const orig = allMlSource.find((x) => x.commodity_name.toLowerCase() === k);
      const scen = scenarioByComm.get(k);
      const scenMult = scen ? Number(scen.scenario_price_multiplier) || 1.0 : 1.0;
      mlMap.set(k, {
        commodity_name: orig?.commodity_name || k,
        actual_price_idr: Math.round((agg.actSum / agg.count) * marketMult),
        predicted_price_idr: Math.round((agg.predSum / agg.count) * marketMult * scenMult),
        risk_tier: scen?.predicted_risk_tier || agg.tier || "Tier 1 - Stable Baseline",
        unit: inferUnitLabel(orig?.commodity_name || k),
      });
    }
    if (mlMap.size === 0 && sampleDocs.length > 0) {
      for (const s of sampleDocs) {
        const k = s.commodity_name.toLowerCase();
        if (mlMap.has(k)) continue;
        mlMap.set(k, {
          commodity_name: s.commodity_name,
          actual_price_idr: Math.round((Number(s.current_retail_price_idr) || 0) * marketMult),
          predicted_price_idr: Math.round((Number(s.predicted_price_idr) || 0) * marketMult),
          risk_tier: s.predicted_risk_tier || "Tier 1 - Stable Baseline",
          unit: inferUnitLabel(s.commodity_name),
        });
      }
    }

    const mlCatalog = Array.from(mlMap.values()).sort((a, b) =>
      a.commodity_name.localeCompare(b.commodity_name, "id")
    );

    const { portionsPerDay, days, totalPortions } = parsePortionsAndDays(prompt);
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();

    let mode: "gemini" | "smart_local" = "smart_local";
    let recipeTitle = "";
    let recipeSubtitle = "";
    let rationale = "";
    let steps: string[] = [];
    let rawIngredientSpecs: {
      name: string;
      preferSource: "ml_model" | "custom_api";
      quantity: number;
      unit: string;
      fallbackPriceIdr?: number;
      notes?: string;
    }[] = [];
    let geminiNotice: string | undefined;

    if (apiKey) {
      const mlListText = mlCatalog
        .map((c) => `- ${c.commodity_name} (satuan: ${c.unit}, prediksi ML: ${formatRupiah(c.predicted_price_idr)}, risiko: ${c.risk_tier})`)
        .join("\n");
      const apiListText = customList
        .map((c) => `- ${c.name} (satuan: ${c.unit}, harga API: ${formatRupiah(c.price_idr)})`)
        .join("\n");

      const aiPrompt = `Kamu adalah Asisten Resep & Perencana Modal Belanja PanganKu berbahasa Indonesia.
Permintaan pengguna: "${prompt}"
Provinsi referensi: ${province} | Tipe pasar: ${marketType}
Skenario pasar: Cuaca = ${weather}, Permintaan = ${demand}, Intervensi Pemerintah = ${intervention}
Estimasi kebutuhan: ${portionsPerDay} porsi/hari × ${days} hari = ${totalPortions} total porsi.

Daftar 12 Komoditas Pokok (Sumber: Model ML Terlatih — WAJIB pakai nama persis jika bahan cocok):
${mlListText}

Daftar Bahan Pelengkap Tambahan (Sumber: API Database Bahan — pakai nama persis jika cocok, atau sebutkan nama bahan baru + estimasi harga pasar Indonesia):
${apiListText}

Balas HANYA dalam JSON valid:
{
  "recipe_title": "Judul masakan ramah keluarga",
  "recipe_subtitle": "Deskripsi singkat 1 kalimat",
  "rationale": "Ringkasan analisis modal dan tips simpan/masak untuk ${days} hari",
  "ingredients": [
    {
      "name": "nama bahan persis dari daftar ML atau daftar API atau nama bahan baru",
      "source": "ml_model atau custom_api",
      "quantity": 0.5,
      "unit": "kg / liter / sachet / bungkus / botol / ikat / papan / buah",
      "estimated_unit_price_idr": 15000,
      "notes": "catatan singkat pemakaian"
    }
  ],
  "steps": ["Langkah 1...", "Langkah 2...", "Langkah 3...", "Langkah 4..."]
}`;

      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
            apiKey
          )}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: aiPrompt }] }],
              generationConfig: {
                responseMimeType: "application/json",
                temperature: 0.4,
              },
            }),
          }
        );

        if (res.ok) {
          const gData = await res.json();
          const text = gData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed.ingredients) && parsed.ingredients.length > 0) {
              mode = "gemini";
              recipeTitle = String(parsed.recipe_title || "Resep PanganKu AI");
              recipeSubtitle = String(parsed.recipe_subtitle || "");
              rationale = String(parsed.rationale || "");
              steps = Array.isArray(parsed.steps) ? parsed.steps.map(String) : [];
              rawIngredientSpecs = parsed.ingredients.map(
                (ing: {
                  name?: string;
                  source?: string;
                  quantity?: number;
                  unit?: string;
                  estimated_unit_price_idr?: number;
                  notes?: string;
                }) => ({
                  name: String(ing.name || "Bahan"),
                  preferSource: ing.source === "ml_model" ? "ml_model" : "custom_api",
                  quantity: Math.max(0.05, Number(ing.quantity) || 1),
                  unit: String(ing.unit || "kg"),
                  fallbackPriceIdr: Number(ing.estimated_unit_price_idr) || 10000,
                  notes: ing.notes ? String(ing.notes) : "",
                })
              );
            }
          }
        } else {
          geminiNotice = `Gemini API mengembalikan status ${res.status}. Menggunakan mesin resep cerdas lokal dengan data live MongoDB.`;
        }
      } catch {
        geminiNotice =
          "Koneksi Gemini API sedang tidak terjangkau. Menggunakan mesin resep cerdas lokal dengan harga live dari MongoDB.";
      }
    } else {
      geminiNotice =
        "Mode Asisten Resep Cerdas Lokal aktif (GEMINI_API_KEY di .env.local masih kosong). Harga bahan pokok tetap ditarik langsung dari model ML terlatih + API bahan pelengkap MongoDB. Isi GEMINI_API_KEY kapan saja untuk mengaktifkan generasi resep bebas Gemini AI.";
    }

    // Fallback to Smart Local Blueprint if Gemini not used
    if (rawIngredientSpecs.length === 0) {
      const bp = selectLocalBlueprint(prompt, customList);
      const scale = totalPortions / bp.basePortions;
      recipeTitle = bp.title;
      recipeSubtitle = bp.subtitle;
      steps = bp.steps(days, totalPortions);
      rawIngredientSpecs = bp.items.map((item) => ({
        name: item.name,
        preferSource: item.preferSource,
        quantity: roundQty(item.baseQty * scale, item.unit),
        unit: item.unit,
        fallbackPriceIdr: item.fallbackPriceIdr,
        notes: item.notes,
      }));
    }

    // Hydrate every ingredient strictly against MongoDB ML predictions or Custom API catalog
    const ingredients: RecipeIngredientLine[] = rawIngredientSpecs.map((spec, idx) => {
      const mlMatch =
        spec.preferSource === "ml_model" ? findBestMlMatch(spec.name, mlMap) : null;

      if (mlMatch) {
        const qty = roundQty(spec.quantity, mlMatch.unit);
        return {
          id: `ing-ml-${idx + 1}`,
          name: mlMatch.commodity_name,
          source: "ml_model",
          source_label: "Model ML Terlatih",
          matched_commodity: mlMatch.commodity_name,
          quantity: qty,
          unit: mlMatch.unit,
          actual_unit_price_idr: mlMatch.actual_price_idr,
          predicted_unit_price_idr: mlMatch.predicted_price_idr,
          subtotal_actual_idr: Math.round(qty * mlMatch.actual_price_idr),
          subtotal_predicted_idr: Math.round(qty * mlMatch.predicted_price_idr),
          risk_tier: mlMatch.risk_tier,
          notes: spec.notes || "",
        };
      }

      const customMatch = findBestCustomMatch(spec.name, customList);
      const unit = customMatch?.unit || spec.unit || "bungkus";
      const qty = roundQty(spec.quantity, unit);
      const unitPrice = Math.round((customMatch?.price_idr || spec.fallbackPriceIdr || 10000) * marketMult);

      return {
        id: `ing-api-${idx + 1}`,
        name: customMatch ? customMatch.name : spec.name,
        source: "custom_api",
        source_label: customMatch ? "API Bahan Pelengkap" : "Estimasi Baru (Belum di DB)",
        matched_commodity: customMatch?.name,
        quantity: qty,
        unit,
        actual_unit_price_idr: unitPrice,
        predicted_unit_price_idr: unitPrice,
        subtotal_actual_idr: Math.round(qty * unitPrice),
        subtotal_predicted_idr: Math.round(qty * unitPrice),
        in_custom_db: Boolean(customMatch),
        notes: spec.notes || customMatch?.notes || "",
      };
    });

    const totalActual = ingredients.reduce((s, i) => s + i.subtotal_actual_idr, 0);
    const totalPredicted = ingredients.reduce((s, i) => s + i.subtotal_predicted_idr, 0);
    const diffPct = totalActual > 0 ? Number((((totalPredicted - totalActual) / totalActual) * 100).toFixed(2)) : 0;
    const mlCount = ingredients.filter((i) => i.source === "ml_model").length;
    const apiCount = ingredients.filter((i) => i.source === "custom_api").length;

    if (!rationale) {
      rationale = `Analisis PanganKu untuk ${province} (${marketType}) dengan skenario ${weather}, ${demand}, dan ${intervention}: Rencana "${recipeTitle}" untuk ${portionsPerDay} porsi/hari selama ${days} hari (total ${totalPortions} porsi) membutuhkan ${mlCount} bahan pokok dari Model ML PySpark terlatih dan ${apiCount} bahan pelengkap dari API database lokal. Estimasi total modal ${formatRupiah(
        totalPredicted
      )} atau sekitar ${formatRupiah(Math.round(totalPredicted / totalPortions))}/porsi.`;
    }

    const response: AiRecipeResponse = {
      mode,
      recipe_title: recipeTitle,
      recipe_subtitle: recipeSubtitle,
      portions_per_day: portionsPerDay,
      days,
      total_portions: totalPortions,
      province,
      market_type: marketType,
      rationale,
      ingredients,
      steps,
      totals: {
        total_actual_idr: totalActual,
        total_predicted_idr: totalPredicted,
        price_diff_pct: diffPct,
        cost_per_portion_idr: Math.round(totalPredicted / Math.max(1, totalPortions)),
        ml_ingredient_count: mlCount,
        api_ingredient_count: apiCount,
      },
      ml_catalog: mlCatalog,
      gemini_notice: geminiNotice,
    };

    return NextResponse.json(response);
  } catch (error) {
    const formatted = formatMongoError(error);
    return NextResponse.json(formatted, { status: 503 });
  }
}
