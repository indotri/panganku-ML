# Pitch Deck: **PanganKu**
## Platform Big Data, Machine Learning Anti-Leakage, & Aplikasi Web Analitik Harga Sembako Indonesia

> **Panduan Penggunaan Deck:** Dokumen ini berisi materi lengkap **14 Slide** yang siap dipindahkan ke PowerPoint, Google Slides, atau Canva. Fokus utama materi berada pada **Konsep Pengelolaan Data (Big Data Architecture & Governance)**, **Proses Data Training & Audit Anti-Leakage**, serta **Bedah Lengkap Fitur Aplikasi Web PanganKu**. Setiap slide dilengkapi saran visual dan *Speaker Notes* singkat.

---

## Slide 1 — Cover
**Judul:** **PanganKu**
**Subjudul:** Platform Big Data, Machine Learning Anti-Leakage, & Asisten Belanja Cerdas Harga Sembako Indonesia
**Tagline:** *Dari Data Mentah 38 Provinsi ke Keputusan Belanja Harian yang Terukur.*

- **Stack Utama:** Hadoop HDFS · Apache Spark (PySpark MLlib) · MongoDB 7.0 · Next.js App Router · Streamlit
- **Cakupan Data:** 10.000 Observasi · 38 Provinsi · 12 Komoditas Pokok · 4 Tipe Pasar

> **Saran Visual:** Latar minimalis warna *off-white* (`#F7F6F2`) dengan aksen hijau zamrud (`#059669`) dan gelap (`#14171A`), menampilkan siluet Peta Indonesia dan badge arsitektur Big Data di bagian bawah.
> **Speaker Notes:** Perkenalkan PanganKu sebagai solusi *end-to-end* yang menggabungkan rekayasa Big Data skala industri, pelatihan Machine Learning yang jujur (bebas *data leakage*), dan aplikasi web praktis bagi rumah tangga Indonesia.

---

## Slide 2 — Latar Belakang & Masalah
**Judul:** Mengapa Analitik Harga Sembako Butuh Big Data & ML yang Jujur?

1. **Volatilitas Harga Lintas Wilayah:** Harga 12 komoditas pokok di 38 provinsi sangat fluktuatif (rentang **Rp 12.600 – Rp 155.000**) akibat gangguan cuaca, biaya logistik, dan lonjakan permintaan musiman.
2. **Kebingungan Konsumen Rumah Tangga:** Ibu rumah tangga kesulitan menentukan kapan waktu tepat menyetok bahan pangan dan kapan harus beralih ke bahan substitusi hemat.
3. **Jebakan *Data Leakage* pada Model ML Konvensional:** Banyak model prediksi harga terlihat "sempurna" di atas kertas (mis. $R^2 = 1{,}00$), padahal secara tidak sadar "menyontek" kolom turunan harga aktual sehingga gagal saat dipakai memprediksi masa depan.

> **Saran Visual:** 3 kartu masalah sejajar dengan ikon (Peta Harga, Keranjang Belanja, Tanda Peringatan Kebocoran Data).
> **Speaker Notes:** Tekankan bahwa tantangan PanganKu bukan sekadar membuat tampilan web, melainkan memastikan fondasi data dan model ML di belakangnya valid secara ilmiah.

---

## Slide 3 — Solusi & Nilai Utama PanganKu
**Judul:** Satu Ekosistem, Dua Mesin Prediksi & Empat Layanan Web

**Dua Mesin Analitik Inti (PySpark MLlib):**
- **Prediksi Harga Eceran (`Regresi`):** Memperkirakan harga aktual (`current_retail_price_idr`) murni dari faktor fundamental pasar sebelum transaksi terjadi.
- **Deteksi Dini Risiko Inflasi (`Klasifikasi`):** Mengelompokkan kondisi komoditas ke dalam **4 Tingkat Risiko (`Tier 1` s.d. `Tier 4`)** agar konsumen tahu langkah belanja paling aman.

| Tier Risiko Inflasi | Proporsi Data | Rata-rata Harga | Rekomendasi Aksi Konsumen |
| :--- | :---: | :---: | :--- |
| **Tier 1 — Stable Baseline** | 26,41% (2.641) | Rp 32.635 | Harga stabil, momen tepat belanja rutin / stok |
| **Tier 2 — Moderate Price Drift** | 26,64% (2.664) | Rp 34.322 | Fluktuasi ringan, aman dibeli sambil pantau tren |
| **Tier 3 — High Supply Strain** | 31,53% (3.153) | Rp 41.213 | Tekanan pasokan tinggi, beli secukupnya & bandingkan pasar |
| **Tier 4 — Severe Inflationary Spike** | 15,42% (1.542) | Rp 53.428 | Lonjakan kritis, kurangi porsi atau cari substitusi hemat |

> **Speaker Notes:** Jelaskan bagaimana output teknis ML (angka Rupiah dan Tier 1–4) langsung diterjemahkan menjadi panduan aksi nyata bagi konsumen.

---

## Slide 4 — Konsep Pengelolaan Data (Arsitektur Big Data)
**Judul:** Arsitektur Big Data 4 Lapisan (*Lakehouse & Serving Pattern*)

Seluruh sistem dijalankan terisolasi dalam **Docker Compose (`panganku-net`)** dengan pemisahan peran (*Separation of Concerns*):

```mermaid
flowchart LR
    A["Dataset CSV\n10.000 Baris · 38 Provinsi"] -->|Upload| B["1. Storage Layer\nHadoop HDFS\n(namenode + datanode)"]
    B -->|Distributed Read| C["2. Processing & ML Layer\nApache Spark / PySpark MLlib\n(Cleaning, Audit, Training, Inferensi)"]
    C -->|Simpan Model Final| B
    C -->|Write Agregasi & Evaluasi| D["3. Serving Layer\nMongoDB 7.0\n(panganku_db)"]
    D -->|REST API JSON| E["4. Presentation Layer\nNext.js Web App & Streamlit"]
```

- **Storage Layer (Hadoop HDFS — `namenode` & `datanode`):** Menyimpan data mentah (`/panganku/raw/`) dan artefak model produksi (`/panganku/models/`) secara terdistribusi. Siap *horizontal scaling* cukup dengan menambah `datanode`.
- **Processing & ML Layer (Apache Spark 3.5.1):** Komputasi terdistribusi *in-memory* untuk ETL, audit leakage, benchmarking 6 model, dan inferensi massal 10.000 baris.
- **Serving Layer (MongoDB 7.0 — `panganku_db`):** *Decoupling* antara komputasi berat Spark dengan aplikasi web. Web membaca dokumen JSON siap saji dalam hitungan **milidetik** tanpa membebani mesin Spark.
- **Presentation Layer (Next.js 16 & Streamlit):** Menyajikan visualisasi interaktif, asisten resep/belanja, dan audit transparansi ML.

> **Speaker Notes:** Jika ditanya "Kenapa pakai HDFS & Spark untuk 10.000 baris?", jawab: arsitektur ini dirancang *future-proof*. Jika data berkembang menjadi 10 juta baris harga harian seluruh Indonesia, kode pipeline yang sama tinggal dijalankan di cluster multi-node tanpa ditulis ulang.

---

## Slide 5 — Profil Dataset & Tata Kelola Koleksi Data
**Judul:** Dari Data Mentah HDFS ke 10 Koleksi Serving di MongoDB

### Profil Dataset (`indonesia_harga_sembako_inflasi_enriched.csv`)
- **Volume Valid:** `10.000` baris observasi · **Cakupan:** `38` provinsi, `12` komoditas pokok, `4` tipe pasar.
- **Statistik Harga Eceran:** Minimum **Rp 12.600** · Rata-rata **Rp 38.995** · StdDev **Rp 31.028** · Maksimum **Rp 155.000**.

### Manajemen Koleksi Serving (`panganku_db` di MongoDB)
| Kategori Data | Nama Koleksi MongoDB | Isi & Peran di Web |
| :--- | :--- | :--- |
| **Ringkasan & Peta** | `risk_tier_summary`, `province_commodity_predictions` | KPI nasional, grafik Tier 1–4, dan agregasi hasil inferensi HDFS untuk **454** kombinasi provinsi × komoditas (38 provinsi). |
| **Belanja & Resep** | `sample_predictions`, `shopping_recommendations`, `custom_ingredients` | Katalog harga prediksi ML, saran belanja rumah tangga, serta database bahan pelengkap kustom (CRUD). |
| **Transparansi & Audit ML** | `model_benchmark`, `model_benchmark_clean`, `feature_importance_clean`, `confusion_matrix`, `leakage_audit_report` | Data perbandingan *Before vs After Leakage*, Top 10 fitur penggerak, matriks kesalahan 4×4, dan laporan audit setiap kolom. |

> **Speaker Notes:** Tunjukkan bahwa pengelolaan data di PanganKu terstruktur rapi dari hulu (CSV mentah di HDFS) hingga hilir (10 koleksi terindeks di MongoDB sesuai kebutuhan tiap fitur web).

---

## Slide 6 — Data Cleaning & Audit Anti-Data Leakage
**Judul:** Dua Lapisan Pembersihan Data: Menjamin Model Tidak "Menyontek"

### Lapisan 1: Data Cleaning Dasar (`pipeline_panganku_clean.py`)
- **Target Integrity (`dropna`):** Membuang baris tanpa label harga atau tier risiko.
- **Type Casting & Imputasi:** Menyeragamkan fitur numerik ke `DoubleType` (imputasi `0.0`) dan kategori ke `StringType` (imputasi `"UNKNOWN"`).
- **Filter Kardinalitas Tinggi (`SKIPPED`):** Melewati kolom ID unik (`commodity_record_id`), tanggal mentah, dan teks penjelasan panjang (`cot_food_inflation_rationale`) agar mencegah *overfitting*.

### Lapisan 2: Audit & Pembersihan *Data Leakage*
Pada uji awal, `LinearRegression` mencetak error tidak masuk akal (**RMSE Rp 1,06**; $R^2 = 1{,}0000$). Audit otomatis menemukan **4 kolom bocoran (*post-hoc*)** yang langsung dibuang (`DROPPED`):

| Kolom Dibuang (`DROPPED`) | Korelasi Harga | Alasan Kebocoran |
| :--- | :---: | :--- |
| `price_volatility_mom_pct` | `+0.3272` | Dihitung langsung dari selisih harga bulan ini vs bulan lalu. |
| `price_spread_vs_national_median_idr` | `+0.2826` | Selisih harga sekarang terhadap median nasional (membocorkan target). |
| `food_affordability_burden_score` | `+0.3157` | Skor beban keterjangkauan yang baru ada *setelah* harga terbentuk. |
| `confidence_score` | `+0.1768` | Skor evaluasi *post-hoc*, tidak tersedia sebelum transaksi pasar. |

> **Tambahan Ketat:** Pada model **Klasifikasi Bersih**, kolom `current_retail_price_idr` juga **dikeluarkan dari fitur input** agar risiko inflasi benar-benar diprediksi **sebelum** harga pasar terbentuk. Tersisa **17 Fitur Fundamental** (`8` numerik + `9` kategori).

> **Speaker Notes:** Gunakan analogi ujian: *data leakage* itu seperti siswa yang mengerjakan ujian dengan kunci jawaban tercetak di lembar soal. Membuang 4 kolom ini membuat model benar-benar belajar dari kondisi lapangan.

---

## Slide 7 — Konsep Data Training & Feature Engineering (PySpark MLlib)
**Judul:** Pipeline Pelatihan Terdistribusi & Fair Benchmarking 6 Model

### Strategi Pembagian & Memori Data Training
- **Split Konsisten (`80:20`, `seed=42`):**
  - **Data Latih (*Training*):** `8.057` baris (~80%)
  - **Data Uji (*Testing*):** `1.943` baris (~20%)
- **Optimasi Spark:** `train_df.cache()` dan `test_df.cache()` menyimpan data di RAM agar pelatihan 6 model berjalan cepat dan adil pada *split* yang identik.

### Tahapan `PySpark ML Pipeline` (`build_feature_stages`)
```mermaid
flowchart LR
    F1["9 Fitur Kategori\n(Provinsi, Komoditas, Cuaca, dll.)"] --> S1["StringIndexer\n(handleInvalid='keep')"]
    S1 --> S2["OneHotEncoder\n(dropLast=False)"]
    F2["8 Fitur Numerik\n(Harga Bln Lalu, Stok, Logistik, dll.)"] --> S3["VectorAssembler\n(Col: 'features')"]
    S2 --> S3
    S3 --> M1["3 Model Regresi\n(Linear, RF, GBT)"]
    S3 --> M2["3 Model Klasifikasi\n(LogReg, DT, RF) + IndexToString"]
```

- **17 Fitur Fundamental (`KEPT`):**
  - *8 Numerik:* Harga acuan bulan lalu, lama stok pedagang, indeks tekanan pasokan, porsi biaya logistik, skor efektivitas intervensi pasar, volume pasokan harian, jarak ke sentra produksi, biaya angkut/kg.
  - *9 Kategori:* Provinsi (38), komoditas (12), pemicu inflasi (6), kategori komoditas (5), tipe pasar (4), keparahan cuaca (4), intensitas beli konsumen (4), intervensi pemerintah (4), satuan (2).

> **Speaker Notes:** Jelaskan bahwa seluruh tahapan transformasi dibungkus ke dalam satu objek `Pipeline` PySpark sehingga saat inferensi produksi, data baru otomatis melewati encoding yang persis sama tanpa risiko *training-serving skew*.

---

## Slide 8 — Hasil Training: Before vs After Leakage & Model Pemenang
**Judul:** Bukti Evaluasi 6 Model & Pemilihan Model Produksi HDFS

### 1. Tugas Regresi — Prediksi Harga Eceran (`current_retail_price_idr`)
| Algoritma | Before Leakage (RMSE / $R^2$) | After Bersih — **RMSE** | After Bersih — **MAE** | After Bersih — **$R^2$** | Status |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `LinearRegression` | Rp 1,06 / 1,0000 *(semu)* | Rp 3.697,99 | Rp 2.249,12 | 0,9858 | Kalah |
| **`RandomForestRegressor`** | Rp 1.534,92 / 0,9975 | **Rp 2.578,92** | Rp 1.334,21 | **0,9931** | **PEMENANG (Produksi)** |
| `GBTRegressor` | Rp 1.823,19 / 0,9965 | Rp 2.724,88 | Rp 1.241,58 | 0,9923 | Runner-up |

- **Mengapa `RandomForestRegressor` (100 pohon, `maxDepth=10`) Menang?** RMSE terendah (**Rp 2.578,92**) dan $R^2$ tertinggi (**99,31%**). Lebih mampu menangkap pola non-linear harga dibanding `LinearRegression`, dan lebih stabil terhadap *outlier* lonjakan ekstrem dibanding `GBTRegressor`.

### 2. Tugas Klasifikasi — Risiko Inflasi (`inflation_spike_risk_tier`)
| Algoritma | Before Leakage (Acc / F1) | After Bersih — **Accuracy** | After Bersih — **F1-Score** | Precision / Recall | Status |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `LogisticRegression` | 87,29% / 0,8714 | 81,11% | 0,8072 | 0,8151 / 0,8111 | Kalah |
| **`DecisionTreeClassifier`** | 99,28% / 0,9928 | **96,24%** | **0,9624** | **0,9625 / 0,9624** | **PEMENANG (Produksi)** |
| `RandomForestClassifier` | 98,82% / 0,9881 | 95,73% | 0,9574 | 0,9584 / 0,9573 | Runner-up |

- **Mengapa `DecisionTreeClassifier` (`maxDepth=10`) Menang?** Mencatat F1-Score & akurasi tertinggi (**96,24%**) karena aturan risiko inflasi bersifat *threshold* tegas (intervensi pasar + cuaca + tekanan pasokan), serta jauh lebih cepat dan mudah diaudit saat inferensi.

> **Penyimpanan Produksi:** Kedua model pemenang disimpan permanen di HDFS: `/panganku/models/price_regressor_prod` & `/panganku/models/risk_classifier_prod`.

---

## Slide 9 — Interpretasi Model (*Top Feature Importance* Bersih)
**Judul:** Model Belajar dari Faktor Ekonomi Nyata, Bukan Kebocoran Data

| Peringkat | Penentu Harga Eceran (**Regresi**) | Bobot | Penentu Risiko Inflasi (**Klasifikasi**) | Bobot |
| :---: | :--- | :---: | :--- | :---: |
| **1** | `previous_month_baseline_price_idr` (Harga bulan lalu) | **46,78%** | `market_intervention_effectiveness_score` (Efektivitas operasi pasar) | **25,80%** |
| **2** | `commodity_name: Daging Sapi Paha Belakang` | **19,20%** | `weather_shock_severity: Normal` & `Hujan Tinggi` | **15,76%** |
| **3** | `commodity_category: Hortikultura Cabai & Bawang` | **8,64%** | `supply_pressure_index` (Indeks tekanan pasokan) | **6,46%** |
| **4** | `trader_stock_holding_days` (Lama stok pedagang) | **8,25%** | `primary_inflation_driver: Normal-Equilibrium` | **5,93%** |
| **5** | `freight_cost_share_pct` (Porsi biaya logistik) | **3,85%** | `primary_inflation_driver: Ramadhan-Demand-Shock` | **4,30%** |

- **Insight Kunci:** Harga eceran paling dipengaruhi jangkar harga bulan sebelumnya dan jenis komoditas, sedangkan **lonjakan risiko inflasi (Tier 3–4)** paling kuat dikendalikan oleh efektivitas intervensi pasar pemerintah dan gangguan cuaca.

> **Saran Visual:** Dua grafik *Horizontal Bar Chart* berdampingan (hijau untuk Regresi, biru/amber untuk Klasifikasi).

---

## Slide 10 — Bedah Isi Web PanganKu: Arsitektur & Navigasi Utama
**Judul:** Ekosistem Aplikasi Web PanganKu (`panganku-web`)

Dibangun dengan **Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Recharts · MongoDB Driver**, menyajikan **4 Halaman Utama** + **6 Endpoint REST API** + **1 Dashboard Pendamping Streamlit**:

| Menu Navigasi Web | Route | Target Pengguna | Endpoint API & Sumber Data |
| :--- | :---: | :--- | :--- |
| **1. Beranda** | `/` | Umum & Pengambil Keputusan | `/api/overview` → Ringkasan nasional & Peta 38 Provinsi |
| **2. Asisten Resep AI** | `/resep` | Ibu Rumah Tangga | `/api/ai-recipe`, `/api/ingredients` → Resep AI & hitung modal otomatis |
| **3. Asisten Belanja** | `/belanja` | Ibu Rumah Tangga | `/api/recommendations`, `/api/recipe-suggestion` → Katalog & keranjang |
| **4. Evaluasi & Audit ML** | `/audit-ml` | Data Scientist & Auditor | `/api/ml-audit` → Benchmark, Feature Importance, Confusion Matrix, Audit |
| **5. Live Simulator (Streamlit)** | `:8501` | Analis / Demo Live | Membaca langsung `PipelineModel` HDFS untuk simulasi *What-If* |

> **Speaker Notes:** Transisi dari dapur Big Data & ML ke produk nyata yang dilihat dan dipakai pengguna sehari-hari. Tunjukkan bahwa satu database `panganku_db` melayani kebutuhan konsumen rumah tangga sekaligus kebutuhan audit teknis.

---

## Slide 11 — Isi Web (1): Halaman Beranda (`/`) & Peta 38 Provinsi
**Judul:** Pantauan Harga Nasional & Peta Choropleth Interaktif 38 Provinsi

Apa saja yang terdapat di Halaman **Beranda (`/`)**?
1. **Top Utility Bar & Editorial Hero:** Menampilkan status koneksi langsung ke `panganku_db`, jumlah observasi aktual (`10.000`), dan tombol cepat ke Resep AI, Asisten Belanja, serta Audit ML.
2. **4 Kartu KPI Utama:**
   - Total Data Teranalisis (`10.000` baris)
   - Model Regresi Terbaik (`RandomForestRegressor` · $R^2 = 0{,}9931$ · MAE & RMSE)
   - Akurasi Model Risiko Inflasi (`DecisionTreeClassifier` · `96,24%` · F1 `0,9624`)
   - Proporsi Komoditas Berisiko Tinggi (Tier 3 & Tier 4)
3. **Peta Choropleth Indonesia 38 Provinsi (`IndonesiaMapPanel`):**
   - Menampilkan **hasil inferensi penuh model produksi HDFS** (`454` kombinasi provinsi × komoditas), bukan sekadar data mentah CSV.
   - Dilengkapi **filter 12 komoditas**, **pencarian provinsi**, **sorting** (termurah, termahal, risiko tertinggi), serta panel detail harga & tier per provinsi saat diklik.
4. **Visualisasi Analitik & Peringatan Dini:**
   - **Grafik Donat** proporsi Tier 1–4.
   - **Grafik Batang** perbandingan harga Min / Rata-rata / Maks per Tier (dengan toggle tampilan).
   - **Panel Peringatan Lonjakan Tinggi** untuk komoditas yang masuk Tier 3–4.

> **Saran Visual:** Screenshot tampilan Halaman Beranda yang menonjolkan 4 Kartu KPI dan Peta Choropleth Indonesia.

---

## Slide 12 — Isi Web (2): Asisten Resep AI (`/resep`) & Asisten Belanja (`/belanja`)
**Judul:** Fitur Praktis Sehari-hari: Hitung Modal Masak & Keranjang Hemat

### Halaman 2: Asisten Resep AI (`/resep` — `RecipeAiBuilder`)
- **Prompt Bebas Berbahasa Indonesia:** Pengguna cukup mengetik rencana masak (contoh: *"Saya hari ini mau bikin ayam katsu 2 porsi untuk 2 hari"*), lalu memilih **Provinsi** dan **Tipe Pasar** (Pasar Tradisional, Grosir, Kelontong, Ritel Modern).
- **Kalkulasi Modal Hybrid (ML + DB Pelengkap):**
  - Bahan pokok (ayam, beras, telur, minyak, bawang, cabai, dll.) otomatis mengambil **harga prediksi ML** sesuai provinsi & pengali tipe pasar.
  - Bahan pelengkap (tepung roti/panko, kecap, bumbu, sayur) mengambil dari **Database Bahan Pelengkap (`/api/ingredients`)**.
- **Interaktif & Transparan:** Pengguna bisa **mengubah takaran/qty**, **menambah/menghapus bahan** (total biaya & biaya per porsi langsung terhitung ulang *real-time*), serta mencentang langkah memasak.
- **Tab Manajemen Bahan Pelengkap (CRUD):** Pengguna dapat mencari, memfilter kategori, menambah bahan baru, atau mengedit harga bahan pelengkap langsung ke MongoDB.

### Halaman 3: Asisten Belanja (`/belanja` — `ShoppingAssistant`)
- **Pencarian & Filter Multi-Dimensi:** Filter komoditas berdasarkan nama, provinsi, sumber data (`sample_predictions` vs `shopping_recommendations`), dan **Tier 1–4**.
- **Kalkulator Keranjang Interaktif:** Tambah/kurangi kuantitas, tombol **Preset Cepat** (*Belanja Hemat* / *Belanja Mingguan*), indikator jumlah barang berisiko tinggi (Tier 3–4), dan **Progress Bar Target Anggaran** (mis. Rp 250.000).
- **Saran Menu Hemat (`/api/recipe-suggestion`):** Menghasilkan ide masakan hemat dan substitusi bahan berdasarkan isi keranjang & anggaran (terintegrasi **Gemini AI** dengan *smart rule-based fallback*).

> **Saran Visual:** Split layout kiri-kanan: Screenshot Asisten Resep AI (`/resep`) di kiri dan Kalkulator Keranjang Belanja (`/belanja`) di kanan.

---

## Slide 13 — Isi Web (3): Evaluasi & Audit ML (`/audit-ml`) + Streamlit Simulator
**Judul:** Transparansi Model ML & Simulator *What-If* Langsung dari HDFS

### Halaman 4: Evaluasi & Audit ML (`/audit-ml` — `MlAuditDashboard`)
Dirancang untuk pembuktian ilmiah dan audit kualitas data secara terbuka di web:
1. **Grafik Perbandingan *Before vs After Leakage*:** Membandingkan langsung **RMSE Regresi** dan **F1-Score Klasifikasi** dari ke-6 model sebelum dan sesudah pembersihan kebocoran data.
2. **Horizontal Bar *Top 10 Feature Importance*:** Menampilkan 10 fitur fundamental paling berpengaruh untuk model Regresi dan model Klasifikasi.
3. **Heatmap *Confusion Matrix* 4×4:** Memvisualisasikan akurasi prediksi per kelas (Tier 1 s.d. Tier 4) beserta total prediksi tepat vs meleset.
4. **Tabel Audit Kolom Interaktif:** Menampilkan seluruh kolom dataset beserta tipe data, korelasi terhadap harga, dan status audit (`KEPT`, `DROPPED`, `SKIPPED`) lengkap dengan pencarian & filter status.

### Pendamping: Streamlit Analytics & Live Simulator (`dashboard_panganku.py`, port `8501`)
- Memuat langsung model produksi (`PipelineModel`) dari **HDFS** untuk menjalankan **Kalkulator Prediksi *What-If* secara live** — pengguna dapat mengubah skenario cuaca, biaya logistik, lama stok, atau harga bulan lalu dan langsung melihat prediksi harga & tier risikonya.

> **Saran Visual:** Screenshot Heatmap Confusion Matrix 4×4 dan Grafik Before vs After Leakage di halaman `/audit-ml`.

---

## Slide 14 — Skalabilitas, Dampak & Penutup
**Judul:** Siap Skala Nasional — Dari Prototipe ke Infrastruktur Pangan

### Mengapa PanganKu Siap Berkembang?
- **Scalable by Design:** Arsitektur **HDFS + Spark + MongoDB** dapat langsung menangani jutaan baris data harian dari PIHPS Bank Indonesia / Panel Harga Badan Pangan Nasional tanpa mengubah kode pipeline.
- **Anti-Leakage & Auditable:** Setiap pembaruan data otomatis melewati pemeriksaan kebocoran data dan terekam di halaman Audit ML.
- **Berdampak Langsung:** Menjembatani analitik Big Data yang kompleks menjadi keputusan konkret di dapur rumah tangga Indonesia.

### Rencana Pengembangan Lanjutan
1. Ingesti data otomatis (*streaming / scheduled batch*) dari API harga pangan nasional real-time.
2. Notifikasi dini (*alert*) komoditas Tier 4 per provinsi bagi pengguna terdaftar.
3. Ekspansi fitur substitusi gizi & perencanaan belanja mingguan berbasis Gemini AI.

**Terima Kasih — Sesi Tanya Jawab (Q&A)**

> **Speaker Notes:** Tutup dengan menekankan tiga kekuatan utama PanganKu: **Arsitektur Big Data yang terpisah rapi (Decoupled)**, **Training ML yang jujur & anti-leakage**, serta **Aplikasi Web yang langsung berguna bagi masyarakat sekaligus transparan untuk diaudit**.
