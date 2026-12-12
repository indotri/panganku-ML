import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { formatMongoError, getDatabase } from "@/lib/mongodb";
import { DEFAULT_COMPLEMENTARY_INGREDIENTS } from "@/lib/defaultIngredients";
import type { CustomIngredientDoc, IngredientsApiResponse } from "@/lib/types";

interface StoredIngredientDoc {
  _id?: ObjectId;
  name: string;
  name_lower: string;
  category: string;
  unit: string;
  price_idr: number;
  province: string;
  notes?: string;
  source_type: "default_seed" | "user_added";
  created_at_utc: string;
  updated_at_utc: string;
}

function serializeDoc(doc: StoredIngredientDoc): CustomIngredientDoc {
  return {
    id: doc._id ? doc._id.toString() : doc.name_lower,
    name: doc.name,
    category: doc.category,
    unit: doc.unit,
    price_idr: Number(doc.price_idr) || 0,
    province: doc.province || "Nasional",
    notes: doc.notes || "",
    source_type: doc.source_type || "user_added",
    created_at_utc: doc.created_at_utc,
    updated_at_utc: doc.updated_at_utc,
  };
}

export async function ensureSeededIngredients() {
  const db = await getDatabase();
  const col = db.collection<StoredIngredientDoc>("custom_ingredients");
  const count = await col.countDocuments();
  let seeded = false;

  if (count === 0) {
    const now = new Date().toISOString();
    const docs: StoredIngredientDoc[] = DEFAULT_COMPLEMENTARY_INGREDIENTS.map((item) => ({
      name: item.name,
      name_lower: item.name.toLowerCase(),
      category: item.category,
      unit: item.unit,
      price_idr: item.price_idr,
      province: item.province,
      notes: item.notes,
      source_type: "default_seed",
      created_at_utc: now,
      updated_at_utc: now,
    }));
    await col.insertMany(docs);
    seeded = true;
  }

  return { col, seeded };
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const category = (searchParams.get("category") || "all").trim();

    const { col, seeded } = await ensureSeededIngredients();
    const allDocs = await col.find({}).sort({ source_type: -1, name: 1 }).toArray();

    const categorySet = new Set<string>();
    for (const d of allDocs) {
      if (d.category) categorySet.add(d.category);
    }

    const filtered = allDocs.filter((doc) => {
      if (category !== "all" && doc.category !== category) return false;
      if (q) {
        const hay = `${doc.name} ${doc.category} ${doc.unit} ${doc.province} ${doc.notes || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const payload: IngredientsApiResponse = {
      items: filtered.map(serializeDoc),
      categories: Array.from(categorySet).sort((a, b) => a.localeCompare(b, "id")),
      total: allDocs.length,
      seeded,
    };

    return NextResponse.json(payload);
  } catch (error) {
    const formatted = formatMongoError(error);
    return NextResponse.json(formatted, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const name = String(body.name || "").trim();
    const category = String(body.category || "Bumbu & Saus").trim();
    const unit = String(body.unit || "kg").trim();
    const priceIdr = Number(body.price_idr);
    const province = String(body.province || "Nasional").trim();
    const notes = String(body.notes || "").trim();

    if (!name || name.length < 2) {
      return NextResponse.json(
        { message: "Nama bahan pokok/pelengkap minimal 2 karakter." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(priceIdr) || priceIdr <= 0) {
      return NextResponse.json(
        { message: "Harga satuan (Rp) harus berupa angka lebih dari 0." },
        { status: 400 }
      );
    }

    const { col } = await ensureSeededIngredients();
    const nameLower = name.toLowerCase();
    const now = new Date().toISOString();

    const existing = await col.findOne({ name_lower: nameLower });
    if (existing) {
      if (body.upsert) {
        await col.updateOne(
          { _id: existing._id },
          {
            $set: {
              name,
              category,
              unit,
              price_idr: Math.round(priceIdr),
              province,
              notes,
              source_type: "user_added",
              updated_at_utc: now,
            },
          }
        );
        const updated = await col.findOne({ _id: existing._id });
        return NextResponse.json({
          message: `Data bahan "${name}" berhasil diperbarui di database MongoDB.`,
          item: updated ? serializeDoc(updated) : null,
        });
      }
      return NextResponse.json(
        {
          message: `Bahan "${name}" sudah terdaftar di database API. Ubah harga lewat tombol edit atau gunakan nama berbeda.`,
        },
        { status: 409 }
      );
    }

    const doc: StoredIngredientDoc = {
      name,
      name_lower: nameLower,
      category,
      unit,
      price_idr: Math.round(priceIdr),
      province,
      notes,
      source_type: "user_added",
      created_at_utc: now,
      updated_at_utc: now,
    };

    const insertRes = await col.insertOne(doc);
    return NextResponse.json(
      {
        message: `Bahan "${name}" berhasil ditambahkan ke koleksi custom_ingredients MongoDB.`,
        item: serializeDoc({ ...doc, _id: insertRes.insertedId }),
      },
      { status: 201 }
    );
  } catch (error) {
    const formatted = formatMongoError(error);
    return NextResponse.json(formatted, { status: 503 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const id = String(body.id || "").trim();
    const priceIdr = Number(body.price_idr);

    if (!id || !ObjectId.isValid(id)) {
      return NextResponse.json({ message: "ID bahan tidak valid." }, { status: 400 });
    }
    if (!Number.isFinite(priceIdr) || priceIdr <= 0) {
      return NextResponse.json(
        { message: "Harga satuan (Rp) harus lebih dari 0." },
        { status: 400 }
      );
    }

    const { col } = await ensureSeededIngredients();
    const updateFields: Partial<StoredIngredientDoc> = {
      price_idr: Math.round(priceIdr),
      updated_at_utc: new Date().toISOString(),
    };
    if (body.name && String(body.name).trim()) {
      updateFields.name = String(body.name).trim();
      updateFields.name_lower = updateFields.name.toLowerCase();
    }
    if (body.unit && String(body.unit).trim()) updateFields.unit = String(body.unit).trim();
    if (body.category && String(body.category).trim()) updateFields.category = String(body.category).trim();
    if (body.province && String(body.province).trim()) updateFields.province = String(body.province).trim();
    if (typeof body.notes === "string") updateFields.notes = body.notes.trim();

    const result = await col.findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: updateFields },
      { returnDocument: "after" }
    );

    if (!result) {
      return NextResponse.json({ message: "Bahan tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({
      message: `Data "${result.name}" berhasil diperbarui.`,
      item: serializeDoc(result),
    });
  } catch (error) {
    const formatted = formatMongoError(error);
    return NextResponse.json(formatted, { status: 503 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();

    if (!id || !ObjectId.isValid(id)) {
      return NextResponse.json({ message: "ID bahan tidak valid." }, { status: 400 });
    }

    const { col } = await ensureSeededIngredients();
    const res = await col.deleteOne({ _id: new ObjectId(id) });
    if (res.deletedCount === 0) {
      return NextResponse.json({ message: "Bahan tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({ message: "Bahan berhasil dihapus dari database API." });
  } catch (error) {
    const formatted = formatMongoError(error);
    return NextResponse.json(formatted, { status: 503 });
  }
}
