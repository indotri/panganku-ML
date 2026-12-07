from datetime import datetime, date, timezone
from decimal import Decimal
from pymongo import MongoClient

from pyspark.sql import SparkSession
from pyspark.sql import functions as F
from pyspark.sql.types import (
    DoubleType, FloatType, IntegerType, LongType, ShortType, DecimalType, StringType
)
from pyspark.ml import Pipeline
from pyspark.ml.feature import StringIndexer, OneHotEncoder, VectorAssembler, IndexToString
from pyspark.ml.regression import RandomForestRegressor
from pyspark.ml.classification import RandomForestClassifier
from pyspark.ml.evaluation import RegressionEvaluator, MulticlassClassificationEvaluator


HDFS_INPUT_PATH = "hdfs://namenode:9000/panganku/raw/indonesia_harga_sembako_inflasi_enriched.csv"
HDFS_REG_MODEL_PATH = "hdfs://namenode:9000/panganku/models/price_regressor"
HDFS_CLF_MODEL_PATH = "hdfs://namenode:9000/panganku/models/risk_classifier"

TARGET_REG = "current_retail_price_idr"
TARGET_CLF = "inflation_spike_risk_tier"

MONGO_URI = "mongodb://mongodb:27017/"
MONGO_DB = "panganku_db"


def sanitize_record(record: dict) -> dict:
    """Pastikan semua tipe data aman disimpan ke MongoDB."""
    clean = {}
    for k, v in record.items():
        if isinstance(v, Decimal):
            clean[k] = float(v)
        elif isinstance(v, (datetime, date)):
            clean[k] = v.isoformat()
        else:
            clean[k] = v
    return clean


def main():
    print("=" * 65)
    print("MEMULAI PIPELINE BIG DATA & ML: PANGANKU")
    print("=" * 65)

    # 1. Inisialisasi SparkSession yang terhubung ke HDFS
    spark = (
        SparkSession.builder
        .appName("PanganKu-BigData-ML-Pipeline")
        .config("spark.hadoop.fs.defaultFS", "hdfs://namenode:9000")
        .getOrCreate()
    )
    spark.sparkContext.setLogLevel("WARN")

    # 2. Baca Dataset dari HDFS
    print(f"\n[1/6] Membaca dataset dari HDFS: {HDFS_INPUT_PATH}")
    df = spark.read.csv(HDFS_INPUT_PATH, header=True, inferSchema=True)

    total_rows = df.count()
    print(f"Total baris data : {total_rows}")
    print(f"Total kolom      : {len(df.columns)}")
    print("\nSkema Dataset:")
    df.printSchema()

    # Validasi keberadaan kolom target
    for col_name in [TARGET_REG, TARGET_CLF]:
        if col_name not in df.columns:
            raise ValueError(f"Kolom target '{col_name}' tidak ditemukan di dataset! Kolom tersedia: {df.columns}")

    # 3. Pembersihan Dasar & Identifikasi Kolom Fitur Otomatis
    print("\n[2/6] Membersihkan data & mendeteksi fitur...")
    df_clean = df.dropna(subset=[TARGET_REG, TARGET_CLF])
    df_clean = df_clean.withColumn(TARGET_REG, F.col(TARGET_REG).cast(DoubleType()))
    df_clean = df_clean.withColumn(f"{TARGET_CLF}_str", F.col(TARGET_CLF).cast(StringType()))

    numeric_types = (DoubleType, FloatType, IntegerType, LongType, ShortType, DecimalType)
    excluded_cols = {TARGET_REG, TARGET_CLF, f"{TARGET_CLF}_str"}

    num_cols = []
    cat_cols = []

    for field in df_clean.schema.fields:
        cname = field.name
        if cname in excluded_cols or cname.lower() in {"id", "record_id", "row_id"}:
            continue
        if isinstance(field.dataType, numeric_types):
            df_clean = df_clean.withColumn(cname, F.col(cname).cast(DoubleType()))
            num_cols.append(cname)
        elif isinstance(field.dataType, StringType):
            # Ambil kolom kategori yang jumlah nilai uniknya wajar (2 s.d. 100)
            nunique = df_clean.select(cname).distinct().count()
            if 2 <= nunique <= 100:
                cat_cols.append(cname)

    # Isi nilai kosong pada fitur
    if num_cols:
        df_clean = df_clean.fillna(0.0, subset=num_cols)
    if cat_cols:
        df_clean = df_clean.fillna("UNKNOWN", subset=cat_cols)

    print(f"Jumlah baris bersih : {df_clean.count()}")
    print(f"Fitur numerik ({len(num_cols)})   : {num_cols}")
    print(f"Fitur kategori ({len(cat_cols)})  : {cat_cols}")

    # Split data Training (80%) & Testing (20%)
    train_df, test_df = df_clean.randomSplit([0.8, 0.2], seed=42)
    train_df.cache()
    test_df.cache()
    print(f"Data Train: {train_df.count()} baris | Data Test: {test_df.count()} baris")

    # Helper untuk menyusun stage preprocessing fitur
    def build_feature_stages(selected_num_cols, selected_cat_cols):
        stages = []
        assembler_inputs = list(selected_num_cols)
        if selected_cat_cols:
            idx_cols = [f"{c}_idx" for c in selected_cat_cols]
            ohe_cols = [f"{c}_ohe" for c in selected_cat_cols]
            stages.append(
                StringIndexer(inputCols=selected_cat_cols, outputCols=idx_cols, handleInvalid="keep")
            )
            stages.append(
                OneHotEncoder(inputCols=idx_cols, outputCols=ohe_cols, dropLast=False, handleInvalid="keep")
            )
            assembler_inputs.extend(ohe_cols)
        stages.append(
            VectorAssembler(inputCols=assembler_inputs, outputCol="features", handleInvalid="skip")
        )
        return stages

    # 4. MODEL 1: REGRESI HARGA ECERAN (RandomForestRegressor)
    print(f"\n[3/6] Melatih Model 1 - Regresi ({TARGET_REG})...")
    reg_stages = build_feature_stages(num_cols, cat_cols)
    rf_reg = RandomForestRegressor(
        featuresCol="features",
        labelCol=TARGET_REG,
        predictionCol="predicted_price_idr",
        numTrees=50,
        maxDepth=8,
        seed=42,
    )
    reg_pipeline = Pipeline(stages=reg_stages + [rf_reg])
    reg_model = reg_pipeline.fit(train_df)
    reg_preds = reg_model.transform(test_df)

    rmse = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="rmse").evaluate(reg_preds)
    mae = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="mae").evaluate(reg_preds)
    r2 = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="r2").evaluate(reg_preds)

    print(f"  -> RMSE : Rp {rmse:,.2f}")
    print(f"  -> MAE  : Rp {mae:,.2f}")
    print(f"  -> R2   : {r2:.4f}")

    # 5. MODEL 2: KLASIFIKASI RISIKO INFLASI (RandomForestClassifier)
    print(f"\n[4/6] Melatih Model 2 - Klasifikasi ({TARGET_CLF})...")
    clf_num_cols = num_cols + [TARGET_REG]
    label_indexer = StringIndexer(
        inputCol=f"{TARGET_CLF}_str",
        outputCol="label",
        handleInvalid="keep",
    ).fit(df_clean)

    clf_stages = [label_indexer] + build_feature_stages(clf_num_cols, cat_cols)
    rf_clf = RandomForestClassifier(
        featuresCol="features",
        labelCol="label",
        predictionCol="prediction_idx",
        numTrees=50,
        maxDepth=8,
        seed=42,
    )
    label_converter = IndexToString(
        inputCol="prediction_idx",
        outputCol="predicted_risk_tier",
        labels=label_indexer.labels,
    )
    clf_pipeline = Pipeline(stages=clf_stages + [rf_clf, label_converter])
    clf_model = clf_pipeline.fit(train_df)
    clf_preds = clf_model.transform(test_df)

    accuracy = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="accuracy").evaluate(clf_preds)
    f1_score = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="f1").evaluate(clf_preds)

    print(f"  -> Accuracy : {accuracy * 100:.2f}%")
    print(f"  -> F1-Score : {f1_score:.4f}")

    # 6. Simpan Kedua Model Terlatih ke HDFS
    print("\n[5/6] Menyimpan kedua model ML ke HDFS...")
    reg_model.write().overwrite().save(HDFS_REG_MODEL_PATH)
    clf_model.write().overwrite().save(HDFS_CLF_MODEL_PATH)
    print(f"  -> Model Regresi     : {HDFS_REG_MODEL_PATH}")
    print(f"  -> Model Klasifikasi : {HDFS_CLF_MODEL_PATH}")

    # 7. Simpan Metrik, Ringkasan Risiko, & Contoh Prediksi ke MongoDB
    print("\n[6/6] Menyimpan hasil analisis & prediksi ke MongoDB...")
    client = MongoClient(MONGO_URI)
    db = client[MONGO_DB]

    # Koleksi 1: model_metrics
    metrics_doc = {
        "run_timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "total_rows_raw": total_rows,
        "train_rows": train_df.count(),
        "test_rows": test_df.count(),
        "regression_model": {
            "target": TARGET_REG,
            "algorithm": "RandomForestRegressor",
            "rmse_idr": round(float(rmse), 2),
            "mae_idr": round(float(mae), 2),
            "r2_score": round(float(r2), 4),
            "hdfs_path": HDFS_REG_MODEL_PATH,
        },
        "classification_model": {
            "target": TARGET_CLF,
            "algorithm": "RandomForestClassifier",
            "classes": list(label_indexer.labels),
            "accuracy": round(float(accuracy), 4),
            "f1_score": round(float(f1_score), 4),
            "hdfs_path": HDFS_CLF_MODEL_PATH,
        },
    }
    db["model_metrics"].insert_one(metrics_doc)

    # Koleksi 2: risk_tier_summary (agregasi per tingkat risiko)
    summary_df = (
        df_clean.groupBy(TARGET_CLF)
        .agg(
            F.count("*").alias("total_records"),
            F.round(F.avg(TARGET_REG), 2).alias("avg_price_idr"),
            F.round(F.min(TARGET_REG), 2).alias("min_price_idr"),
            F.round(F.max(TARGET_REG), 2).alias("max_price_idr"),
        )
        .orderBy(TARGET_CLF)
    )
    summary_docs = [sanitize_record(r.asDict()) for r in summary_df.collect()]
    db["risk_tier_summary"].delete_many({})
    if summary_docs:
        db["risk_tier_summary"].insert_many(summary_docs)

    # Koleksi 3: sample_predictions (100 sampel hasil prediksi regresi & klasifikasi)
    # Gabungkan prediksi regresi ke dataframe test untuk simpan sampel
    display_cols = cat_cols[:3] + [TARGET_REG, "predicted_price_idr", TARGET_CLF]
    reg_sample_rows = reg_preds.select(*display_cols).limit(100).collect()
    clf_sample_rows = clf_preds.select("predicted_risk_tier").limit(100).collect()

    sample_docs = []
    for r_row, c_row in zip(reg_sample_rows, clf_sample_rows):
        rec = sanitize_record(r_row.asDict())
        rec["predicted_price_idr"] = round(float(rec["predicted_price_idr"]), 2)
        rec["predicted_risk_tier"] = c_row["predicted_risk_tier"]
        sample_docs.append(rec)

    db["sample_predictions"].delete_many({})
    if sample_docs:
        db["sample_predictions"].insert_many(sample_docs)

    client.close()
    spark.stop()

    print("\n" + "=" * 65)
    print("SELESAI! Pipeline Big Data & ML PanganKu berhasil dijalankan.")
    print("Database MongoDB : panganku_db")
    print("Koleksi          : model_metrics, risk_tier_summary, sample_predictions")
    print("=" * 65)


if __name__ == "__main__":
    main()