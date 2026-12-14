# Dokumentasi Lengkap Proyek **PanganKu**
## Platform Big Data, Machine Learning Anti-Leakage, & Aplikasi Web Analitik Harga Sembako Indonesia

Dokumen ini menjelaskan secara lengkap, rinci, namun mudah dipahami mengenai konsep **Big Data**, proses **Data Cleaning & Audit Data Leakage**, potongan kode serta perbandingan **6 model Machine Learning yang diuji**, alasan **pemilihan model pemenang**, hingga integrasinya ke **aplikasi web PanganKu (Next.js + MongoDB)**.

---

## 1. Gambaran Umum Proyek

**PanganKu** adalah sistem analitik harga sembako dan asisten belanja cerdas untuk rumah tangga di Indonesia. Sistem ini memecahkan dua masalah nyata di lapangan:

1. **Prediksi Harga Eceran (`Regresi`):** Memperkirakan harga eceran komoditas pangan dalam Rupiah (`current_retail_price_idr`) berdasarkan kondisi fundamental pasar (harga bulan lalu, jenis komoditas, provinsi, lama stok pedagang, biaya logistik, tekanan pasokan, cuaca, dan intervensi pasar).
2. **Deteksi Dini Risiko Lonjakan Inflasi (`Klasifikasi`):** Mengelompokkan setiap kondisi komoditas ke dalam 4 tingkat risiko (*Tier 1* s.d. *Tier 4* pada kolom `inflation_spike_risk_tier`) agar ibu rumah tangga tahu kapan waktu tepat untuk menyetok dan kapan harus berhemat atau mencari bahan substitusi.

### Ringkasan Dataset (`indonesia_harga_sembako_inflasi_enriched.csv`)
- **Total Observasi Valid:** `10.000` baris data lintas **38 provinsi**, **12 komoditas pokok**, dan **4 tipe pasar**.
- **Pembagian Data Latih & Uji (`80:20`, `seed=42`):**
  - Data Latih (*Training*): `8.057` baris (~80%)
  - Data Uji (*Testing*): `1.943` baris (~20%)
- **Statistik Harga Eceran:** Minimum **Rp 12.600** · Rata-rata **Rp 38.995** · Maksimum **Rp 155.000**

| Tier Risiko Inflasi (`inflation_spike_risk_tier`) | Jumlah Data | Proporsi | Rata-rata Harga | Makna Bagi Konsumen |
| :--- | :---: | :---: | :---: | :--- |
| **Tier 1 — Stable Baseline** | 2.641 | 26,41% | Rp 32.635 | Harga stabil, momen tepat belanja rutin / stok |
| **Tier 2 — Moderate Price Drift** | 2.664 | 26,64% | Rp 34.322 | Fluktuasi ringan, aman dibeli sambil pantau tren |
| **Tier 3 — High Supply Strain** | 3.153 | 31,53% | Rp 41.213 | Tekanan pasokan tinggi, beli secukupnya & bandingkan pasar |
| **Tier 4 — Severe Inflationary Spike** | 1.542 | 15,42% | Rp 53.428 | Lonjakan kritis, kurangi porsi atau cari substitusi hemat |

---

## 2. Konsep Big Data yang Digunakan

Meskipun dataset prototipe saat ini berukuran 10.000 baris agar ringan dijalankan di laptop, **arsitektur PanganKu dirancang menggunakan pola Big Data Lakehouse/Serving skala industri** yang siap diskalakan hingga jutaan atau ratusan juta baris data harga nasional tanpa mengubah struktur kode.

```mermaid
flowchart LR
    A["Dataset CSV\n(10.000 baris, 38 Provinsi)"] -->|Upload| B["Storage Layer\nHadoop HDFS\n(namenode + datanode)"]
    B -->|Distributed Read| C["Processing & ML Layer\nApache Spark / PySpark MLlib\n(Cleaning, Audit Leakage, Training, Inferensi)"]
    C -->|Simpan Model Final| B
    C -->|Write Hasil Agregasi & Evaluasi| D["Serving Layer\nMongoDB 7.0\n(panganku_db)"]
    D -->|REST API JSON| E["Presentation Layer\nNext.js App Router + Recharts\n& Streamlit Dashboard"]
```

### Mengapa Menggunakan Arsitektur Ini?

1. **Storage Layer — Hadoop HDFS (`namenode-panganku` & `datanode-panganku`)**
   - **Konsep:** *Distributed File System* yang menyimpan data mentah (`/panganku/raw/`) sekaligus model Machine Learning terlatih (`/panganku/models/price_regressor_prod` & `risk_classifier_prod`).
   - **Manfaat:** Data dan model tersimpan terpusat dan terdistribusi. Jika di masa depan data pasar seluruh Indonesia bertambah menjadi ratusan gigabyte per tahun, HDFS tinggal menambah node `datanode` secara horizontal (*horizontal scaling*).

2. **Processing & ML Layer — Apache Spark / PySpark MLlib (`spark-panganku`)**
   - **Konsep:** *In-memory distributed computing* untuk ETL, *data cleaning*, *feature engineering*, pelatihan 6 model ML secara paralel, dan inferensi massal.
   - **Manfaat:** Berbeda dengan `pandas`/`scikit-learn` yang terbatas memori satu komputer, `PySpark MLlib` menggunakan `Pipeline` terdistribusi (`StringIndexer` → `OneHotEncoder` → `VectorAssembler` → `Model`) sehingga kode yang sama bisa berjalan di 1 laptop maupun di cluster 100 server. Selain itu, perintah `train_df.cache()` dan `test_df.cache()` di kode menjaga data tetap di RAM agar benchmarking 6 model berjalan sangat cepat.

3. **Serving Layer — MongoDB 7.0 (`mongodb-panganku`, port `27019`)**
   - **Konsep:** *Separation of Concerns (Decoupling)* antara mesin analitik berat (*Batch/ML Engine*) dengan database penyaji cepat (*NoSQL Serving Layer*).
   - **Manfaat:** Aplikasi web **tidak perlu** memanggil Spark atau membaca ulang ribuan baris HDFS setiap kali pengguna membuka halaman. Spark cukup melakukan perhitungan berat di belakang layar lalu menyimpan hasilnya dalam bentuk dokumen JSON yang siap santap di MongoDB (`risk_tier_summary`, `model_benchmark_clean`, `feature_importance_clean`, `leakage_audit_report`, `confusion_matrix`, `province_commodity_predictions`, `sample_predictions`, `shopping_recommendations`). Hasilnya, respons halaman web hanya butuh hitungan milidetik.

4. **Presentation Layer — Next.js Web App (`panganku-web`) & Streamlit (`dashboard_panganku.py`)**
   - **Konsep:** Antarmuka konsumen & auditor yang terpisah dari mesin ML.
   - **Manfaat:** Web **Next.js + Tailwind CSS + Recharts** menyajikan dashboard interaktif yang ramah ibu rumah tangga (Peta Choropleth 38 Provinsi, Kalkulator Keranjang Belanja, Saran Menu Hemat / Gemini AI) sekaligus halaman transparansi **Audit Model ML** bagi pengguna teknis.

---

## 3. Tujuan Data Cleaning & Audit Data Leakage

Dalam proyek Machine Learning nyata, **kualitas data jauh lebih penting daripada sekadar algoritma rumit**. Di proyek PanganKu, pembersihan data dilakukan dalam **dua lapisan penting**:

### Lapisan 1: Data Cleaning Dasar (Integritas & Tipe Data)
Dilakukan di `pipeline_panganku_clean.py` (baris 108–174):
- **Menghapus baris tanpa label target (`dropna`):** Baris yang kosong pada `current_retail_price_idr` atau `inflation_spike_risk_tier` dibuang agar tidak merusak proses pembelajaran supervised learning.
- **Standarisasi tipe data:** Seluruh kolom numerik di-`cast` ke `DoubleType` dan target klasifikasi ke `StringType` agar konsisten di PySpark MLlib.
- **Imputasi nilai kosong (*missing value handling*):** Nilai kosong pada kolom fitur numerik diisi `0.0` (`fillna(0.0)`) dan pada kolom kategori diisi `"UNKNOWN"` (`fillna("UNKNOWN")`) agar pipeline tidak crash saat memproses data baru.
- **Seleksi kardinalitas teks:** Kolom teks unik per baris seperti ID (`commodity_record_id`, 10.000 nilai unik), tanggal (`observation_date`), dan teks penjelasan panjang (`cot_food_inflation_rationale`) dilewati (`SKIPPED`) karena tidak bersifat kategorikal dan hanya akan menimbulkan *overfitting*.

### Lapisan 2: Audit & Pembersihan Data Leakage (Anti-"Menyontek")

> **Analogi Sederhana:** Bayangkan seorang siswa sedang ujian matematika, tetapi di lembar soalnya secara tidak sengaja tercetak rumus turunan langsung dari kunci jawaban. Nilainya akan **100 sempurna** saat latihan, tetapi saat menghadapi soal ujian sungguhan di dunia nyata, ia akan gagal total. Itulah **Data Leakage (Kebocoran Data)**.

Pada percobaan pertama (`evaluasi_dan_tuning_panganku.py`), `LinearRegression` mencetak error yang **terlalu sempurna dan tidak masuk akal**: **RMSE = Rp 1,06** dengan **R² = 1,0000**! Setelah diaudit di `pipeline_panganku_clean.py` (baris 29–50 dan 125–170), ditemukan bahwa beberapa kolom sebenarnya dihitung **sesudah harga pasar saat ini diketahui (*post-hoc*)**:

```python
# Lokasi: pipeline_panganku_clean.py (baris 29–50)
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
```

#### Daftar Lengkap 4 Kolom `DROPPED` (Dibuang karena Data Leakage)

| Nama Kolom | Tipe | Korelasi dgn Harga | Mengapa Harus Dibuang? |
| :--- | :--- | :---: | :--- |
| `price_volatility_mom_pct` | double | `+0.3272` | Dihitung dari perbandingan harga bulan ini terhadap harga bulan lalu (`(harga_sekarang - bulan_lalu) / bulan_lalu`). Artinya membocorkan langsung target harga! |
| `price_spread_vs_national_median_idr` | double | `+0.2826` | Selisih antara harga sekarang dengan median nasional. Jika diketahui selisihnya, harga target langsung tertebak secara matematis. |
| `food_affordability_burden_score` | double | `+0.3157` | Skor beban keterjangkauan yang baru bisa dihitung **setelah** harga eceran aktual terjadi (*post-hoc*). |
| `confidence_score` | double | `+0.1768` | Skor keyakinan evaluasi *post-hoc* yang tidak tersedia sebelum transaksi pasar terjadi. |

Selain membuang 4 kolom di atas, pada **Model Klasifikasi Bersih** (`pipeline_panganku_clean.py` baris 242–243), kolom harga aktual `current_retail_price_idr` juga **tidak dimasukkan sebagai fitur input**, sehingga model klasifikasi benar-benar mampu memprediksi tingkat risiko inflasi **sebelum harga pasar terbentuk**.

#### Daftar 17 Kolom Fundamental yang Dipertahankan (`KEPT`)
- **8 Fitur Numerik Fundamental:** `previous_month_baseline_price_idr` (korelasi `+0.9773`), `trader_stock_holding_days` (`-0.5368`), `supply_pressure_index` (`+0.4438`), `freight_cost_share_pct` (`-0.2575`), `market_intervention_effectiveness_score` (`-0.2547`), `market_daily_inflow_volume_tons` (`-0.0482`), `distance_to_production_hub_km` (`+0.0216`), `logistics_freight_cost_per_kg_idr` (`+0.0211`).
- **9 Fitur Kategori Fundamental:** `province` (38 unik), `commodity_name` (12 unik), `primary_inflation_driver` (6 unik), `commodity_category` (5 unik), `market_type` (4 unik), `weather_shock_severity` (4 unik), `consumer_purchasing_intensity` (4 unik), `government_market_intervention` (4 unik), `unit_measurement` (2 unik).

---

## 4. Bagian Codingan Model yang Diuji & Alasan Pemilihan Pemenang

Seluruh 6 model (3 Regresi + 3 Klasifikasi) diuji secara adil menggunakan **pipeline fitur yang identik** dan **split data yang sama persis (`80/20`, `seed=42`)** di dalam file [pipeline_panganku_clean.py](file:///c:/Users/prati/Desktop/panganku-bigdata/pipeline_panganku_clean.py) (versi bersih/produksi) dan [evaluasi_dan_tuning_panganku.py](file:///c:/Users/prati/Desktop/panganku-bigdata/evaluasi_dan_tuning_panganku.py) (versi sebelum pembersihan leakage).

### A. Tahap Feature Engineering Bersama (`build_feature_stages`)
Sebelum masuk ke algoritma mana pun, seluruh data kategori diubah menjadi angka biner (*One-Hot Encoding*) lalu digabungkan bersama fitur numerik menjadi satu vektor `features`:

```python
# Lokasi: pipeline_panganku_clean.py (baris 76–92)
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
```

---

### B. Tugas 1: Pengujian 3 Model Regresi (Prediksi Harga Eceran)

#### Potongan Codingan Uji 3 Model & Pemilihan Pemenang
```python
# Lokasi: pipeline_panganku_clean.py (baris 190–236)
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

eval_rmse = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="rmse")
eval_mae  = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="mae")
eval_r2   = RegressionEvaluator(labelCol=TARGET_REG, predictionCol="predicted_price_idr", metricName="r2")

for name, algo in reg_candidates:
    pipeline = Pipeline(stages=build_feature_stages(clean_num_cols, clean_cat_cols) + [algo])
    model = pipeline.fit(train_df)
    preds = model.transform(test_df)

    rmse = float(eval_rmse.evaluate(preds))
    mae  = float(eval_mae.evaluate(preds))
    r2   = float(eval_r2.evaluate(preds))

    # Kriteria pemenang: RMSE terkecil (paling tahan terhadap kesalahan prediksi besar)
    if rmse < best_reg_rmse:
        best_reg_rmse, best_reg_name, best_reg_model = rmse, name, model
```

#### Tabel Hasil Perbandingan Regresi (Before vs After Pembersihan Leakage)

| Algoritma | Before Leakage (RMSE / R²) | After Bersih — **RMSE** | After Bersih — **MAE** | After Bersih — **R²** | Status |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `LinearRegression` | Rp 1,06 / 1,0000 *(semu)* | Rp 3.697,99 | Rp 2.249,12 | 0,9858 | Kalah |
| **`RandomForestRegressor`** | Rp 1.534,92 / 0,9975 | **Rp 2.578,92** | Rp 1.334,21 | **0,9931** | **PEMENANG (Produksi)** |
| `GBTRegressor` | Rp 1.823,19 / 0,9965 | Rp 2.724,88 | **Rp 1.241,58** | 0,9923 | Runner-up |

#### Mengapa `RandomForestRegressor` Dipilih Jadi Pemenang Regresi?
1. **RMSE Terendah (`Rp 2.578,92`) dan R² Tertinggi (`0,9931`):** Dalam prediksi harga sembako (yang rentangnya lebar dari Rp 12.600 hingga Rp 155.000), metrik **RMSE** sangat krusial karena memberi penalti lebih berat terhadap kesalahan prediksi yang ekstrem (*outlier*). `RandomForestRegressor` berhasil menekan RMSE terendah dibanding semua kandidat dan menjelaskan **99,31%** variasi harga pasar.
2. **Jauh Lebih Unggul dari `LinearRegression`:** Harga pangan tidak bergerak secara garis lurus sederhana — kombinasi *Daging Sapi* + *Banjir Sentra* + *Tekanan Pasokan* membentuk pola non-linear. Karena itu, setelah leakage dihapus, error `LinearRegression` melonjak ke Rp 3.697,99 sedangkan `RandomForestRegressor` tetap tajam di Rp 2.578,92.
3. **Lebih Stabil daripada `GBTRegressor`:** Meskipun MAE `GBTRegressor` sedikit lebih rendah (Rp 1.241 vs Rp 1.334), RMSE-nya lebih besar (`Rp 2.724,88` vs `Rp 2.578,92`). Artinya `GBTRegressor` sesekali membuat prediksi meleset jauh pada kasus lonjakan ekstrem, sedangkan `RandomForestRegressor` (rata-rata dari `100` pohon keputusan independen dengan teknik *bagging*) jauh lebih stabil dan tahan *overfitting*.

---

### C. Tugas 2: Pengujian 3 Model Klasifikasi (Risiko Lonjakan Inflasi Tier 1–4)

#### Potongan Codingan Uji 3 Model & Pemilihan Pemenang
```python
# Lokasi: pipeline_panganku_clean.py (baris 244–301)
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

eval_acc  = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="accuracy")
eval_f1   = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="f1")
eval_prec = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="weightedPrecision")
eval_rec  = MulticlassClassificationEvaluator(labelCol="label", predictionCol="prediction_idx", metricName="weightedRecall")

for name, algo in clf_candidates:
    stages = [label_indexer] + build_feature_stages(clean_num_cols, clean_cat_cols) + [algo, label_converter]
    pipeline = Pipeline(stages=stages)
    model = pipeline.fit(train_df)
    preds = model.transform(test_df)

    acc  = float(eval_acc.evaluate(preds))
    f1   = float(eval_f1.evaluate(preds))
    prec = float(eval_prec.evaluate(preds))
    rec  = float(eval_rec.evaluate(preds))

    # Kriteria pemenang: F1-Score tertinggi (seimbang antara Precision & Recall di 4 kelas)
    if f1 > best_clf_f1:
        best_clf_f1, best_clf_name, best_clf_model, best_clf_preds = f1, name, model, preds
```

#### Tabel Hasil Perbandingan Klasifikasi (Before vs After Pembersihan Leakage)

| Algoritma | Before Leakage (Acc / F1) | After Bersih — **Accuracy** | After Bersih — **F1-Score** | Precision / Recall | Status |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `LogisticRegression` | 87,29% / 0,8714 | 81,11% | 0,8072 | 0,8151 / 0,8111 | Kalah |
| **`DecisionTreeClassifier`** | 99,28% / 0,9928 | **96,24%** | **0,9624** | **0,9625 / 0,9624** | **PEMENANG (Produksi)** |
| `RandomForestClassifier` | 98,82% / 0,9881 | 95,73% | 0,9574 | 0,9584 / 0,9573 | Runner-up |

#### Mengapa `DecisionTreeClassifier` Dipilih Jadi Pemenang Klasifikasi?
1. **F1-Score & Akurasi Tertinggi (`96,24%`):** Karena proporsi 4 kelas Tier tidak persis sama (Tier 4 hanya 15,42%, sedangkan Tier 3 sebesar 31,53%), metrik **F1-Score** digunakan sebagai penentu agar model tidak bias ke kelas mayoritas. `DecisionTreeClassifier` mencatat skor terbaik di seluruh metrik (`Accuracy = 96,24%`, `F1 = 0,9624`, `Precision = 0,9625`, `Recall = 0,9624`).
2. **Karakteristik Aturan Risiko Pangan Cocok dengan Pohon Keputusan:** Klasifikasi risiko inflasi secara alami mengikuti aturan ambang batas (*threshold rules*) yang tegas — misalnya kombinasi antara `market_intervention_effectiveness_score`, tingkat `weather_shock_severity`, dan `supply_pressure_index`. Pada `RandomForestClassifier`, pengacakan subset fitur (*feature subsampling*) di tiap percabangan sedikit melunakkan batas aturan tersebut sehingga akurasinya sedikit di bawah pohon tunggal (`95,73%` vs `96,24%`), sedangkan `LogisticRegression` kesulitan karena batas antar Tier 1–4 tidak linear (`81,11%`).
3. **Inferensi Super Cepat & Mudah Dijelaskan:** Sebagai satu pohon terstruktur (`maxDepth=10`), waktu prediksi jauh lebih ringan dibandingkan 100 pohon sekaligus, dan alur keputusannya sangat transparan untuk diaudit.

---

## 5. Interpretasi Faktor Penggerak (Top Feature Importance Bersih)

Hasil ekstraksi `feature_importance_clean` di MongoDB membuktikan bahwa setelah data leakage dibersihkan, model belajar dari **faktor ekonomi lapangan yang masuk akal**:

### Top 5 Penentu Harga Eceran (Model Regresi)
1. **`previous_month_baseline_price_idr` (46,78%):** Harga acuan bulan sebelumnya adalah jangkar terkuat harga pasar bulan ini.
2. **`commodity_name: Daging Sapi Paha Belakang` (19,20%):** Komoditas bernilai tinggi (Rp 120rb–155rb/kg) sangat menentukan level harga dasar.
3. **`commodity_category: Hortikultura Cabai & Bawang` (8,64%):** Kelompok komoditas paling fluktuatif.
4. **`trader_stock_holding_days` (8,25%):** Semakin lama daya simpan/stok pedagang, semakin stabil harga (korelasi negatif `-0.5368`).
5. **`freight_cost_share_pct` (3,85%):** Porsi biaya logistik ikut memengaruhi harga eceran antar provinsi.

### Top 5 Penentu Tingkat Risiko Inflasi (Model Klasifikasi)
1. **`market_intervention_effectiveness_score` (25,80%):** Efektivitas operasi pasar / intervensi pemerintah menjadi penentu utama apakah lonjakan harga berhasil diredam atau masuk Tier 3–4.
2. **`weather_shock_severity: Kondisi Normal Stabil` (8,76%)** & **`Curah Hujan Tinggi Moderat` (7,00%):** Gangguan cuaca di sentra produksi langsung memicu kenaikan tier risiko.
3. **`supply_pressure_index` (6,46%):** Indeks tekanan pasokan di pasar.
4. **`primary_inflation_driver: Normal-Equilibrium` (5,93%)** & **`Ramadhan-Demand-Shock` (4,30%):** Faktor musiman lonjakan permintaan (seperti Ramadhan) vs kondisi seimbang.

---

## 6. Integrasi Aplikasi Web PanganKu (`panganku-web`)

Seluruh hasil komputasi Big Data & ML di MongoDB disajikan ke pengguna akhir melalui aplikasi web **Next.js (App Router, TypeScript, Tailwind CSS, Recharts)** di subfolder `panganku-web/`:

| Halaman Web | Route | Sumber Koleksi MongoDB | Fungsi Utama |
| :--- | :--- | :--- | :--- |
| **Beranda** | `/` | `risk_tier_summary`, `model_benchmark_clean`, `sample_predictions`, `province_commodity_predictions` | 4 Kartu KPI, **Peta Choropleth 38 Provinsi** (hasil inferensi penuh 10.000 observasi model HDFS), Grafik Donat & Batang harga per Tier, serta Panel Peringatan Lonjakan Tinggi. |
| **Asisten Belanja & Keranjang** | `/belanja` | `shopping_recommendations`, `sample_predictions` | Pencarian & filter komoditas/provinsi/Tier 1–4, **Kalkulator Keranjang Interaktif** real-time dengan target anggaran, serta **Saran Menu Hemat** (`/api/recipe-suggestion` siap Gemini AI + fallback aturan pintar). |
| **Evaluasi & Audit ML** | `/audit-ml` | `model_benchmark`, `model_benchmark_clean`, `feature_importance_clean`, `confusion_matrix`, `leakage_audit_report` | Grafik perbandingan **Before vs After Leakage** (RMSE & F1-Score), Horizontal Bar **Top 10 Feature Importance**, Heatmap 4×4 **Confusion Matrix**, dan Tabel Audit Kolom (`KEPT` / `DROPPED` / `SKIPPED`). |

---

## 7. Ringkasan Tanya-Jawab Singkat (Untuk Presentasi / Sidang)

1. **T: Kenapa RMSE setelah data cleaning malah naik dari Rp 1,06 menjadi Rp 2.578,92? Bukannya makin jelek?**
   - **J:** Justru itu keberhasilan audit! RMSE Rp 1,06 pada `LinearRegression` adalah **akurasi semu** karena kebocoran data (*data leakage*) dari kolom `price_volatility_mom_pct` dan `price_spread_vs_national_median_idr` yang mengandung harga target. Setelah dibuang, `RandomForestRegressor` menghasilkan RMSE **Rp 2.578,92 (MAE Rp 1.334, R² = 99,31%)** — angka yang realistis, jujur, dan benar-benar bisa dipakai untuk memprediksi harga masa depan.

2. **T: Kenapa `DecisionTreeClassifier` bisa menang mengalahkan `RandomForestClassifier`?**
   - **J:** Karena penentuan Tier Risiko 1–4 memiliki pola batas (*threshold*) yang tegas dari kombinasi efektivitas intervensi pasar, cuaca, dan indeks tekanan pasokan. Satu pohon kedalaman 10 menangkap batas tersebut lebih tajam (`F1 = 0,9624`) dibanding Random Forest (`F1 = 0,9574`) yang mengacak subset fitur di tiap cabang, sekaligus lebih cepat saat inferensi.

3. **T: Kenapa pakai Hadoop HDFS + Apache Spark + MongoDB padahal datanya 10.000 baris?**
   - **J:** Karena sistem dibangun dengan arsitektur **Big Data yang scalable secara horizontal**. HDFS memisahkan penyimpanan raw & model, Spark MLlib memproses training & inferensi massal secara terdistribusi, dan MongoDB bertindak sebagai *serving layer* agar aplikasi web Next.js merespons cepat tanpa membebani mesin Spark. Jika data berkembang menjadi 10 juta baris harga harian seluruh Indonesia, pipeline yang sama tetap bisa jalan tanpa menulis ulang kode.

4. **T: Apakah Peta Indonesia menampilkan data mentah CSV atau hasil prediksi model ML?**
   - **J:** Menampilkan **hasil prediksi penuh model produksi HDFS** (`price_regressor_prod` & `risk_classifier_prod`) yang dijalankan lewat PySpark pada seluruh 10.000 baris lalu diagregasi ke koleksi MongoDB `province_commodity_predictions` (`454` kombinasi provinsi × komoditas di 38 provinsi).
