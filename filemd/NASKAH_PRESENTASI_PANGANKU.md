# Naskah Presentasi Pitch Deck — **PanganKu**
**Total:** 16 Slide · **Estimasi Durasi:** ± 10–12 Menit · **Gaya:** Santai, Terstruktur, & Siap Sidang/Pitching

> **Tips Penyampaian:** Jangan membaca teks di slide kata per kata. Arahkan audiens ke angka kunci, bukti terminal, dan tampilan web di layar, lalu gunakan kalimat transisi yang mengalir di akhir setiap slide.

---

## Slide 1 — Cover (*± 30 detik*)
"Selamat pagi/siang/sore Bapak/Ibu dan teman-teman sekalian. Perkenalkan, saya **[Nama Anda]**.

Hari ini saya akan mempresentasikan proyek kami yang berjudul **PanganKu** — sebuah *Platform Big Data, Machine Learning Anti-Leakage, dan Aplikasi Web Analitik Harga Sembako Indonesia*.

Singkatnya, PanganKu mengolah **10.000 observasi** harga pangan lintas **38 provinsi** dan **12 komoditas pokok** di atas **arsitektur Big Data 4 lapisan**—mulai dari Hadoop HDFS, Apache Spark, MongoDB, hingga aplikasi web Next.js dan Streamlit—dengan akurasi prediksi harga mencapai **R² 99,31%** dan deteksi risiko inflasi **F1-Score 96,24%** yang sudah bersih dari kebocoran data.

Mari kita mulai dari mengapa sistem ini perlu dibangun."

---

## Slide 2 — Latar Belakang & Masalah (*± 45 detik*)
"Ada tiga masalah utama yang melatarbelakangi proyek PanganKu.

**Pertama**, volatilitas harga lintas wilayah di Indonesia itu sangat lebar. Di dataset kami, harga 12 komoditas pokok bergerak dari **Rp 12.600 sampai Rp 155.000**, dipengaruhi cuaca ekstrem, biaya logistik antar-pulau, hingga lonjakan musiman seperti Ramadhan.

**Kedua**, dari sisi konsumen, ibu rumah tangga sering bingung: kapan waktu yang aman untuk menyetok bahan pangan, dan kapan harus menahan pembelian atau mencari bahan pengganti yang lebih hemat.

**Ketiga**, dari sisi teknis Machine Learning, banyak model prediksi harga terlihat 'sempurna' di atas kertas—misalnya mencetak R² 1,00—padahal sebenarnya terjebak **Data Leakage**, alias tidak sadar 'menyontek' kolom turunan harga aktual, sehingga gagal total saat dipakai memprediksi masa depan.

Karena itulah PanganKu hadir dengan **dua mesin analitik**—Regresi Harga dan Klasifikasi Risiko Inflasi Tier 1 sampai 4—di atas arsitektur Big Data yang diaudit ketat anti-leakage."

---

## Slide 3 — Arsitektur Big Data 4 Lapisan (*± 1 menit*)
"Sekarang kita masuk ke konsep **pengelolaan data** di PanganKu. Seluruh sistem kami berjalan terisolasi di dalam **Docker Compose** pada jaringan `panganku-net`, dengan pola arsitektur **4 Lapisan** atau *Lakehouse & Serving Pattern*.

1. **Lapisan pertama, Storage Layer** menggunakan **Hadoop HDFS** (`namenode` dan `datanode`). Di sini tersimpan dataset mentah di `/panganku/raw/` sekaligus model ML terlatih di `/panganku/models/`. Jika nanti data berkembang menjadi jutaan baris, kita cukup melakukan *horizontal scaling* dengan menambah *datanode*.
2. **Lapisan kedua, Processing & ML Layer** menggunakan **Apache Spark (PySpark MLlib)**. Semua proses berat—cleaning, audit leakage, training 6 model secara paralel, hingga inferensi massal 10.000 baris—dijalankan secara *in-memory distributed*.
3. **Lapisan ketiga, Serving Layer** menggunakan **MongoDB 7.0** (`panganku_db`). Di sini kami menerapkan konsep **Decoupling**: aplikasi web tidak perlu membebani Spark setiap kali halaman dibuka. Spark cukup menulis hasil agregasi dan evaluasi ke 10 koleksi JSON di MongoDB, sehingga respons web hanya butuh hitungan milidetik.
4. **Lapisan keempat, Presentation Layer** yaitu aplikasi web **Next.js 16** untuk pengguna akhir dan **Streamlit** untuk simulator *What-If* langsung ke HDFS.

Mari kita lihat bukti langsung pembacaan datanya dari HDFS di slide berikutnya."

---

## Slide 4 — Output Terminal EDA dari HDFS & 10 Koleksi MongoDB (*± 50 detik*)
"Di sebelah kiri layar adalah **output asli terminal** saat PySpark membaca langsung dataset dari Hadoop HDFS.

Tercatat **10.000 baris data valid** dengan harga minimum **Rp 12.600**, rata-rata **Rp 38.995**, dan maksimum **Rp 155.000**. Di bawahnya terlihat distribusi 4 kelas risiko inflasi:
- **Tier 1 (26,41%)** dan **Tier 2 (26,64%)** adalah kondisi stabil hingga fluktuasi ringan—momen aman untuk belanja rutin atau menyetok.
- **Tier 3 (31,53%)** dan **Tier 4 (15,42%)** adalah kondisi tekanan pasokan tinggi sampai lonjakan kritis, dengan rata-rata harga menembus **Rp 53.428**—di sini konsumen perlu mengerem porsi atau mencari substitusi.

Di sisi kanan, seluruh hasil olahan Spark ini ditata ke dalam **10 koleksi siap saji di MongoDB**, mulai dari `risk_tier_summary` dan `province_commodity_predictions` untuk peta 38 provinsi, koleksi belanja dan resep, hingga koleksi audit ML.

Nah, setelah EDA, kita masuk ke cerita paling menarik dari proses *data training* kami."

---

## Slide 5 — Deteksi Gejala Data Leakage pada Benchmarking Awal (*± 50 detik*)
"Pada percobaan pelatihan awal—sebelum dilakukan audit leakage—kami menguji 3 model regresi di kiri dan 3 model klasifikasi di kanan.

Coba perhatikan output terminal `[B]` di sebelah kiri: **`LinearRegression`** mencetak **RMSE Rp 1,06** dan **MAE Rp 0,68** dengan **R² = 1,0000 sempurna**! Begitu juga di sebelah kanan pada `[C]`, **`DecisionTreeClassifier`** mencetak akurasi **99,28%**.

Bagi praktisi data, angka error hanya Rp 1 pada rentang harga Rp 12 ribu sampai Rp 155 ribu itu bukan prestasi—melainkan **red flag** atau tanda bahaya besar adanya **Data Leakage**. Model ini terlalu sempurna karena kemungkinan besar ia 'menyontek' fitur yang baru diketahui setelah harga terjadi.

Maka kami langsung melakukan investigasi lewat *Feature Importance*."

---

## Slide 6 — Bukti Kolom Bocoran di Feature Importance Awal (*± 45 detik*)
"Dan benar saja! Ketika kami mengekstrak **Top 10 Fitur Paling Berpengaruh** di terminal `[D]` sebelah kiri, kebocorannya langsung terbongkar.

Lihat di bagian Klasifikasi Risiko:
- Peringkat **#1** justru `price_volatility_mom_pct` (**20,01%**)—padahal kolom ini dihitung dari selisih harga bulan ini terhadap bulan lalu.
- Peringkat **#3** ada `food_affordability_burden_score` (**8,34%**) dan peringkat **#5** ada `confidence_score` (**7,01%**)—keduanya adalah skor evaluasi *post-hoc* yang baru ada setelah harga pasar terbentuk.
- Sementara di Regresi peringkat **#5** muncul `price_spread_vs_national_median_idr` (**6,65%**) yang langsung membocorkan selisih harga target terhadap median nasional.

Kalau model ini kita pakai di dunia nyata, pasti gagal karena keempat kolom itu tidak akan pernah tersedia sebelum transaksi terjadi. Oleh karena itu, kami membuat skrip pembersihan khusus."

---

## Slide 7 — Audit Otomatis Seluruh Kolom Dataset (`[1/5]`) (*± 50 detik*)
"Di `pipeline_panganku_clean.py`, kami membangun **audit kolom otomatis** seperti yang tampil di terminal `[1/5]` sebelah kiri. Setiap kolom diperiksa tipe data, korelasi terhadap harga, dan statusnya:

1. **4 Kolom `DROPPED` (Merah):** Keempat kolom bocoran *post-hoc* tadi langsung dibuang dari pipeline.
2. **17 Kolom `KEPT` (Hijau):** Hanya fitur fundamental lapangan yang dipertahankan, yaitu **8 fitur numerik** (seperti harga acuan bulan lalu dengan korelasi `+0,9773`, lama stok pedagang `-0,5368`, indeks tekanan pasokan `+0,4438`, biaya angkut, dan efektivitas intervensi pasar) serta **9 fitur kategori** (38 provinsi, 12 komoditas, 4 tipe pasar, cuaca, hingga pemicu inflasi).
3. **3 Kolom `SKIPPED`:** Kolom ID unik (10.000 nilai), tanggal mentah, dan teks panjang dilewati agar tidak menimbulkan *overfitting*.

Selain itu, khusus untuk model **Klasifikasi Bersih**, kolom harga aktual (`current_retail_price_idr`) juga kami keluarkan dari input agar risiko Tier 1–4 benar-benar diprediksi **sebelum** harga pasar terbentuk."

---

## Slide 8 — Pipeline Data Training & Feature Engineering (*± 45 detik*)
"Setelah datanya bersih, begini alur pelatihan terdistribusi kami di **PySpark MLlib**.

Dataset dibagi secara adil dan konsisten dengan `randomSplit` **80:20** (`seed=42`) — menghasilkan **8.057 baris data latih** dan **1.943 baris data uji** — lalu di-`cache()` di RAM agar benchmarking 6 model berjalan cepat.

Seluruh transformasi fitur kami bungkus dalam satu **PySpark ML Pipeline**:
9 fitur kategori melewati `StringIndexer` dan `OneHotEncoder`, lalu digabungkan bersama 8 fitur numerik lewat `VectorAssembler` menjadi satu vektor `features`. Membungkusnya dalam satu *Pipeline* mencegah *training-serving skew*, sehingga data baru saat produksi otomatis melewati encoding yang persis sama.

Dari situ kami mengadu **3 model Regresi** (`LinearRegression`, `RandomForestRegressor`, `GBTRegressor`) dan **3 model Klasifikasi** (`LogisticRegression`, `DecisionTreeClassifier`, `RandomForestClassifier`)."

---

## Slide 9 — Output Terminal Pelatihan Anti-Leakage (`[2/5]` & `[3/5]`) (*± 50 detik*)
"Ini adalah bukti terminal hasil pelatihan ulang setelah seluruh kebocoran data dibersihkan.

Pada `[2/5]` di sebelah kiri, begitu kolom bocoran dibuang, error `LinearRegression` langsung melonjak ke **Rp 3.697,99**, sedangkan **`RandomForestRegressor`** tampil sebagai **pemenang regresi** dengan **RMSE Rp 2.578,92**, **MAE Rp 1.334,21**, dan **R² = 0,9931**.

Pada `[3/5]` di sebelah kanan, **`DecisionTreeClassifier`** menjadi **pemenang klasifikasi** dengan **Accuracy 96,24%** dan **F1-Score 0,9624**.

Dan yang paling penting, lihat **Top 10 Fitur Fundamental Bersih** di kanan bawah: seluruh kolom bocoran sudah hilang 100%! Kini model harga belajar dari **harga bulan lalu (46,78%)**, **Daging Sapi (19,20%)**, **Hortikultura Cabai & Bawang (8,64%)**, dan **lama stok pedagang (8,25%)**. Sedangkan risiko inflasi paling kuat ditentukan oleh **efektivitas intervensi pasar pemerintah (25,80%)**, **cuaca (15,76%)**, **tekanan pasokan (6,46%)**, dan **lonjakan Ramadhan (4,30%)**. Semuanya masuk akal secara ekonomi nyata!"

---

## Slide 10 — Perbandingan Final Before vs After (`[4/5]` & `[5/5]`) (*± 50 detik*)
"Slide ini merangkum perbandingan langsung *Before vs After Leakage* di terminal `[4/5]` sekaligus bukti penyimpanan model produksi di `[5/5]`.

Kenapa RMSE naik dari Rp 1,06 menjadi Rp 2.578,92? Justru itulah **keberhasilan audit kami**—kita menukar akurasi semu dengan model yang jujur dan siap pakai di dunia nyata.

Secara singkat, alasan pemilihan dua model produksi:
- **`RandomForestRegressor`** (`100` pohon, `maxDepth=10`) dipilih untuk regresi karena RMSE terendah dan R² 99,31%—jauh lebih baik menangkap pola non-linear dibanding `LinearRegression` dan lebih stabil terhadap lonjakan ekstrem dibanding `GBTRegressor`.
- **`DecisionTreeClassifier`** (`maxDepth=10`) dipilih untuk klasifikasi karena F1-Score tertinggi (0,9624) pada 4 kelas tidak seimbang, menangkap batas aturan tegas intervensi pasar + cuaca + pasokan dengan tajam, sekaligus sangat cepat saat inferensi.

Kedua model ini tersimpan permanen di **HDFS** (`price_regressor_prod` & `risk_classifier_prod`), dan laporannya tertulis ke **MongoDB**. Sekarang mari kita lihat bagaimana semua hasil ini disajikan ke pengguna di aplikasi web!"

---

## Slide 11 — Ekosistem Aplikasi Web PanganKu (*± 35 detik*)
"Aplikasi web **PanganKu** dibangun menggunakan **Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Recharts**, dan **MongoDB Driver** dengan **6 REST API**.

Di dalamnya terdapat **4 halaman utama** yang melayani dua kelompok pengguna sekaligus:
1. **Beranda (`/`)** untuk pantauan harga nasional & peta 38 provinsi.
2. **Asisten Resep AI (`/resep`)** dan **Asisten Belanja (`/belanja`)** untuk kebutuhan praktis ibu rumah tangga sehari-hari.
3. **Evaluasi & Audit ML (`/audit-ml`)** untuk transparansi bagi Data Scientist dan auditor.
4. Ditambah **Streamlit Live Simulator** di port `8501` yang terhubung langsung ke model HDFS.

Mari kita bedah satu per satu tampilan aslinya."

---

## Slide 12 — Isi Web (1): Halaman Beranda (`/`) (*± 45 detik*)
"Yang pertama adalah halaman **Beranda (`/`)**. Di sisi kanan bisa kita lihat tangkapan layar asli web PanganKu.

Di bagian paling atas terdapat **4 Kartu KPI Nasional**: total **10.000 observasi**, model regresi terbaik **RandomForestRegressor (R² 0,9931)**, akurasi risiko **96,24%**, dan rata-rata harga **Tier 4 sebesar Rp 53.428**.

Tepat di bawahnya ada **Peta Choropleth Interaktif 38 Provinsi**. Penting dicatat, peta ini bukan sekadar menampilkan data mentah CSV, melainkan **hasil inferensi penuh model produksi HDFS** untuk **454 kombinasi provinsi × komoditas**. Pengguna bisa memfilter 12 komoditas, mencari provinsi, atau mengklik provinsi—seperti contoh Jawa Timur di layar—untuk melihat detail harga dan tier dominannya.

Di bagian bawah, tersedia **Grafik Donat** proporsi Tier 1–4, **Grafik Batang** perbandingan harga Min/Rata-rata/Maks per tier, serta **Panel Peringatan Lonjakan Tinggi** untuk komoditas Tier 3 dan 4."

---

## Slide 13 — Isi Web (2): Asisten Resep AI (`/resep`) (*± 50 detik*)
"Fitur kedua yang sangat praktis untuk rumah tangga adalah **Asisten Resep AI (`/resep`)**.

Pengguna cukup mengetik rencana masakan dengan bahasa bebas—seperti contoh di layar kiri: *'Saya hari ini mau bikin oseng oseng daging'*, lalu memilih **Provinsi** (Jawa Timur) dan **Tipe Pasar** (Pasar Tradisional Rakyat).

Sistem langsung bekerja dengan mekanisme **Hybrid Pricing** yang bisa dilihat di tabel sebelah kanan:
- **5 bahan pokok** (seperti Daging Sapi, Beras, Bawang Merah, Bawang Putih, Minyakita) otomatis mengambil **harga prediksi Model ML Terlatih** (ber-badge hijau) lengkap dengan status Tier risikonya.
- **4 bahan pelengkap** (Tahu Putih, Kecap Manis, Garam, Kaldu Bubuk) diambil dari **API Database Bahan Pelengkap** (ber-badge biru) yang bisa di-CRUD langsung ke MongoDB.

Hasilnya langsung keluar: total estimasi modal **Rp 65.455** atau **Rp 32.728 per porsi**. Pengguna juga bisa mengubah takaran secara *real-time*, menambah/menghapus bahan, dan mengikuti checklist langkah memasak di bawahnya."

---

## Slide 14 — Isi Web (3): Asisten Belanja (`/belanja`) (*± 45 detik*)
"Selanjutnya, halaman ketiga adalah **Asisten Belanja (`/belanja`)**.

Di sini pengguna bisa mencari komoditas dan memfilternya secara multi-dimensi—berdasarkan provinsi, sumber data, maupun **Tier 1 sampai Tier 4**. Bagi yang ingin cepat, ada tombol **Preset 1-Klik**: *Paket Hemat 3 Bahan* (otomatis memilih komoditas Tier 1–2 termurah) dan *Belanja Mingguan 5 Bahan*.

Setiap kartu komoditas menampilkan harga prediksi ML, perbandingan terhadap harga aktual, badge risiko, dan **Saran Belanja** praktis.

Lalu perhatikan sidebar **Keranjang Belanja** di sebelah kanan: pengguna dapat menetapkan **Target Anggaran**—misalnya **Rp 250.000**—dan *progress bar* langsung menghitung pemakaian dana secara *real-time* (di contoh ini terpakai **77%** atau **Rp 192.963**, sisa Rp 57.037). Di bawahnya ada tombol **'Minta Saran Menu Hemat'** yang terintegrasi Gemini AI beserta *smart rule-based fallback*."

---

## Slide 15 — Isi Web (4): Evaluasi & Audit ML (`/audit-ml`) + Streamlit (*± 45 detik*)
"Halaman keempat adalah **Evaluasi & Audit ML (`/audit-ml`)**. Kami sengaja membuka seluruh dapur pelatihan model ke halaman web agar sistem ini transparan dan bisa diverifikasi oleh siapa saja.

Di halaman ini terdapat **4 modul lengkap**: Grafik perbandingan *Before vs After Leakage*, *Top 10 Feature Importance*, **Heatmap Confusion Matrix 4×4**—seperti terlihat di kiri atas dengan diagonal hijau yang sangat dominan (`524`, `497`, `550`, `299`)—serta **Tabel Audit Kolom** interaktif untuk mengecek mana kolom `KEPT`, `DROPPED`, dan `SKIPPED`.

Selain Next.js, kami juga menyediakan **Streamlit Live Simulator** di port `8501` yang memuat langsung `PipelineModel` dari **Hadoop HDFS**. Di sana analis bisa melakukan simulasi *What-If*—mengubah skenario cuaca, biaya logistik, atau harga bulan lalu—dan melihat prediksi harga serta tier risikonya secara *real-time*."

---

## Slide 16 — Penutup (*± 25 detik*)
"Sebagai penutup, PanganKu membuktikan tiga hal:
1. Pengelolaan data berbasis **HDFS + Spark + MongoDB** yang terpisah rapi dan siap diskalakan ke jutaan data nasional tanpa mengubah kode pipeline.
2. Pelatihan Machine Learning yang **jujur dan anti-leakage**, dibuktikan langsung dari log terminal hingga halaman audit web.
3. Implementasi aplikasi web yang **langsung berguna** bagi masyarakat—dari peta 38 provinsi, estimasi modal resep, hingga kalkulator belanja hemat.

Demikian presentasi dari proyek **PanganKu**. Terima kasih atas perhatian Bapak/Ibu dan teman-teman semua, saya persilakan jika ada pertanyaan."

---

## Bonus: Antisipasi Pertanyaan Penguji / Audiens (Q&A Cheat Sheet)

1. **T: Kenapa RMSE setelah dibersihkan malah naik dari Rp 1,06 jadi Rp 2.578,92? Bukannya makin jelek?**
   - **J:** Justru itu keberhasilan audit kami. RMSE Rp 1,06 pada `LinearRegression` adalah akurasi semu akibat *data leakage* (kolom `price_volatility_mom_pct` dan `price_spread_vs_national_median_idr` membocorkan target harga). Setelah dibuang, `RandomForestRegressor` mencetak RMSE **Rp 2.578,92 (MAE Rp 1.334, R² = 99,31%)** — angka yang jujur, realistis, dan valid untuk memprediksi harga masa depan.

2. **T: Kenapa `DecisionTreeClassifier` bisa menang mengalahkan `RandomForestClassifier`?**
   - **J:** Karena penentuan Tier 1–4 memiliki pola ambang batas (*threshold rules*) yang tegas dari kombinasi efektivitas intervensi pasar, cuaca, dan indeks tekanan pasokan. Satu pohon dengan `maxDepth=10` menangkap batas tegas tersebut lebih tajam (`F1 = 0,9624`) dibanding Random Forest (`F1 = 0,9574`) yang mengacak subset fitur di tiap percabangan, sekaligus jauh lebih cepat saat inferensi.

3. **T: Kenapa pakai Hadoop HDFS + Spark + MongoDB padahal datanya cuma 10.000 baris?**
   - **J:** Karena sistem dirancang dengan arsitektur **Big Data scalable**. HDFS memisahkan penyimpanan raw & model, Spark MLlib memproses training secara terdistribusi, dan MongoDB menjadi *serving layer* agar web Next.js merespons dalam milidetik tanpa membebani Spark. Saat data berkembang jadi jutaan baris harian dari PIHPS/Badan Pangan Nasional, pipeline yang sama tinggal dijalankan di cluster tanpa menulis ulang kode.

4. **T: Apakah Peta 38 Provinsi di web hanya menampilkan data mentah CSV?**
   - **J:** Tidak. Peta tersebut menampilkan **hasil inferensi penuh model produksi HDFS** (`price_regressor_prod` & `risk_classifier_prod`) yang dijalankan lewat PySpark pada seluruh 10.000 baris, lalu diagregasi ke koleksi MongoDB `province_commodity_predictions` (`454` kombinasi provinsi × komoditas).
