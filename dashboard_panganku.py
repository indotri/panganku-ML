import pandas as pd
import plotly.express as px
import streamlit as st
from pymongo import MongoClient


MONGO_URI = "mongodb://mongodb:27017/"
MONGO_DB = "panganku_db"
HDFS_INPUT_PATH = "hdfs://namenode:9000/panganku/raw/indonesia_harga_sembako_inflasi_enriched.csv"
HDFS_PROD_REG_PATH = "hdfs://namenode:9000/panganku/models/price_regressor_prod"
HDFS_PROD_CLF_PATH = "hdfs://namenode:9000/panganku/models/risk_classifier_prod"

TARGET_REG = "current_retail_price_idr"
TARGET_CLF = "inflation_spike_risk_tier"


st.set_page_config(
    page_title="PanganKu Big Data & ML Dashboard",
    page_icon="🛒",
    layout="wide",
)


@st.cache_data(ttl=30)
def load_mongo_collection(collection_name: str) -> pd.DataFrame:
    client = MongoClient(MONGO_URI)
    db = client[MONGO_DB]
    docs = list(db[collection_name].find({}, {"_id": 0}))
    client.close()
    return pd.DataFrame(docs)


@st.cache_resource
def load_spark_and_models():
    """Memuat SparkSession, data template HDFS, dan kedua model produksi sekali saja."""
    from pyspark.sql import SparkSession
    from pyspark.sql import functions as F
    from pyspark.sql.types import DoubleType, FloatType, IntegerType, LongType, ShortType, DecimalType, StringType
    from pyspark.ml import PipelineModel

    spark = (
        SparkSession.builder
        .appName("PanganKu-Live-Dashboard-Inference")
        .config("spark.hadoop.fs.defaultFS", "hdfs://namenode:9000")
        .getOrCreate()
    )
    spark.sparkContext.setLogLevel("WARN")

    reg_model = PipelineModel.load(HDFS_PROD_REG_PATH)
    clf_model = PipelineModel.load(HDFS_PROD_CLF_PATH)

    df = spark.read.csv(HDFS_INPUT_PATH, header=True, inferSchema=True).dropna(subset=[TARGET_REG, TARGET_CLF])
    numeric_types = (DoubleType, FloatType, IntegerType, LongType, ShortType, DecimalType)
    num_cols, cat_cols = [], []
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

    df = df.withColumn(f"{TARGET_CLF}_str", F.lit("UNKNOWN"))
    sample_pd = df.limit(500).toPandas()
    return spark, reg_model, clf_model, sample_pd


def buat_saran_belanja(tier_text: str):
    t = str(tier_text).lower()
    if "4" in t or "severe" in t or "tinggi" in t:
        return "error", "Risiko lonjakan TINGGI: tunda pembelian berlebih, cari bahan substitusi, atau beli porsi harian saja."
    elif "3" in t or "high" in t:
        return "warning", "Risiko MENENGAH-TINGGI: beli secukupnya dan bandingkan harga di pasar tradisional vs operasi pasar."
    elif "2" in t or "moderate" in t:
        return "info", "Risiko RINGAN: masih aman dibeli, pantau tren harga untuk kebutuhan stok mingguan."
    else:
        return "success", "Harga STABIL: momen yang tepat untuk belanja rutin atau stok bahan tahan lama."


# =============================================================================
# HEADER & KPI UTAMA
# =============================================================================
st.title("🛒 PanganKu — Big Data & Machine Learning Dashboard")
st.caption("Arsitektur: Hadoop HDFS · Apache Spark (PySpark MLlib) · MongoDB · Model Produksi Anti-Leakage")

df_risk = load_mongo_collection("risk_tier_summary")
df_bench_old = load_mongo_collection("model_benchmark")
df_bench_clean = load_mongo_collection("model_benchmark_clean")
df_fi_clean = load_mongo_collection("feature_importance_clean")
df_audit = load_mongo_collection("leakage_audit_report")
df_reco = load_mongo_collection("shopping_recommendations")

# Ambil metrik pemenang produksi
reg_win = df_bench_clean[(df_bench_clean["task"] == "regression") & (df_bench_clean["is_winner"] == True)]
clf_win = df_bench_clean[(df_bench_clean["task"] == "classification") & (df_bench_clean["is_winner"] == True)]

col1, col2, col3, col4 = st.columns(4)
total_rows = int(df_risk["total_records"].sum()) if not df_risk.empty else 0
col1.metric("Total Data Teranalisis", f"{total_rows:,} baris")

if not reg_win.empty:
    r_row = reg_win.iloc[0]
    col2.metric("Model Regresi Terbaik", r_row["algorithm"], f"R² = {r_row['r2_score']:.4f}")
    col3.metric("Rata-rata Error (MAE)", f"Rp {r_row['mae_idr']:,.0f}", f"RMSE Rp {r_row['rmse_idr']:,.0f}")
else:
    col2.metric("Model Regresi Terbaik", "-")
    col3.metric("Rata-rata Error (MAE)", "-")

if not clf_win.empty:
    c_row = clf_win.iloc[0]
    col4.metric("Akurasi Risiko Inflasi", f"{c_row['accuracy']*100:.2f}%", f"{c_row['algorithm']} (F1 {c_row['f1_score']:.4f})")
else:
    col4.metric("Akurasi Risiko Inflasi", "-")

tab1, tab2, tab3, tab4 = st.tabs([
    "📊 Ringkasan Risiko Inflasi",
    "🔍 Audit Leakage & Feature Importance",
    "🧺 Rekomendasi Belanja",
    "⚡ Kalkulator Prediksi Live (HDFS)",
])

# =============================================================================
# TAB 1: RINGKASAN RISIKO INFLASI
# =============================================================================
with tab1:
    st.subheader("Distribusi Tingkat Risiko & Perbandingan Harga per Tier")
    if df_risk.empty:
        st.warning("Koleksi risk_tier_summary di MongoDB masih kosong.")
    else:
        c1, c2 = st.columns(2)
        with c1:
            fig_pie = px.pie(
                df_risk,
                names=TARGET_CLF,
                values="total_records",
                title="Proporsi Data per Tingkat Risiko Inflasi",
                hole=0.4,
            )
            st.plotly_chart(fig_pie, use_container_width=True)
        with c2:
            fig_bar = px.bar(
                df_risk,
                x=TARGET_CLF,
                y="avg_price_idr",
                color=TARGET_CLF,
                text_auto=",.0f",
                title="Rata-rata Harga Eceran (Rp) Berdasarkan Tier Risiko",
                labels={"avg_price_idr": "Rata-rata Harga (Rp)", TARGET_CLF: "Tingkat Risiko"},
            )
            fig_bar.update_layout(showlegend=False)
            st.plotly_chart(fig_bar, use_container_width=True)

        st.dataframe(df_risk, use_container_width=True)

# =============================================================================
# TAB 2: AUDIT DATA LEAKAGE & FEATURE IMPORTANCE
# =============================================================================
with tab2:
    st.subheader("Perbandingan Before (Ada Leakage) vs After (Bersih / Anti-Leakage)")
    if not df_bench_old.empty and not df_bench_clean.empty:
        old_reg = df_bench_old[df_bench_old["task"] == "regression"].copy()
        old_reg["status"] = "Before (Ada Leakage)"
        new_reg = df_bench_clean[df_bench_clean["task"] == "regression"].copy()
        new_reg["status"] = "After (Bersih)"
        comp_reg = pd.concat([old_reg, new_reg], ignore_index=True)

        old_clf = df_bench_old[df_bench_old["task"] == "classification"].copy()
        old_clf["status"] = "Before (Ada Leakage)"
        new_clf = df_bench_clean[df_bench_clean["task"] == "classification"].copy()
        new_clf["status"] = "After (Bersih)"
        comp_clf = pd.concat([old_clf, new_clf], ignore_index=True)

        c1, c2 = st.columns(2)
        with c1:
            fig_reg = px.bar(
                comp_reg,
                x="algorithm",
                y="rmse_idr",
                color="status",
                barmode="group",
                text_auto=",.0f",
                title="Regresi: Perbandingan RMSE (Rp) — Makin Kecil Makin Baik",
            )
            st.plotly_chart(fig_reg, use_container_width=True)
        with c2:
            fig_clf = px.bar(
                comp_clf,
                x="algorithm",
                y="f1_score",
                color="status",
                barmode="group",
                text_auto=".4f",
                title="Klasifikasi: Perbandingan F1-Score — Makin Tinggi Makin Baik",
            )
            st.plotly_chart(fig_clf, use_container_width=True)

    st.subheader("Top 10 Fitur Fundamental Paling Berpengaruh (Model Bersih)")
    if not df_fi_clean.empty:
        c3, c4 = st.columns(2)
        with c3:
            fi_reg = df_fi_clean[df_fi_clean["task"] == "regression"].sort_values("importance_pct")
            fig_fi_reg = px.bar(
                fi_reg,
                x="importance_pct",
                y="feature_name",
                orientation="h",
                text_auto=".2f",
                title="Feature Importance — Model Regresi Harga (%)",
            )
            st.plotly_chart(fig_fi_reg, use_container_width=True)
        with c4:
            fi_clf = df_fi_clean[df_fi_clean["task"] == "classification"].sort_values("importance_pct")
            fig_fi_clf = px.bar(
                fi_clf,
                x="importance_pct",
                y="feature_name",
                orientation="h",
                text_auto=".2f",
                title="Feature Importance — Model Klasifikasi Risiko (%)",
            )
            st.plotly_chart(fig_fi_clf, use_container_width=True)

    st.subheader("Laporan Audit Kolom (KEPT vs DROPPED)")
    if not df_audit.empty:
        filter_status = st.multiselect(
            "Filter status kolom:",
            options=sorted(df_audit["status"].unique()),
            default=sorted(df_audit["status"].unique()),
        )
        st.dataframe(df_audit[df_audit["status"].isin(filter_status)], use_container_width=True)

# =============================================================================
# TAB 3: REKOMENDASI BELANJA DARI MONGODB
# =============================================================================
with tab3:
    st.subheader("Simulasi Rekomendasi Belanja Ibu Rumah Tangga")
    if df_reco.empty:
        st.warning("Koleksi shopping_recommendations masih kosong. Jalankan predict_panganku.py terlebih dahulu.")
    else:
        tier_options = sorted(df_reco["predicted_risk_tier"].unique())
        selected_tiers = st.multiselect("Filter Tingkat Risiko:", tier_options, default=tier_options)
        filtered = df_reco[df_reco["predicted_risk_tier"].isin(selected_tiers)]

        m1, m2 = st.columns(2)
        m1.metric("Jumlah Item Ditampilkan", f"{len(filtered)} komoditas")
        m2.metric("Estimasi Total Belanja (Prediksi)", f"Rp {filtered['predicted_price_idr'].sum():,.0f}")

        st.dataframe(filtered, use_container_width=True)

# =============================================================================
# TAB 4: KALKULATOR PREDIKSI LIVE (WHAT-IF) MENGGUNAKAN MODEL HDFS
# =============================================================================
with tab4:
    st.subheader("Simulasi Prediksi Real-Time (Model Produksi HDFS)")
    st.write(
        "Ubah kondisi pasar di bawah ini untuk melihat bagaimana model **RandomForestRegressor** "
        "dan **DecisionTreeClassifier** dari HDFS merespons perubahan harga bulan lalu, cuaca, stok, dan biaya angkut."
    )

    with st.spinner("Menyiapkan koneksi PySpark & memuat model produksi dari HDFS (hanya lambat di klik pertama)..."):
        spark, reg_model, clf_model, sample_pd = load_spark_and_models()

    # Pilih komoditas jika kolom commodity_name tersedia
    if "commodity_name" in sample_pd.columns:
        commodities = sorted(sample_pd["commodity_name"].unique())
        chosen_comm = st.selectbox("Pilih Komoditas Sembako:", commodities)
        base_row = sample_pd[sample_pd["commodity_name"] == chosen_comm].iloc[0].to_dict()
    else:
        chosen_comm = "Sampel #1"
        base_row = sample_pd.iloc[0].to_dict()

    col_a, col_b = st.columns(2)
    with col_a:
        if "previous_month_baseline_price_idr" in base_row:
            prev_price = st.number_input(
                "Harga Bulan Lalu (Rp):",
                min_value=5000.0,
                max_value=250000.0,
                value=float(base_row["previous_month_baseline_price_idr"]),
                step=1000.0,
            )
            base_row["previous_month_baseline_price_idr"] = prev_price

        if "trader_stock_holding_days" in base_row:
            stock_days = st.slider(
                "Lama Stok Pedagang (hari):",
                min_value=0.0,
                max_value=60.0,
                value=float(base_row["trader_stock_holding_days"]),
                step=1.0,
            )
            base_row["trader_stock_holding_days"] = stock_days

        if "freight_cost_share_pct" in base_row:
            freight_pct = st.slider(
                "Porsi Biaya Angkut (%):",
                min_value=0.0,
                max_value=40.0,
                value=float(base_row["freight_cost_share_pct"]),
                step=0.5,
            )
            base_row["freight_cost_share_pct"] = freight_pct

    with col_b:
        if "weather_shock_severity" in sample_pd.columns:
            weathers = sorted(sample_pd["weather_shock_severity"].unique())
            default_w = weathers.index(base_row["weather_shock_severity"]) if base_row["weather_shock_severity"] in weathers else 0
            chosen_weather = st.selectbox("Kondisi Cuaca Sentra Produksi:", weathers, index=default_w)
            base_row["weather_shock_severity"] = chosen_weather

        if "supply_pressure_index" in base_row:
            supply_idx = st.slider(
                "Indeks Tekanan Pasokan:",
                min_value=0.0,
                max_value=100.0,
                value=float(min(max(base_row["supply_pressure_index"], 0.0), 100.0)),
                step=1.0,
            )
            base_row["supply_pressure_index"] = supply_idx

        if "market_intervention_effectiveness_score" in base_row:
            interv_score = st.slider(
                "Skor Efektivitas Intervensi Pasar (Operasi Pasar):",
                min_value=0.0,
                max_value=100.0,
                value=float(min(max(base_row["market_intervention_effectiveness_score"], 0.0), 100.0)),
                step=1.0,
            )
            base_row["market_intervention_effectiveness_score"] = interv_score

    if st.button("🚀 Prediksi Harga & Risiko Sekarang", type="primary"):
        with st.spinner("Menjalankan inferensi PySpark pada model produksi HDFS..."):
            input_sdf = spark.createDataFrame(pd.DataFrame([base_row]))
            pred_price = float(reg_model.transform(input_sdf).select("predicted_price_idr").collect()[0][0])
            pred_tier = str(clf_model.transform(input_sdf).select("predicted_risk_tier").collect()[0][0])

        st.divider()
        r1, r2 = st.columns(2)
        delta_pct = ""
        if "previous_month_baseline_price_idr" in base_row and base_row["previous_month_baseline_price_idr"] > 0:
            diff_pct = ((pred_price - base_row["previous_month_baseline_price_idr"]) / base_row["previous_month_baseline_price_idr"]) * 100
            delta_pct = f"{diff_pct:+.2f}% vs bulan lalu"

        r1.metric(f"Prediksi Harga ({chosen_comm})", f"Rp {pred_price:,.0f}", delta_pct)
        r2.metric("Prediksi Tingkat Risiko Inflasi", pred_tier)

        level, saran = buat_saran_belanja(pred_tier)
        getattr(st, level)(f"**Saran Belanja Ibu Rumah Tangga:** {saran}")