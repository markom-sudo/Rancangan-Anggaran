# Kamus kebutuhan RS 2027

Halaman statis (tanpa build) untuk melihat usulan RS per produk, golongan harga, dan perbandingan dengan produk sendiri.
Data dibaca langsung dari Google Sheet yang dipublikasikan ke web.

## Pasang di GitHub Pages
1. Buat repo, unggah seluruh isi folder ini.
2. Settings > Pages > Deploy from a branch > `main` / root.
3. Buka `https://<akun>.github.io/<repo>/`.

## Sambungkan Google Sheet
Untuk setiap sheet di bawah: File > Bagikan > Publikasikan ke web > pilih **sheet itu saja** > format **CSV** > Publikasikan. Salin tautannya ke `js/config.js`.

| Isian config | Sheet | Spreadsheet |
|---|---|---|
| `dataUrl` | `Data_Bersih` | RAB (hasil Tahap 2) |
| `produkUrl` | `INAPROC_SINKO_PRIMA_ALLOY` | katalog produk sendiri |
| `petaUrl` | `Peta_Banding` (opsional) | RAB |

Bila URL dikosongkan, halaman memakai berkas contoh di `data/`.

Catatan: sheet yang dipublikasikan ke web bisa dibaca siapa pun yang memegang tautan CSV-nya. Jangan terbitkan sheet yang tidak boleh dilihat orang lain.

## Pemetaan produk sendiri
- Otomatis: nama produk baku dicocokkan dengan nama produk di katalog (kata yang sama, istilah umum Indonesia-Inggris disamakan).
- Manual: di baris produk yang dibuka, pilih "Tambah produk sendiri" atau lepas dengan ×. Pilihan manual ikut tersimpan di tautan Bagikan.
- Di baris produk yang dibuka, perbandingan menampilkan 2 produk kami lebih dulu. Tombol **Lainnya** menampilkan sisanya.
- Permanen untuk semua orang: tombol "Salin pemetaan untuk Sheet", tempel ke sheet `Peta_Banding` (kolom `Produk Baku`, `Produk Sendiri`), lalu terbitkan ulang. `RAB_Tahap3_Peta.gs` menyiapkan sheet itu lengkap dengan dropdown.

## Bagikan

Tombol Bagikan (mode internal) punya dua cara. Pilih lewat "Cara membagikan" di jendela Bagikan.

- **Tautan**: penerima membuka halaman ini dengan data yang dibatasi sesuai cakupan. Tanpa panel produk kami dan analisis peluang. Tautan punya masa berlaku dan bisa dicabut. Tampilan lihat saja ini bukan pengaman.
- **File Excel**: Anda mengunduh file, lalu mengirimnya sendiri. Isinya hanya data dalam cakupan yang dipilih, yaitu sheet Ringkasan Produk dan Data Rinci. **Tanpa kolom golongan harga**, tanpa produk kami, dan tanpa sheet Peluang. Tombol Unduh Excel milik penerima tautan juga memakai isi yang sama.

Untuk membatasi isi, pakai cakupan di jendela Bagikan atau kirim file Excel.

## Unduh Excel

- Harga memakai format Rupiah Indonesia (`Rp 1.000.000`). Tanda titik atau koma mengikuti pengaturan regional komputer yang membuka file.
- Baris 1 (header) dibekukan dan berwarna tosca di semua sheet. Klik kanan sel header (atau arahkan kursor) untuk membaca catatan penjelasnya.
- Nama kolom: **Nama Alias** (nama produk baku) dan **Nama Asal** (nama persis di RAB).
- Isian yang berisi banyak item, seperti "Produk Kami (cocok)" dan "Tautan Acuan Lain", ditulis satu item per baris di dalam sel.
- Versi internal juga memuat kolom golongan harga, produk kami, dan sheet Peluang.

## Perpustakaan di folder `vendor/`

- `xlsx.full.min.js`: [xlsx-js-style](https://github.com/gitbrent/xlsx-js-style) (turunan SheetJS yang bisa menulis warna, wrap teks, dan catatan sel). Nama berkas dipertahankan agar `index.html` tidak berubah.
- `jszip.min.js`: dipakai untuk membekukan baris 1, karena fitur itu tidak ada di SheetJS. Bila berkas ini hilang, Excel tetap terunduh tetapi barisnya tidak beku.
- `papaparse.min.js`: saat ini tidak dipanggil oleh `index.html` maupun `js/app.js` (data dibaca lewat `apiUrl`), jadi aman dihapus bila tidak dibutuhkan.

## Uji lokal
`python3 -m http.server` di folder ini, lalu buka http://localhost:8000. Membuka `index.html` langsung (file://) tidak bisa memuat CSV.
