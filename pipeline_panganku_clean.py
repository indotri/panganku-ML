from datetime import datetime, date, timezone
from decimal import Decimal
import math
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
HDFS_PROD_REG_PATH = "hdfs://namenode:9000/panganku/models/price_regressor_prod"
HDFS_PROD_CLF_PATH = "hdfs://namenode:9000/panganku/models/risk_classifier_prod"

TARGET_REG = "current_retail_price_idr"
TARGET_CLF = "inflation_spike_risk_tier"

MONGO_URI = "mongodb://mongodb:27017/"
MONGO_DB = "panganku_db"

# Kata kunci kolom yang terindikasi Data Leakage / turunan target / post-hoc
LEAKAGE_SUBSTRINGS = (
    "spread",
    "volatility",
    "mom_pct",
    "yoy_pct",
    "national_median",
    "price_change",
    "price_diff",
    "confidence",
    "burden",
    "risk_score",
    "inflation_score",
    "spike",
    "tier",
)


def is_leakage_column(col_name: str) -> bool:
    low = col_name.lower()
    if low in {"id", "record_id", "row_id"}:
        return True
    return any(key in low for key in LEAKAGE_SUBSTRINGS)


def extract_feature_importances(tree_model_stage, transformed_df, top_n=10):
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
    print("=" * 76)
    print("LANGKAH 8: AUDIT DATA LEAKAGE & PELATIHAN MODEL PRODUKSI BERSIH (PANGANKU)")
    print("=" * 76)

    spark = (
        SparkSession.builder
        .appName("PanganKu-Clean-Production-Pipeline")
        .config("spark.hadoop.fs.defaultFS", "hdfs://namenode:9000")
        .getOrCreate()
    )
    spark.sparkContext.setLogLevel("WARN")

    df = spark.read.csv(HDFS_INPUT_PATH, header=True, inferSchema=True)
    df_clean = df.dropna(subset=[TARGET_REG, TARGET_CLF])
    df_clean = df_clean.withColumn(TARGET_REG, F.col(TARGET_REG).cast(DoubleType()))
    df_clean = df_clean.withColumn(f"{TARGET_CLF}_str", F.col(TARGET_CLF).cast(StringType()))

    # =========================================================================
    # BAGIAN 1: AUDIT SELURUH KOLOM & KORELASI TERHADAP TARGET HARGA
    # =========================================================================
    print("\n[1/5] AUDIT KOLOM DATASET & DETEKSI DATA LEAKAGE")
    numeric_types = (DoubleType, FloatType, IntegerType, LongType, ShortType, DecimalType)
    excluded_targets = {TARGET_REG, TARGET_CLF, f"{TARGET_CLF}_str"}

    clean_num_cols = []
    clean_cat_cols = []
    dropped_leakage = []
    audit_records = []

    for field in df_clean.schema.fields:
        cname = field.name
        if cname in excluded_targets:
            continue

        dtype_str = field.dataType.simpleString()
        corr_val = None

        if isinstance(field.dataType, numeric_types):
            df_clean = df_clean.withColumn(cname, F.col(cname).cast(DoubleType()))
            try:
                c = df_clean.stat.corr(cname, TARGET_REG)
                if c is not None and not math.isnan(c):
                    corr_val = round(float(c), 4)
            except Exception:
                corr_val = None

            if is_leakage_column(cname):
                status = "DROPPED (LEAKAGE/POST-HOC)"
                dropped_leakage.append(cname)
            else:
                status = "KEPT (NUMERIK FUNDAMENTAL)"
                clean_num_cols.append(cname)

        elif isinstance(field.dataType, StringType):
            nunique = df_clean.select(cname).distinct().count()
            if is_leakage_column(cname):
                status = "DROPPED (LEAKAGE/ID)"
                dropped_leakage.append(cname)
            elif 2 <= nunique <= 100:
                status = f"KEPT (KATEGORI, {nunique} unik)"
                clean_cat_cols.append(cname)
            else:
                status = f"SKIPPED (Teks/Tanggal, {nunique} unik)"
        else:
            status = f"SKIPPED ({dtype_str})"

        audit_records.append({
            "column_name": cname,
            "data_type": dtype_str,
            "corr_with_price": corr_val,
            "status": status,
        })
        corr_str = f"{corr_val:+.4f}" if corr_val is not None else "   N/A "
        print(f"  - {cname:42s} | corr: {corr_str} | {status}")

    if clean_num_cols:
        df_clean = df_clean.fillna(0.0, subset=clean_num_cols)
    if clean_cat_cols:
        df_clean = df_clean.fillna("UNKNOWN", subset=clean_cat_cols)

    print(f"\nRingkasan Audit Fitur:")
    print(f"  -> Dibuang karena Leakage/Post-Hoc ({len(dropped_leakage)}): {dropped_leakage}")
    print(f"  -> Dipakai Numerik Fundamental ({len(clean_num_cols)})    : {clean_num_cols}")
    print(f"  -> Dipakai Kategori Fundamental ({len(clean_cat_cols)})   : {clean_cat_cols}")

    # Split sama persis (80/20, seed=42) agar perbandingan Before vs After 100% adil
    train_df, test_df = df_clean.randomSplit([0.8, 0.2], seed=42)
    train_df.cache()
    test_df.cache()

    # =========================================================================
    # BAGIAN 2: BENCHMARK REGRESI BERSIH (TANPA LEAKAGE)
    # =========================================================================
    print("\n[2/5] MELATIH & MEMBANDINGKAN MODEL REGRESI BERSIH (ANTI-LEAKAGE)")
    reg_candidates = [
        ("LinearRegression", LinearRegression(
            featuresCol="features", labelCol=TARGET_REG, predictionCol="predicted_price_idr",
            maxIter=50, regParam=0.1
        )),
        ("RandomForestRegressor", RandomForestRegressor(
            featuresCol="features", labelCol=TARGET_REG, predictionCol="predicted_price_idr",
            numTrees=100, maxDepth=10, seed=42
        )),
        ("GBTRegressor", GBTRegressor(
            featuresCol="features", labelCol=TARGET_REG, predictionCol="predicted_price_idr",
            maxIter=50, maxDepth=6, seed=42
        )),
    ]

    reg_results = []
    best_reg_name, best_reg_model, best_reg_rmse = None, None, float("inf")
    reg_top_features = []

    eval_rmse = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="rmse")
    eval_mae = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="mae")
    eval_r2 = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="r2")

    for name, algo in reg_candidates:
        pipeline = Pipeline(stages=build_feature_stages(clean_num_cols, clean_cat_cols) + [algo])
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
        print(f"  -> {name:22s} | RMSE: Rp {rmse:10,.2f} | MAE: Rp {mae:10,.2f} | R2: {r2:.4f}")

        if rmse < best_reg_rmse:
            best_reg_rmse, best_reg_name, best_reg_model = rmse, name, model
        if name == "RandomForestRegressor":
            reg_top_features = extract_feature_importances(model.stages[-1], preds, top_n=10)

    print(f"  ==> PEMENANG REGRESI BERSIH: {best_reg_name} (RMSE: Rp {best_reg_rmse:,.2f})")

    # =========================================================================
    # BAGIAN 3: BENCHMARK KLASIFIKASI BERSIH (TANPA LEAKAGE & TANPA HARGA AKTUAL)
    # =========================================================================
    print("\n[3/5] MELATIH & MEMBANDINGKAN MODEL KLASIFIKASI BERSIH (ANTI-LEAKAGE)")
    # Perhatikan: kita juga TIDAK memasukkan current_retail_price_idr di sini,
    # sehingga model benar-benar memprediksi risiko SEBELUM harga pasar terjadi!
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
            numTrees=100, maxDepth=10, seed=42
        )),
    ]

    clf_results = []
    best_clf_name, best_clf_model, best_clf_preds, best_clf_f1 = None, None, None, -1.0
    clf_top_features = []

    eval_acc = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="accuracy")
    eval_f1 = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="f1")
    eval_prec = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="weightedPrecision")
    eval_rec = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="weightedRecall")

    for name, algo in clf_candidates:
        stages = [label_indexer] + build_feature_stages(clean_num_cols, clean_cat_cols) + [algo, label_converter]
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
        print(f"  -> {name:22s} | Acc: {acc*100:6.2f}% | F1: {f1:.4f} | Prec: {prec:.4f} | Rec: {rec:.4f}")

        if f1 > best_clf_f1:
            best_clf_f1, best_clf_name, best_clf_model, best_clf_preds = f1, name, model, preds
        if name == "RandomForestClassifier":
            clf_top_features = extract_feature_importances(model.stages[-2], preds, top_n=10)

    print(f"  ==> PEMENANG KLASIFIKASI BERSIH: {best_clf_name} (F1-Score: {best_clf_f1:.4f})")

    print("\nTOP 10 FITUR FUNDAMENTAL — REGRESI HARGA (BERSIH):")
    for rank, item in enumerate(reg_top_features, start=1):
        print(f"  {rank:2d}. {item['feature_name']:45s} : {item['importance_pct']:6.2f}%")

    print("\nTOP 10 FITUR FUNDAMENTAL — KLASIFIKASI RISIKO (BERSIH):")
    for rank, item in enumerate(clf_top_features, start=1):
        print(f"  {rank:2d}. {item['feature_name']:45s} : {item['importance_pct']:6.2f}%")

    # =========================================================================
    # BAGIAN 4: PERBANDINGAN BEFORE vs AFTER LEAKAGE (BACA DARI MONGODB)
    # =========================================================================
    print("\n[4/5] PERBANDINGAN BEFORE (ADA LEAKAGE) vs AFTER (BERSIH)")
    client = MongoClient(MONGO_URI)
    db = client[MONGO_DB]

    old_benchmarks = list(db["model_benchmark"].find({}, {"_id": 0}))
    old_map = {(d["task"], d["algorithm"]): d for d in old_benchmarks}

    print("\n  [Regresi — RMSE & R2]")
    for r in reg_results:
        old = old_map.get(("regression", r["algorithm"]))
        if old:
            print(
                f"  - {r['algorithm']:22s} | BEFORE: RMSE Rp {old['rmse_idr']:9,.2f} (R2 {old['r2_score']:.4f})"
                f"  ==>  AFTER: RMSE Rp {r['rmse_idr']:9,.2f} (R2 {r['r2_score']:.4f})"
            )

    print("\n  [Klasifikasi — Accuracy & F1]")
    for c in clf_results:
        old = old_map.get(("classification", c["algorithm"]))
        if old:
            print(
                f"  - {c['algorithm']:22s} | BEFORE: Acc {old['accuracy']*100:6.2f}% (F1 {old['f1_score']:.4f})"
                f"  ==>  AFTER: Acc {c['accuracy']*100:6.2f}% (F1 {c['f1_score']:.4f})"
            )

    # =========================================================================
    # BAGIAN 5: SIMPAN MODEL PRODUKSI KE HDFS & LAPORAN KE MONGODB
    # =========================================================================
    print("\n[5/5] MENYIMPAN MODEL PRODUKSI BERSIH KE HDFS & LAPORAN KE MONGODB...")
    best_reg_model.write().overwrite().save(HDFS_PROD_REG_PATH)
    best_clf_model.write().overwrite().save(HDFS_PROD_CLF_PATH)

    now_iso = datetime.now(timezone.utc).isoformat()

    db["leakage_audit_report"].delete_many({})
    db["leakage_audit_report"].insert_many([{**a, "audited_at_utc": now_iso} for a in audit_records])

    db["model_benchmark_clean"].delete_many({})
    clean_bench_docs = []
    for r in reg_results:
        clean_bench_docs.append({**r, "is_winner": r["algorithm"] == best_reg_name, "evaluated_at_utc": now_iso})
    for c in clf_results:
        clean_bench_docs.append({**c, "is_winner": c["algorithm"] == best_clf_name, "evaluated_at_utc": now_iso})
    db["model_benchmark_clean"].insert_many(clean_bench_docs)

    db["feature_importance_clean"].delete_many({})
    fi_clean_docs = (
        [{"task": "regression", "evaluated_at_utc": now_iso, **x} for x in reg_top_features]
        + [{"task": "classification", "evaluated_at_utc": now_iso, **x} for x in clf_top_features]
    )
    if fi_clean_docs:
        db["feature_importance_clean"].insert_many(fi_clean_docs)

    client.close()
    spark.stop()

    print("\n" + "=" * 76)
    print("SELESAI! Model Produksi Anti-Leakage tersimpan di HDFS:")
    print(f"  - Regresi Produksi     : {HDFS_PROD_REG_PATH} ({best_reg_name})")
    print(f"  - Klasifikasi Produksi : {HDFS_PROD_CLF_PATH} ({best_clf_name})")
    print("Laporan tersimpan di MongoDB (panganku_db):")
    print("  - leakage_audit_report, model_benchmark_clean, feature_importance_clean")
    print("=" * 76)


if __name__ == "__main__":
    main()