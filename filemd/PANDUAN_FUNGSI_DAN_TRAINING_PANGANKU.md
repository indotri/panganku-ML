# Panduan Fungsi Penting & Bedah Kode Data Training — Proyek **PanganKu**

Dokumen ini disusun sebagai **peta baca kode yang mudah dipahami** untuk mengetahui **bagian kodingan mana yang berperan penting** di seluruh proyek PanganKu — khususnya pada tahap **Data Cleaning, Feature Engineering, dan Data Training (PySpark MLlib)**, hingga penyajiannya ke **MongoDB dan Web Next.js**.

---

## 1. Peta Cepat File Proyek (Mana Mengurus Apa?)

| File | Peran Utama |
| :--- | :--- |
| `pipeline_panganku.py` | Pipeline training awal (prototipe baseline) untuk melatih 1 model Regresi & 1 model Klasifikasi + menyimpan `risk_tier_summary` & `sample_predictions` (100 baris). |
| `evaluasi_dan_tuning_panganku.py` | EDA (statistik harga & distribusi Tier), benchmark 6 model **sebelum** pembersihan *data leakage* (`model_benchmark`), dan pembuatan `confusion_matrix`. |
| **`pipeline_panganku_clean.py`** | **FILE TRAINING UTAMA (PRODUKSI):** Audit *data leakage*, *data cleaning*, pelatihan & perbandingan 6 model bersih, pemilihan pemenang, ekstraksi *feature importance*, lalu simpan model final ke **HDFS** & laporan ke **MongoDB**. |
| `predict_panganku.py` | Memuat model terlatih dari HDFS (`PipelineModel.load`) tanpa training ulang untuk simulasi prediksi & rekomendasi belanja. |
| `dashboard_panganku.py` | Dashboard Streamlit (port `8501`) termasuk simulasi *What-If* live inference langsung ke PySpark HDFS. |
| `panganku-web/src/lib/mongodb.ts` | Koneksi *singleton* dari Next.js ke MongoDB (`localhost:27019`, database `panganku_db`). |
| `panganku-web/src/app/api/*` | Backend REST API Next.js (`overview`, `scenario-catalog`, `recommendations`, `ml-audit`, `ingredients`, `ai-recipe`, `recipe-suggestion`). |

---

## 2. Bedah Kode Data Training (Tahap demi Tahap)

Fokus utama training produksi ada di file **[pipeline_panganku_clean.py](file:///c:/Users/prati/Desktop/panganku-bigdata/pipeline_panganku_clean.py)**. Berikut urutan lengkap dari membaca data mentah hingga model selesai dilatih dan disimpan:

```mermaid
flowchart TD
    A["1. Baca CSV dari HDFS\n(spark.read.csv)"] --> B["2. Data Cleaning & Audit Leakage\n(dropna, cast, is_leakage_column, fillna)"]
    B --> C["3. Split 80% Train / 20% Test\n(randomSplit + cache)"]
    C --> D["4. Feature Engineering\n(build_feature_stages: StringIndexer → OHE → VectorAssembler)"]
    D --> E["5. Training & Uji 3 Model Regresi\n(pipeline.fit → transform → evaluate RMSE/MAE/R²)"]
    D --> F["6. Training & Uji 3 Model Klasifikasi\n(pipeline.fit → transform → evaluate Acc/F1)"]
    E --> G["7. Simpan Model Pemenang ke HDFS\n& Metrik/Audit ke MongoDB"]
    F --> G
```

---

### Langkah 1 — Membaca Dataset dari Hadoop HDFS
**Lokasi:** `pipeline_panganku_clean.py` (baris **100–111**)

```python
spark = (
    SparkSession.builder
    .appName("PanganKu-Clean-Production-Pipeline")
    .config("spark.hadoop.fs.defaultFS", "hdfs://namenode:9000")
    .getOrCreate()
)

df = spark.read.csv(HDFS_INPUT_PATH, header=True, inferSchema=True)
df_clean = df.dropna(subset=[TARGET_REG, TARGET_CLF])
df_clean = df_clean.withColumn(TARGET_REG, F.col(TARGET_REG).cast(DoubleType()))
df_clean = df_clean.withColumn(f"{TARGET_CLF}_str", F.col(TARGET_CLF).cast(StringType()))
```

**Penjelasan mudah:**
- `SparkSession` menghubungkan Python ke penyimpanan terdistribusi **Hadoop HDFS** (`hdfs://namenode:9000`).
- `spark.read.csv(..., inferSchema=True)` membaca 10.000 baris dataset sekaligus menebak otomatis mana kolom angka dan mana kolom teks.
- `dropna(subset=[TARGET_REG, TARGET_CLF])` membuang baris yang tidak punya label harga atau label risiko, karena model *supervised learning* tidak bisa belajar tanpa jawaban target.

---

### Langkah 2 — Fungsi Audit & Pembersihan Data Leakage (`is_leakage_column`)
**Lokasi:** `pipeline_panganku_clean.py` (baris **29–50** & **125–174**)

```python
# Daftar kata kunci kolom "bocoran" (baru diketahui SETELAH harga terjadi)
LEAKAGE_SUBSTRINGS = (
    "spread", "volatility", "mom_pct", "yoy_pct", "national_median",
    "price_change", "price_diff", "confidence", "burden",
    "risk_score", "inflation_score", "spike", "tier",
)

def is_leakage_column(col_name: str) -> bool:
    low = col_name.lower()
    if low in {"id", "record_id", "row_id"}:
        return True
    return any(key in low for key in LEAKAGE_SUBSTRINGS)
```

Lalu di dalam loop audit (`baris 125–174`):
```python
for field in df_clean.schema.fields:
    cname = field.name
    if isinstance(field.dataType, numeric_types):
        df_clean = df_clean.withColumn(cname, F.col(cname).cast(DoubleType()))
        c = df_clean.stat.corr(cname, TARGET_REG)  # Hitung korelasi ke harga

        if is_leakage_column(cname):
            status = "DROPPED (LEAKAGE/POST-HOC)"  # Dibuang!
        else:
            status = "KEPT (NUMERIK FUNDAMENTAL)"
            clean_num_cols.append(cname)

    elif isinstance(field.dataType, StringType):
        nunique = df_clean.select(cname).distinct().count()
        if 2 <= nunique <= 100:
            clean_cat_cols.append(cname)  # Dipakai sebagai kategori (provinsi, komoditas, cuaca, dll.)

# Imputasi nilai kosong agar pipeline tidak error
df_clean = df_clean.fillna(0.0, subset=clean_num_cols)
df_clean = df_clean.fillna("UNKNOWN", subset=clean_cat_cols)
```

**Penjelasan mudah:**
- Fungsi ini menyaring 24 kolom dataset: **4 kolom bocoran dibuang (`DROPPED`)**, **3 kolom ID/tanggal/teks panjang dilewati (`SKIPPED`)**, dan hanya **17 kolom fundamental lapangan (`KEPT`)** yang boleh masuk ke training.
- Nilai kosong pada angka diganti `0.0` dan pada teks kategori diganti `"UNKNOWN"` agar training berjalan mulus.

---

### Langkah 3 — Membagi Data Latih (80%) & Data Uji (20%)
**Lokasi:** `pipeline_panganku_clean.py` (baris **182–184**)

```python
train_df, test_df = df_clean.randomSplit([0.8, 0.2], seed=42)
train_df.cache()
test_df.cache()
```

**Penjelasan mudah:**
- `randomSplit([0.8, 0.2], seed=42)` membagi 10.000 baris menjadi **8.057 baris data latih (`train_df`)** dan **1.943 baris data uji (`test_df`)**.
- `seed=42` memastikan pembagian data **selalu sama persis** setiap kali skrip dijalankan, sehingga perbandingan antara 6 model dan perbandingan *Before vs After Leakage* benar-benar adil.
- `.cache()` menyimpan kedua tabel ke RAM Spark supaya saat melatih 6 model berurutan, Spark tidak perlu membaca ulang file dari disk HDFS berkali-kali.

---

### Langkah 4 — Fungsi Preprocessing Fitur (`build_feature_stages`)
**Lokasi:** `pipeline_panganku_clean.py` (baris **76–92**)

```python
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

**Penjelasan mudah (Mengapa 3 tahap ini wajib di PySpark MLlib?):**
Komputer/model ML tidak bisa menghitung huruf seperti `"Jawa Timur"` atau `"Beras Medium"`. Jadi fungsi ini mengubahnya otomatis:
1. **`StringIndexer`**: Mengubah teks kategori menjadi angka indeks (`"Beras Medium"` → `0`, `"Cabai Rawit"` → `1`, dst.).
2. **`OneHotEncoder`**: Mengubah indeks menjadi vektor biner `0/1` supaya model tidak salah mengira bahwa `Provinsi 5` lebih besar nilainya dari `Provinsi 1`.
3. **`VectorAssembler`**: Menggabungkan seluruh kolom angka + hasil *One-Hot Encoding* menjadi **1 kolom vektor tunggal bernama `features`** yang siap dibaca algoritma ML.

---

### Langkah 5 — Inti Proses Training Model Regresi (Prediksi Harga Rupiah)
**Lokasi:** `pipeline_panganku_clean.py` (baris **190–236**)

```python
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

for name, algo in reg_candidates:
    pipeline = Pipeline(stages=build_feature_stages(clean_num_cols, clean_cat_cols) + [algo])
    model = pipeline.fit(train_df)     # <--- PROSES TRAINING (BELAJAR DARI 8.057 DATA)
    preds = model.transform(test_df)   # <--- PROSES TESTING (MENEBAK 1.943 DATA UJI)

    rmse = float(eval_rmse.evaluate(preds))
    mae  = float(eval_mae.evaluate(preds))
    r2   = float(eval_r2.evaluate(preds))

    if rmse < best_reg_rmse:           # <--- OTOMATIS PILIH PEMENANG (RMSE TERKECIL)
        best_reg_rmse, best_reg_name, best_reg_model = rmse, name, model
```

**Penjelasan mudah per baris kunci:**
- `Pipeline(stages=...)`: Membungkus preprocessing + algoritma menjadi 1 paket utuh. Keuntungannya, saat nanti dipakai memprediksi data baru, kita tidak perlu mengulang *One-Hot Encoding* secara manual!
- **`pipeline.fit(train_df)`**: **Inilah baris training sesungguhnya** — algoritma mempelajari pola hubungan fitur terhadap harga eceran dari 8.057 baris data latih.
- **`model.transform(test_df)`**: Model yang sudah belajar diuji menebak harga pada 1.943 baris data uji yang belum pernah ia lihat.
- `eval_rmse.evaluate(preds)`: Menghitung rata-rata selisih tebakan vs harga asli. Pemenangnya adalah **`RandomForestRegressor`** (RMSE terendah **Rp 2.578,92**, MAE **Rp 1.334,21**, R² **0,9931**).

---

### Langkah 6 — Inti Proses Training Model Klasifikasi (Prediksi Tier 1–4)
**Lokasi:** `pipeline_panganku_clean.py` (baris **244–301**)

```python
# Ubah label teks "Tier 1..4" menjadi angka label (0, 1, 2, 3)
label_indexer = StringIndexer(
    inputCol=f"{TARGET_CLF}_str", outputCol="label", handleInvalid="keep"
).fit(df_clean)

# Kembalikan hasil prediksi angka (0..3) menjadi teks "Tier 1..4"
label_converter = IndexToString(
    inputCol="prediction_idx", outputCol="predicted_risk_tier", labels=label_indexer.labels
)

clf_candidates = [
    ("LogisticRegression", LogisticRegression(featuresCol="features", labelCol="label", predictionCol="prediction_idx", maxIter=50, regParam=0.1)),
    ("DecisionTreeClassifier", DecisionTreeClassifier(featuresCol="features", labelCol="label", predictionCol="prediction_idx", maxDepth=10, seed=42)),
    ("RandomForestClassifier", RandomForestClassifier(featuresCol="features", labelCol="label", predictionCol="prediction_idx", numTrees=100, maxDepth=10, seed=42)),
]

for name, algo in clf_candidates:
    stages = [label_indexer] + build_feature_stages(clean_num_cols, clean_cat_cols) + [algo, label_converter]
    pipeline = Pipeline(stages=stages)
    model = pipeline.fit(train_df)     # <--- TRAINING KLASIFIKASI
    preds = model.transform(test_df)   # <--- TESTING KLASIFIKASI

    acc = float(eval_acc.evaluate(preds))
    f1  = float(eval_f1.evaluate(preds))

    if f1 > best_clf_f1:               # <--- OTOMATIS PILIH PEMENANG (F1-SCORE TERTINGGI)
        best_clf_f1, best_clf_name, best_clf_model, best_clf_preds = f1, name, model, preds
```

**Catatan penting di sini:**
- Perhatikan pada klasifikasi bersih, kolom harga aktual `current_retail_price_idr` **sengaja tidak dimasukkan** ke fitur input, sehingga model benar-benar memprediksi tingkat risiko inflasi **sebelum harga pasar terjadi**.
- Pemenangnya adalah **`DecisionTreeClassifier`** (F1-Score **0,9624**, Akurasi **96,24%**).

---

### Langkah 7 — Fungsi Pembaca Fitur Paling Berpengaruh (`extract_feature_importances`)
**Lokasi:** `pipeline_panganku_clean.py` (baris **53–73**)

```python
def extract_feature_importances(tree_model_stage, transformed_df, top_n=10):
    importances = tree_model_stage.featureImportances.toArray()
    meta = transformed_df.schema["features"].metadata
    attrs = meta.get("ml_attr", {}).get("attrs", {})

    idx_to_name = {}
    for attr_type in ["numeric", "binary", "nominal"]:
        for item in attrs.get(attr_type, []):
            idx_to_name[item["idx"]] = item["name"]
    ...
```

**Penjelasan mudah:**
- Secara bawaan, Spark hanya mengeluarkan skor kepentingan berupa nomor indeks vektor (misal `feature_0 = 0.4678`).
- Fungsi ini membaca metadata dari `VectorAssembler` lalu menerjemahkannya kembali menjadi nama fitur asli yang bisa dibaca manusia (misal `previous_month_baseline_price_idr = 46,78%` dan `market_intervention_effectiveness_score = 25,80%`), lalu ditampilkan pada grafik **Top 10 Feature Importance** di halaman `/audit-ml`.

---

### Langkah 8 — Menyimpan Model Final ke HDFS & Laporan ke MongoDB
**Lokasi:** `pipeline_panganku_clean.py` (baris **343–366**)

```python
# Simpan model pemenang permanen ke Hadoop HDFS
best_reg_model.write().overwrite().save(HDFS_PROD_REG_PATH)
best_clf_model.write().overwrite().save(HDFS_PROD_CLF_PATH)

# Simpan laporan audit, benchmark, & feature importance ke MongoDB
db["leakage_audit_report"].insert_many(...)
db["model_benchmark_clean"].insert_many(...)
db["feature_importance_clean"].insert_many(...)
```

**Penjelasan mudah:**
- Karena model sudah disimpan ke HDFS (`price_regressor_prod` & `risk_classifier_prod`), saat sistem berjalan atau saat memprediksi 10.000 baris / 768 skenario pasar, kita **tidak perlu training ulang** — cukup muat model dengan `PipelineModel.load(...)`!

---

## 3. Fungsi Penting Lainnya (Inferensi & Aplikasi Web)

### A. Tahap Inferensi & Saran Belanja (PySpark)
| Fungsi / Baris | File & Baris | Cara Kerja Singkat |
| :--- | :--- | :--- |
| `PipelineModel.load(...)` | `predict_panganku.py:64-65` & `dashboard_panganku.py:49-50` | Memuat langsung model produksi dari HDFS untuk melakukan prediksi harga & risiko tanpa training ulang. |
| `buat_saran_belanja(tier_text)` | `dashboard_panganku.py:75-84` & `panganku-web/src/lib/format.ts` | Menerjemahkan kelas risiko (`Tier 1`–`Tier 4`) menjadi saran belanja praktis dalam bahasa ibu rumah tangga. |
| `sanitize_record(record)` | `pipeline_panganku.py:28-38` | Mengubah tipe data `Decimal` dan `datetime` dari Spark ke `float` / `ISO string` agar tidak error saat disimpan ke MongoDB. |

### B. Tahap Penyajian Web & AI (Next.js di `panganku-web/`)
| Fungsi / Endpoint | File | Cara Kerja Singkat |
| :--- | :--- | :--- |
| `getDatabase()` | `panganku-web/src/lib/mongodb.ts` | Pola *singleton* koneksi MongoDB yang aman untuk development & otomatis mencoba ulang bila container Docker baru menyala. |
| `GET /api/overview` | `src/app/api/overview/route.ts` | Mengambil ringkasan 10.000 data (`risk_tier_summary`), pemenang model bersih (`model_benchmark_clean`), dan agregasi peta 38 provinsi (`province_commodity_predictions`). |
| `GET /api/scenario-catalog` | `src/app/api/scenario-catalog/route.ts` | Menghubungkan 5 dropdown skenario (*Provinsi, Tipe Pasar, Cuaca, Permintaan, Intervensi*) ke 768 hasil inferensi model HDFS (`market_scenario_predictions`) dalam milidetik. |
| `GET/POST/PUT/DELETE /api/ingredients` | `src/app/api/ingredients/route.ts` | CRUD bahan pokok/pelengkap tambahan yang belum ada di dataset 12 komoditas ML (tersimpan di `custom_ingredients`). |
| `POST /api/ai-recipe` | `src/app/api/ai-recipe/route.ts` | Resep AI hibrida (Gemini 2.5 Flash + fallback lokal cerdas) yang memisahkan bahan dari **Model ML Terlatih** dan **API Bahan Pelengkap**, lalu menghitung modal per porsi secara real-time. |
| `GET /api/ml-audit` | `src/app/api/ml-audit/route.ts` | Menarik 5 koleksi audit ML (`model_benchmark`, `model_benchmark_clean`, `feature_importance_clean`, `leakage_audit_report`, `confusion_matrix`). |

---

## 4. Cheat Sheet Cepat Saat Presentasi / Ditanya Penguji

Jika dosen atau penguji bertanya *"Tunjukkan di kode bagian mana proses X dilakukan?"*, langsung buka tabel ini:

| Pertanyaan Penguji | Buka File Ini | Baris | Kata Kunci di Kode |
| :--- | :--- | :---: | :--- |
| Di mana data dibaca dari HDFS? | `pipeline_panganku_clean.py` | 108 | `spark.read.csv(HDFS_INPUT_PATH, ...)` |
| Di mana *data cleaning* & penghapusan *data leakage*? | `pipeline_panganku_clean.py` | 29–50, 125–174 | `is_leakage_column`, `dropna`, `fillna`, `DROPPED` |
| Di mana data dibagi 80% latih & 20% uji? | `pipeline_panganku_clean.py` | 182–184 | `randomSplit([0.8, 0.2], seed=42)` |
| Di mana data teks diubah jadi angka (*encoding*)? | `pipeline_panganku_clean.py` | 76–92 | `build_feature_stages` (`StringIndexer`, `OneHotEncoder`, `VectorAssembler`) |
| **Di mana proses TRAINING model Regresi & pemilihan pemenang?** | `pipeline_panganku_clean.py` | 190–236 | `reg_candidates`, `pipeline.fit(train_df)`, `if rmse < best_reg_rmse` |
| **Di mana proses TRAINING model Klasifikasi & pemilihan pemenang?** | `pipeline_panganku_clean.py` | 244–301 | `clf_candidates`, `pipeline.fit(train_df)`, `if f1 > best_clf_f1` |
| Di mana perhitungan *Feature Importance*? | `pipeline_panganku_clean.py` | 53–73 | `extract_feature_importances` |
| Di mana pembuatan *Confusion Matrix*? | `evaluasi_dan_tuning_panganku.py` | 305–312 | `best_clf_preds.groupBy(..., "predicted_risk_tier").count()` |
| Di mana model disimpan ke HDFS & laporan ke MongoDB? | `pipeline_panganku_clean.py` | 343–366 | `.write().overwrite().save(...)` & `db[...].insert_many(...)` |
