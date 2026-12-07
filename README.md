# 🛒 PanganKu — Big Data & Machine Learning Pipeline (HDFS + PySpark + MongoDB)

Pipeline Big Data dan Machine Learning *end-to-end* untuk menganalisis harga sembako Indonesia, memprediksi harga eceran komoditas, serta mengklasifikasikan tingkat risiko lonjakan inflasi pangan (Tier 1 s.d. Tier 4) guna membantu perencanaan belanja rumah tangga.

---

## Arsitektur Sistem

Sistem berjalan sepenuhnya di dalam **Docker Compose** pada jaringan internal `panganku-net`:

1. **Storage Layer (Hadoop HDFS):** Menyimpan dataset mentah (`/panganku/raw/`) serta pipeline model Machine Learning terlatih (`/panganku/models/`).
2. **Processing & ML Layer (Apache Spark / PySpark 3.5.1):** Menjalankan ETL, Exploratory Data Analysis (EDA), audit *data leakage*, benchmarking multi-model, dan inferensi *real-time*.
3. **Serving Database (MongoDB 7.0):** Menyimpan hasil agregasi risiko, laporan audit fitur, metrik evaluasi model, dan simulasi rekomendasi belanja pada database `panganku_db`.
4. **Presentation Layer (Streamlit + Plotly):** Web Dashboard interaktif pada port `8501` untuk visualisasi analitik dan kalkulator prediksi *What-If* langsung dari model HDFS.

### Daftar Layanan Container

| Service | Container Name | Image | Port Lokal | Fungsi |
| :--- | :--- | :--- | :--- | :--- |
| `namenode` | `namenode-panganku` | `bde2020/hadoop-namenode:2.0.0-hadoop3.2.1-java8` | `9870`, `9000` | Master HDFS & Web UI Hadoop |
| `datanode` | `datanode-panganku` | `bde2020/hadoop-datanode:2.0.0-hadoop3.2.1-java8` | Internal | Penyimpanan blok data HDFS |
| `spark` | `spark-panganku` | `panganku-spark-dashboard:1.0` (`Dockerfile`) | `4040`, `8501` | PySpark ML Engine & Streamlit Dashboard |
| `mongodb` | `mongodb-panganku` | `mongo:7.0` | `27017` | Database NoSQL (`panganku_db`) |

---

## Struktur Folder Proyek

```text
panganku-bigdata/
├── data/
│   └── indonesia_harga_sembako_inflasi_enriched.csv
├── docker-compose.yml               # Konfigurasi 4 container (HDFS, Spark, MongoDB)
├── Dockerfile                       # Image kustom Spark + library Python + PYTHONPATH
├── requirements.txt                 # Daftar dependensi Python
├── pipeline_panganku.py             # Pipeline training awal (Regresi + Klasifikasi)
├── predict_panganku.py              # Simulasi inferensi 2 tahap & rekomendasi belanja
├── evaluasi_dan_tuning_panganku.py  # EDA, benchmark 6 model, Feature Importance, Confusion Matrix
├── pipeline_panganku_clean.py       # Audit Data Leakage & training model produksi bersih
├── dashboard_panganku.py            # Web Dashboard interaktif (4 tab + Live Inference)
└── README.md
```

---

## Ringkasan Dataset (EDA)

- **Sumber File:** `indonesia_harga_sembako_inflasi_enriched.csv`
- **Jumlah Data Valid:** 10.000 baris
- **Statistik Harga Eceran (`current_retail_price_idr`):**
  - Minimum: **Rp 12.600,00** · Rata-rata: **Rp 38.995,49** · StdDev: **Rp 31.027,84** · Maksimum: **Rp 155.000,00**

| Tingkat Risiko (`inflation_spike_risk_tier`) | Jumlah Baris | Persentase | Rata-rata Harga |
| :--- | :---: | :---: | :---: |
| `Tier 1 - Stable Baseline` | 2.641 | 26,41% | Rp 32.634,80 |
| `Tier 2 - Moderate Price Drift` | 2.664 | 26,64% | Rp 34.322,15 |
| `Tier 3 - High Supply Strain` | 3.153 | 31,53% | Rp 41.213,42 |
| `Tier 4 - Severe Inflationary Spike` | 1.542 | 15,42% | Rp 53.428,21 |

---

## Audit *Data Leakage* & Hasil Evaluasi Model

Pada pengujian awal, ditemukan *data leakage* (kolom turunan harga aktual seperti `price_spread_vs_national_median_idr`, `price_volatility_mom_pct`, serta skor *post-hoc* seperti `confidence_score` dan `food_affordability_burden_score`) yang membuat `LinearRegression` mencapai RMSE tidak realistis sebesar Rp 1,06 ($R^2 = 1{,}0000$).

Setelah seluruh kolom bocoran dibuang di `pipeline_panganku_clean.py`, model dilatih ulang murni menggunakan **fitur fundamental lapangan** (harga bulan lalu, komoditas, cuaca sentra produksi, lama stok pedagang, biaya angkut, tekanan pasokan, dan efektivitas intervensi pasar).

### 1. Perbandingan Model Regresi (`current_retail_price_idr`)

| Algoritma | Before (RMSE / R²) | After Bersih (RMSE) | After Bersih (MAE) | After Bersih (R²) | Status |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `LinearRegression` | Rp 1,06 / 1.0000 | Rp 3.697,99 | Rp 2.249,12 | 0.9858 | — |
| **`RandomForestRegressor`** | Rp 1.534,92 / 0.9975 | **Rp 2.578,92** | **Rp 1.334,21** | **0.9931** | **Model Produksi** |
| `GBTRegressor` | Rp 1.823,19 / 0.9965 | Rp 2.724,88 | Rp 1.241,58 | 0.9923 | — |

### 2. Perbandingan Model Klasifikasi (`inflation_spike_risk_tier`)

| Algoritma | Before (Acc / F1) | After Bersih (Accuracy) | After Bersih (F1-Score) | Status |
| :--- | :---: | :---: | :---: | :---: |
| `LogisticRegression` | 87,29% / 0.8714 | 81,11% | 0.8072 | — |
| **`DecisionTreeClassifier`** | 99,28% / 0.9928 | **96,24%** | **0.9624** | **Model Produksi** |
| `RandomForestClassifier` | 98,82% / 0.9881 | 95,73% | 0.9574 | — |

Model produksi bersih tersimpan permanen di HDFS:
- Regresi: `hdfs://namenode:9000/panganku/models/price_regressor_prod`
- Klasifikasi: `hdfs://namenode:9000/panganku/models/risk_classifier_prod`

---

## Cara Menjalankan Proyek (Windows PowerShell)

### 1. Build & Nyalakan Semua Container
```powershell
docker compose up -d --build
```
Tunggu sekitar 20–30 detik hingga seluruh container berstatus `Up` (`docker ps`).

### 2. Upload Dataset ke HDFS (Hanya Pertama Kali)
```powershell
docker exec namenode-panganku hdfs dfs -mkdir -p /panganku/raw
docker exec namenode-panganku hdfs dfs -put -f /work/data/indonesia_harga_sembako_inflasi_enriched.csv /panganku/raw/
```

### 3. Jalankan Pipeline Training & Audit (Opsional jika Ingin Retraining)
```powershell
docker exec spark-panganku /opt/spark/bin/spark-submit /work/pipeline_panganku.py
docker exec spark-panganku /opt/spark/bin/spark-submit /work/evaluasi_dan_tuning_panganku.py
docker exec spark-panganku /opt/spark/bin/spark-submit /work/pipeline_panganku_clean.py
docker exec spark-panganku /opt/spark/bin/spark-submit /work/predict_panganku.py
```

### 4. Akses Antarmuka Web
- **Web Dashboard PanganKu (Streamlit):** `http://localhost:8501`
- **Hadoop Namenode Web UI:** `http://localhost:9870`

### 5. Mematikan Sistem dengan Aman
Gunakan `stop` agar volume data HDFS dan MongoDB tidak terhapus:
```powershell
docker compose stop
```

---

## Koleksi Database MongoDB (`panganku_db`)

| Koleksi | Isi Data |
| :--- | :--- |
| `risk_tier_summary` | Agregasi jumlah baris serta harga min/rata-rata/maks per Tier 1–4 |
| `model_benchmark` | Hasil evaluasi 6 model sebelum pembersihan *data leakage* |
| `model_benchmark_clean` | Hasil evaluasi 6 model produksi bersih (anti-leakage) |
| `leakage_audit_report` | Daftar audit seluruh kolom (`KEPT` vs `DROPPED`) beserta korelasi harga |
| `feature_importance_clean` | Top 10 fitur fundamental paling berpengaruh pada model produksi |
| `confusion_matrix` | Matriks perbandingan *actual tier* vs *predicted tier* |
| `shopping_recommendations` | Sampel hasil simulasi prediksi beserta saran belanja rumah tangga |

---

## Rencana Pengembangan Berikutnya (Tahap 2)

- [ ] Integrasi **Gemini API** di Tab 5 Dashboard untuk menghasilkan rekomendasi resep masakan hemat dan alternatif bahan substitusi otomatis saat komoditas masuk kategori **Tier 3 / Tier 4**.