# Kamus kebutuhan RS 2027

Halaman statis (tanpa build) untuk melihat usulan RS per produk, golongan harga, dan, di mode internal, perbandingan dengan produk sendiri serta peluangnya.

Halaman ini **tidak membaca CSV publik**. Semua data diambil lewat API Apps Script yang memeriksa sandi (mode internal) atau token (mode bagikan) di server.

## Dua mode

| | Internal | Bagikan |
|---|---|---|
| Cara masuk | Sandi (disimpan di Apps Script) | Tautan bertoken, mis. `.../#t=B3f...` |
| Data yang diterima | Semua usulan RS, produk sendiri, peta banding | Hanya baris dalam cakupan token |
| Tab | Per produk, Per ruangan, Data rinci, **Peluang** | Per produk, Per ruangan, Data rinci |
| Produk sendiri, harga kami, peluang | Ya | Tidak (tidak pernah dikirim) |
| Filter, golongan harga, ekspor Excel | Ya | Ya, hanya di dalam cakupan |
| Sumber tiap baris | Tautan ke file RAB asli | Kode file RAB, tab, dan baris |

Filter tersedia untuk **provinsi, satuan kerja/RS, ruangan, dan produk**. Semuanya dropdown dengan kotak cari dan centang. Tidak ada yang dicentang berarti semua.

## Pasang

### 1. Apps Script (di spreadsheet RAB)
Tambahkan file berikut ke proyek Apps Script spreadsheet RAB:

| File | Fungsi |
|---|---|
| `RAB_Tahap4_API.gs` | Login, data, token Bagikan, simpan peta banding |
| `RAB_Tahap4_Koreksi.gs` | Penyimpanan koreksi usulan dan pengelompokan keluarga produk (dipakai tab Peluang). Tanpa file ini koreksi hanya berlaku selama sesi dibuka |

Langkah:
1. Jalankan fungsi `aturSandi` sekali dari editor, lalu isi sandi mode internal (minimal 8 karakter).
2. **Terapkan > Deployment baru > Aplikasi web.** Jalankan sebagai: *Saya*. Yang memiliki akses: *Siapa saja*.
3. Salin URL yang berakhiran `/exec` ke `apiUrl` di `js/config.js`.
4. Setiap kali kode `.gs` diubah: **Terapkan > Kelola deployment > Edit > Versi baru > Terapkan**. Tanpa ini perubahan tidak aktif.
5. Di spreadsheet, **hentikan penerbitan ke web** untuk sheet `Data_Bersih`, `Peta_Banding`, dan `INAPROC_SINKO_PRIMA_ALLOY` (File > Bagikan > Publikasikan ke web). Selama masih terbit, siapa pun yang punya tautan CSV lamanya bisa membaca seluruh data tanpa sandi.

Bila terkunci karena salah sandi berulang, jalankan `bukaKunci` dari editor.

### 2. GitHub Pages
1. Unggah seluruh isi repo.
2. Settings > Pages > Deploy from a branch > `main` / root.
3. Buka `https://<akun>.github.io/<repo>/`.

## Sumber data

| Data | Asal | Kapan berubah |
|---|---|---|
| Usulan RS | Sheet `Data_Bersih` (hasil Tahap 2) di spreadsheet RAB | Saat Tahap 2 dijalankan ulang |
| Produk sendiri | Sheet `INAPROC_SINKO_PRIMA_ALLOY` di spreadsheet katalog | **Langsung** setiap halaman dimuat, jadi harga dan stok selalu terkini |
| Peta banding | Sheet `Peta_Banding` di spreadsheet RAB | Saat Anda memetakan di halaman |

## Pemetaan produk sendiri
- **Otomatis:** nama produk baku dicocokkan dengan nama produk di katalog (kata yang sama, istilah Indonesia-Inggris disamakan).
- **Manual:** di baris produk yang dibuka, pilih "Tambah produk sendiri" atau lepas dengan ×. Pilihan **langsung tersimpan** di sheet `Peta_Banding` dan berlaku untuk semua, tanpa salin-tempel.
- Baris `(BUKAN PRODUK KAMI)` di `Peta_Banding` menandai produk baku yang memang tidak punya padanan.
- Perbandingan menampilkan 2 produk kami lebih dulu. Tombol **Lainnya** menampilkan sisanya.

## Golongan harga
Tiga cara, dipilih di panel filter:
- **Otomatis:** batas mengikuti sebaran data.
- **Produk kami:** batas mengikuti harga produk sendiri (hanya mode internal).
- **Manual:** isi sendiri batasnya dalam juta rupiah, mis. `10, 50, 120`.

Golongan khusus per produk juga bisa diatur di baris produk yang dibuka.

## Tab Peluang (hanya internal)
Membandingkan usulan RS dengan produk sendiri, dikelompokkan per keluarga produk. Hasilnya dipengaruhi filter provinsi, RS, ruangan, dan produk di sisi kiri.
- Parameter: toleransi harga, minimal RS, dan lainnya, bisa diubah langsung di halaman.
- Hasil memberi status dan indeks peluang (tinggi, sedang, rendah, belum ada usulan). Estimasi bergantung pada parameter yang Anda isi, jadi bacalah sebagai asumsi, bukan prediksi.
- Koreksi per usulan ("Bukan produk kami") dan pengelompokan keluarga disimpan lewat `RAB_Tahap4_Koreksi.gs`.
- Halaman produk dapat ditampilkan dalam **mode presentasi** atau dicetak ke PDF.

## Bagikan
Tombol Bagikan (mode internal). Pilih cakupan di jendela itu: jenis data, provinsi, RS, ruangan, produk. Jendela menampilkan jumlah baris yang ikut terbagikan dan **memberi peringatan bila ada dimensi yang tidak dibatasi**.

Ada dua cara, dipilih di "Cara membagikan":
- **Tautan:** penerima membuka halaman ini dengan data terbatas. Server hanya mengirim baris yang masuk cakupan, jadi data di luarnya tidak ada di browser penerima. Tautan punya masa berlaku (1 sampai 365 hari), dapat dicabut, dan jumlah pembukaannya tercatat. Penerima tidak melihat produk kami maupun analisis peluang.
- **File Excel:** Anda unduh lalu kirim sendiri. Isinya hanya data dalam cakupan, yaitu sheet Ringkasan Produk dan Data Rinci, **tanpa kolom golongan harga**, tanpa produk kami, dan tanpa sheet Peluang.

Catatan keamanan:
- Siapa pun yang memegang tautan bertoken bisa membukanya. Cabut tautan yang sudah tidak dipakai.
- Token ada di bagian `#` tautan dan tidak dikirim sebagai query ke server halaman.
- Sandi tidak pernah disimpan di repo. Yang disimpan di Apps Script hanya hash-nya.

## Unduh Excel
- Harga memakai format Rupiah (`Rp 1.000.000`). Tanda titik atau koma mengikuti pengaturan regional komputer yang membuka file.
- Baris 1 (header) dibekukan dan berwarna tosca di semua sheet. Arahkan kursor ke sel header untuk membaca catatan penjelasnya.
- Kolom penting: **Nama Alias** (nama produk baku), **Nama Asal** (nama persis di RAB), dan **Link RAB**.
- Isian yang berisi banyak item, seperti "Produk Kami (cocok)" dan "Tautan Acuan Lain", ditulis satu item per baris di dalam sel.
- Versi internal juga memuat golongan harga, produk kami, dan sheet Peluang. Tombol Unduh Excel milik penerima tautan memakai isi yang sama dengan file Excel Bagikan.

## Isi repo

| Berkas | Keterangan |
|---|---|
| `index.html` | Halaman |
| `css/style.css` | Gaya |
| `js/config.js` | `apiUrl`, golongan harga awal, kategori yang diabaikan |
| `js/app.js` | Seluruh logika halaman |
| `js/jszip.min.js` | Membekukan baris 1 di file Excel. Bila hilang, Excel tetap terunduh tetapi barisnya tidak beku |
| `vendor/xlsx.full.min.js` | [xlsx-js-style](https://github.com/gitbrent/xlsx-js-style) 1.2.0 (turunan SheetJS yang bisa menulis warna, wrap teks, dan catatan sel). Nama berkas dipertahankan agar `index.html` tidak berubah. **SheetJS biasa tidak cocok:** Excel tetap terunduh tetapi tanpa warna dan tanpa teks tebal |

## Uji lokal
`python3 -m http.server` di folder ini, lalu buka http://localhost:8000. Membuka `index.html` langsung (`file://`) tidak bisa memanggil API.
