from datetime import datetime, date, timezone
from decimal import Decimal
from pymongo import MongoClient

from pyspark.sql import SparkSession
from pyspark.sql import functions as F
from pyspark.sql.types import (
    DoubleType, FloatType, IntegerType, LongType, ShortType, DecimalType, StringType
)
from pyspark.ml import PipelineModel


HDFS_INPUT_PATH = "hdfs://namenode:9000/panganku/raw/indonesia_harga_sembako_inflasi_enriched.csv"
HDFS_REG_MODEL_PATH = "hdfs://namenode:9000/panganku/models/price_regressor"
HDFS_CLF_MODEL_PATH = "hdfs://namenode:9000/panganku/models/risk_classifier"

TARGET_REG = "current_retail_price_idr"
TARGET_CLF = "inflation_spike_risk_tier"

MONGO_URI = "mongodb://mongodb:27017/"
MONGO_DB = "panganku_db"


def sanitize_record(record: dict) -> dict:
    clean = {}
    for k, v in record.items():
        if isinstance(v, Decimal):
            clean[k] = float(v)
        elif isinstance(v, (datetime, date)):
            clean[k] = v.isoformat()
        else:
            clean[k] = v
    return clean


def buat_saran_belanja(tier_text: str) -> str:
    """Saran belanja berbasis aturan (tanpa AI/Gemini API)."""
    t = str(tier_text).lower()
    if "4" in t or "tinggi" in t or "high" in t or "kritis" in t:
        return "Risiko lonjakan TINGGI: pertimbangkan bahan substitusi atau kurangi porsi beli."
    elif "3" in t or "sedang" in t or "medium" in t:
        return "Risiko MENENGAH-TINGGI: beli secukupnya dan bandingkan harga antar pasar."
    elif "2" in t or "rendah" in t or "low" in t:
        return "Risiko RINGAN: masih aman dibeli, pantau harga untuk stok mingguan."
    else:
        return "Harga STABIL: waktu yang pas untuk belanja rutin atau stok rumah tangga."


def main():
    print("=" * 65)
    print("SIMULASI PREDIKSI HARGA & RISIKO BELANJA PANGANKU")
    print("=" * 65)

    spark = (
        SparkSession.builder
        .appName("PanganKu-Inference-Simulation")
        .config("spark.hadoop.fs.defaultFS", "hdfs://namenode:9000")
        .getOrCreate()
    )
    spark.sparkContext.setLogLevel("WARN")

    # 1. Muat kedua model yang sudah dilatih dari HDFS
    print("\n[1/4] Memuat model Regresi & Klasifikasi dari HDFS...")
    reg_model = PipelineModel.load(HDFS_REG_MODEL_PATH)
    clf_model = PipelineModel.load(HDFS_CLF_MODEL_PATH)
    print("  -> Kedua model berhasil dimuat tanpa perlu training ulang!")

    # 2. Ambil 10 sampel data sebagai simulasi keranjang belanja
    print("\n[2/4] Menyiapkan 10 sampel data simulasi...")
    df = spark.read.csv(HDFS_INPUT_PATH, header=True, inferSchema=True).dropna(subset=[TARGET_REG, TARGET_CLF])

    numeric_types = (DoubleType, FloatType, IntegerType, LongType, ShortType, DecimalType)
    num_cols = []
    cat_cols = []

    for field in df.schema.fields:
        cname = field.name
        if cname in {TARGET_REG, TARGET_CLF}:
            continue
        if isinstance(field.dataType, numeric_types):
            df = df.withColumn(cname, F.col(cname).cast(DoubleType()))
            num_cols.append(cname)
        elif isinstance(field.dataType, StringType):
            cat_cols.append(cname)

    if num_cols:
        df = df.fillna(0.0, subset=num_cols)
    if cat_cols:
        df = df.fillna("UNKNOWN", subset=cat_cols)

    # Simpan nilai asli untuk pembanding, lalu kosongkan kolom target agar murni prediksi
    df_sample = (
        df.withColumn("actual_price_idr", F.col(TARGET_REG).cast(DoubleType()))
        .withColumn("actual_risk_tier", F.col(TARGET_CLF).cast(StringType()))
        .withColumn(f"{TARGET_CLF}_str", F.lit("UNKNOWN"))
        .limit(10)
    )
    base_cols = df_sample.columns

    # 3. Inferensi 2 Tahap: Regresi Harga -> Klasifikasi Risiko
    print("\n[3/4] Menjalankan prediksi harga & tingkat risiko...")
    reg_out = reg_model.transform(df_sample)

    # Bersihkan kolom vektor sementara sebelum masuk ke Model Klasifikasi
    stage2_df = (
        reg_out.select(*base_cols, "predicted_price_idr")
        .withColumn(TARGET_REG, F.col("predicted_price_idr"))
    )
    clf_out = clf_model.transform(stage2_df)

    # Pilih beberapa kolom kategori utama + hasil prediksi untuk ditampilkan
    info_cols = cat_cols[:3]
    final_cols = info_cols + ["actual_price_idr", "predicted_price_idr", "actual_risk_tier", "predicted_risk_tier"]
    rows = clf_out.select(*final_cols).collect()

    recommendations = []
    print("\nHasil Simulasi Prediksi (10 Sampel):")
    print("-" * 65)
    for i, r in enumerate(rows, start=1):
        rec = sanitize_record(r.asDict())
        rec["predicted_price_idr"] = round(float(rec["predicted_price_idr"]), 2)
        rec["saran_belanja"] = buat_saran_belanja(rec["predicted_risk_tier"])
        rec["simulated_at_utc"] = datetime.now(timezone.utc).isoformat()
        recommendations.append(rec)

        label_info = " | ".join(str(rec[c]) for c in info_cols) if info_cols else f"Item #{i}"
        print(
            f"{i:2d}. {label_info}\n"
            f"    Harga Asli: Rp {rec['actual_price_idr']:,.0f} | Prediksi: Rp {rec['predicted_price_idr']:,.0f}\n"
            f"    Risiko Asli: {rec['actual_risk_tier']} | Prediksi: {rec['predicted_risk_tier']}\n"
            f"    Saran: {rec['saran_belanja']}"
        )

    # 4. Simpan hasil simulasi ke MongoDB
    print("\n[4/4] Menyimpan rekomendasi belanja ke MongoDB...")
    client = MongoClient(MONGO_URI)
    db = client[MONGO_DB]
    db["shopping_recommendations"].delete_many({})
    if recommendations:
        db["shopping_recommendations"].insert_many(recommendations)
    client.close()
    spark.stop()

    print("\nSELESAI! Rekomendasi tersimpan di MongoDB: panganku_db.shopping_recommendations")


if __name__ == "__main__":
    main()