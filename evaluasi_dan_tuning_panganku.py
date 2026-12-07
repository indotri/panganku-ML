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
from pyspark.ml.regression import LinearRegression, RandomForestRegressor, GBTRegressor
from pyspark.ml.classification import LogisticRegression, DecisionTreeClassifier, RandomForestClassifier
from pyspark.ml.evaluation import RegressionEvaluator, MulticlassClassificationEvaluator


HDFS_INPUT_PATH = "hdfs://namenode:9000/panganku/raw/indonesia_harga_sembako_inflasi_enriched.csv"
HDFS_BEST_REG_PATH = "hdfs://namenode:9000/panganku/models/price_regressor_best"
HDFS_BEST_CLF_PATH = "hdfs://namenode:9000/panganku/models/risk_classifier_best"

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


def extract_feature_importances(tree_model_stage, transformed_df, top_n=10):
    """
    Membaca metadata VectorAssembler untuk memetakan skor Feature Importance
    ke nama kolom/kategori aslinya agar mudah dibaca manusia.
    """
    importances = tree_model_stage.featureImportances.toArray()
    meta = transformed_df.schema["features"].metadata
    attrs = meta.get("ml_attr", {}).get("attrs", {})

    idx_to_name = {}
    for attr_type in ["numeric", "binary", "nominal"]:
        for item in attrs.get(attr_type, []):
            idx_to_name[item["idx"]] = item["name"]

    ranked = []
    for idx, score in enumerate(importances):
        if score > 0:
            ranked.append({
                "feature_name": idx_to_name.get(idx, f"feature_{idx}"),
                "importance_score": round(float(score), 5),
                "importance_pct": round(float(score) * 100, 2),
            })

    ranked.sort(key=lambda x: x["importance_score"], reverse=True)
    return ranked[:top_n]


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


def main():
    print("=" * 72)
    print("LANGKAH 7: EDA, BENCHMARKING MULTI-MODEL, & FEATURE IMPORTANCE PANGANKU")
    print("=" * 72)

    spark = (
        SparkSession.builder
        .appName("PanganKu-EDA-Benchmark-Tuning")
        .config("spark.hadoop.fs.defaultFS", "hdfs://namenode:9000")
        .getOrCreate()
    )
    spark.sparkContext.setLogLevel("WARN")

    # =========================================================================
    # BAGIAN A: LOAD & EXPLORATORY DATA ANALYSIS (EDA)
    # =========================================================================
    print("\n[A] EXPLORATORY DATA ANALYSIS (EDA) DARI HDFS")
    df = spark.read.csv(HDFS_INPUT_PATH, header=True, inferSchema=True)
    df_clean = df.dropna(subset=[TARGET_REG, TARGET_CLF])
    df_clean = df_clean.withColumn(TARGET_REG, F.col(TARGET_REG).cast(DoubleType()))
    df_clean = df_clean.withColumn(f"{TARGET_CLF}_str", F.col(TARGET_CLF).cast(StringType()))

    total_clean = df_clean.count()
    print(f"Total data valid untuk analisis : {total_clean:,} baris")

    # 1. Statistik deskriptif harga eceran
    price_stats = df_clean.select(
        F.round(F.min(TARGET_REG), 2).alias("min_idr"),
        F.round(F.avg(TARGET_REG), 2).alias("mean_idr"),
        F.round(F.stddev(TARGET_REG), 2).alias("stddev_idr"),
        F.round(F.max(TARGET_REG), 2).alias("max_idr"),
    ).collect()[0]

    print(
        f"Statistik Harga ({TARGET_REG}):\n"
        f"  Min    : Rp {price_stats['min_idr']:,.2f}\n"
        f"  Mean   : Rp {price_stats['mean_idr']:,.2f}\n"
        f"  StdDev : Rp {price_stats['stddev_idr']:,.2f}\n"
        f"  Max    : Rp {price_stats['max_idr']:,.2f}"
    )

    # 2. Distribusi kelas risiko inflasi (cek apakah imbalanced)
    print(f"\nDistribusi Kelas ({TARGET_CLF}):")
    dist_df = (
        df_clean.groupBy(f"{TARGET_CLF}_str")
        .agg(
            F.count("*").alias("jumlah_baris"),
            F.round(F.avg(TARGET_REG), 2).alias("rata_harga_idr"),
        )
        .withColumn("persentase", F.round((F.col("jumlah_baris") / F.lit(total_clean)) * 100, 2))
        .orderBy(f"{TARGET_CLF}_str")
    )
    dist_df.show(truncate=False)

    # Deteksi otomatis fitur numerik & kategori
    numeric_types = (DoubleType, FloatType, IntegerType, LongType, ShortType, DecimalType)
    excluded_cols = {TARGET_REG, TARGET_CLF, f"{TARGET_CLF}_str"}
    num_cols, cat_cols = [], []

    for field in df_clean.schema.fields:
        cname = field.name
        if cname in excluded_cols or cname.lower() in {"id", "record_id", "row_id"}:
            continue
        if isinstance(field.dataType, numeric_types):
            df_clean = df_clean.withColumn(cname, F.col(cname).cast(DoubleType()))
            num_cols.append(cname)
        elif isinstance(field.dataType, StringType):
            nunique = df_clean.select(cname).distinct().count()
            if 2 <= nunique <= 100:
                cat_cols.append(cname)

    if num_cols:
        df_clean = df_clean.fillna(0.0, subset=num_cols)
    if cat_cols:
        df_clean = df_clean.fillna("UNKNOWN", subset=cat_cols)

    # Split Train (80%) & Test (20%) dengan seed tetap agar adil bagi semua model
    train_df, test_df = df_clean.randomSplit([0.8, 0.2], seed=42)
    train_df.cache()
    test_df.cache()

    # =========================================================================
    # BAGIAN B: BENCHMARKING 3 MODEL REGRESI HARGA
    # =========================================================================
    print("\n[B] BENCHMARKING MODEL REGRESI (PREDIKSI HARGA ECERAN)")
    reg_candidates = [
        ("LinearRegression", LinearRegression(
            featuresCol="features", labelCol=TARGET_REG, predictionCol="predicted_price_idr",
            maxIter=50, regParam=0.1
        )),
        ("RandomForestRegressor", RandomForestRegressor(
            featuresCol="features", labelCol=TARGET_REG, predictionCol="predicted_price_idr",
            numTrees=80, maxDepth=10, seed=42
        )),
        ("GBTRegressor", GBTRegressor(
            featuresCol="features", labelCol=TARGET_REG, predictionCol="predicted_price_idr",
            maxIter=40, maxDepth=6, seed=42
        )),
    ]

    reg_results = []
    best_reg_name = None
    best_reg_model = None
    best_reg_rmse = float("inf")
    reg_top_features = []

    eval_rmse = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="rmse")
    eval_mae = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="mae")
    eval_r2 = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="r2")

    for name, algo in reg_candidates:
        print(f"  -> Melatih {name}...")
        pipeline = Pipeline(stages=build_feature_stages(num_cols, cat_cols) + [algo])
        model = pipeline.fit(train_df)
        preds = model.transform(test_df)

        rmse = float(eval_rmse.evaluate(preds))
        mae = float(eval_mae.evaluate(preds))
        r2 = float(eval_r2.evaluate(preds))

        reg_results.append({
            "task": "regression",
            "algorithm": name,
            "rmse_idr": round(rmse, 2),
            "mae_idr": round(mae, 2),
            "r2_score": round(r2, 4),
        })
        print(f"     Hasil {name:22s} | RMSE: Rp {rmse:10,.2f} | MAE: Rp {mae:10,.2f} | R2: {r2:.4f}")

        if rmse < best_reg_rmse:
            best_reg_rmse = rmse
            best_reg_name = name
            best_reg_model = model

        # Ambil Feature Importance dari RandomForestRegressor
        if name == "RandomForestRegressor":
            reg_top_features = extract_feature_importances(model.stages[-1], preds, top_n=10)

    print(f"  ==> PEMENANG REGRESI: {best_reg_name} (RMSE terendah: Rp {best_reg_rmse:,.2f})")

    # =========================================================================
    # BAGIAN C: BENCHMARKING 3 MODEL KLASIFIKASI RISIKO INFLASI
    # =========================================================================
    print("\n[C] BENCHMARKING MODEL KLASIFIKASI (RISIKO LONJAKAN HARGA)")
    clf_num_cols = num_cols + [TARGET_REG]
    label_indexer = StringIndexer(
        inputCol=f"{TARGET_CLF}_str", outputCol="label", handleInvalid="keep"
    ).fit(df_clean)

    label_converter = IndexToString(
        inputCol="prediction_idx", outputCol="predicted_risk_tier", labels=label_indexer.labels
    )

    clf_candidates = [
        ("LogisticRegression", LogisticRegression(
            featuresCol="features", labelCol="label", predictionCol="prediction_idx",
            maxIter=50, regParam=0.1
        )),
        ("DecisionTreeClassifier", DecisionTreeClassifier(
            featuresCol="features", labelCol="label", predictionCol="prediction_idx",
            maxDepth=10, seed=42
        )),
        ("RandomForestClassifier", RandomForestClassifier(
            featuresCol="features", labelCol="label", predictionCol="prediction_idx",
            numTrees=80, maxDepth=10, seed=42
        )),
    ]

    clf_results = []
    best_clf_name = None
    best_clf_model = None
    best_clf_preds = None
    best_clf_f1 = -1.0
    clf_top_features = []

    eval_acc = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="accuracy")
    eval_f1 = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="f1")
    eval_prec = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="weightedPrecision")
    eval_rec = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="weightedRecall")

    for name, algo in clf_candidates:
        print(f"  -> Melatih {name}...")
        stages = [label_indexer] + build_feature_stages(clf_num_cols, cat_cols) + [algo, label_converter]
        pipeline = Pipeline(stages=stages)
        model = pipeline.fit(train_df)
        preds = model.transform(test_df)

        acc = float(eval_acc.evaluate(preds))
        f1 = float(eval_f1.evaluate(preds))
        prec = float(eval_prec.evaluate(preds))
        rec = float(eval_rec.evaluate(preds))

        clf_results.append({
            "task": "classification",
            "algorithm": name,
            "accuracy": round(acc, 4),
            "f1_score": round(f1, 4),
            "weighted_precision": round(prec, 4),
            "weighted_recall": round(rec, 4),
        })
        print(f"     Hasil {name:22s} | Acc: {acc*100:6.2f}% | F1: {f1:.4f} | Prec: {prec:.4f} | Rec: {rec:.4f}")

        if f1 > best_clf_f1:
            best_clf_f1 = f1
            best_clf_name = name
            best_clf_model = model
            best_clf_preds = preds

        # Ambil Feature Importance dari RandomForestClassifier
        if name == "RandomForestClassifier":
            # Stage sebelum label_converter adalah model RF-nya (stages[-2])
            clf_top_features = extract_feature_importances(model.stages[-2], preds, top_n=10)

    print(f"  ==> PEMENANG KLASIFIKASI: {best_clf_name} (F1-Score tertinggi: {best_clf_f1:.4f})")

    # =========================================================================
    # BAGIAN D: CONFUSION MATRIX & TOP FEATURE IMPORTANCE
    # =========================================================================
    print(f"\n[D] CONFUSION MATRIX MODEL TERBAIK ({best_clf_name})")
    cm_df = (
        best_clf_preds.groupBy(f"{TARGET_CLF}_str", "predicted_risk_tier")
        .count()
        .withColumnRenamed(f"{TARGET_CLF}_str", "actual_tier")
        .withColumnRenamed("count", "jumlah")
        .orderBy("actual_tier", "predicted_risk_tier")
    )
    cm_df.show(50, truncate=False)

    print("\nTOP 10 FITUR PALING BERPENGARUH — MODEL REGRESI HARGA:")
    for rank, item in enumerate(reg_top_features, start=1):
        print(f"  {rank:2d}. {item['feature_name']:40s} : {item['importance_pct']:6.2f}%")

    print("\nTOP 10 FITUR PALING BERPENGARUH — MODEL KLASIFIKASI RISIKO:")
    for rank, item in enumerate(clf_top_features, start=1):
        print(f"  {rank:2d}. {item['feature_name']:40s} : {item['importance_pct']:6.2f}%")

    # =========================================================================
    # BAGIAN E: SIMPAN MODEL TERBAIK KE HDFS & LAPORAN KE MONGODB
    # =========================================================================
    print("\n[E] MENYIMPAN MODEL TERBAIK KE HDFS & LAPORAN KE MONGODB...")
    best_reg_model.write().overwrite().save(HDFS_BEST_REG_PATH)
    best_clf_model.write().overwrite().save(HDFS_BEST_CLF_PATH)

    client = MongoClient(MONGO_URI)
    db = client[MONGO_DB]
    now_iso = datetime.now(timezone.utc).isoformat()

    # 1. Koleksi model_benchmark
    db["model_benchmark"].delete_many({})
    benchmark_docs = []
    for r in reg_results:
        r["is_winner"] = (r["algorithm"] == best_reg_name)
        r["evaluated_at_utc"] = now_iso
        benchmark_docs.append(r)
    for c in clf_results:
        c["is_winner"] = (c["algorithm"] == best_clf_name)
        c["evaluated_at_utc"] = now_iso
        benchmark_docs.append(c)
    db["model_benchmark"].insert_many(benchmark_docs)

    # 2. Koleksi feature_importance
    db["feature_importance"].delete_many({})
    fi_docs = []
    for item in reg_top_features:
        fi_docs.append({"task": "regression", "evaluated_at_utc": now_iso, **item})
    for item in clf_top_features:
        fi_docs.append({"task": "classification", "evaluated_at_utc": now_iso, **item})
    if fi_docs:
        db["feature_importance"].insert_many(fi_docs)

    # 3. Koleksi confusion_matrix
    db["confusion_matrix"].delete_many({})
    cm_docs = [
        sanitize_record({**row.asDict(), "model": best_clf_name, "evaluated_at_utc": now_iso})
        for row in cm_df.collect()
    ]
    if cm_docs:
        db["confusion_matrix"].insert_many(cm_docs)

    client.close()
    spark.stop()

    print("\n" + "=" * 72)
    print("SELESAI! Model terbaik disimpan di HDFS:")
    print(f"  - Regresi     : {HDFS_BEST_REG_PATH} ({best_reg_name})")
    print(f"  - Klasifikasi : {HDFS_BEST_CLF_PATH} ({best_clf_name})")
    print("Laporan tersimpan di MongoDB (panganku_db):")
    print("  - model_benchmark, feature_importance, confusion_matrix")
    print("=" * 72)


if __name__ == "__main__":
    main()