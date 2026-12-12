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
- Permanen untuk semua orang: tombol "Salin pemetaan untuk Sheet", tempel ke sheet `Peta_Banding` (kolom `Produk Baku`, `Produk Sendiri`), lalu terbitkan ulang. `RAB_Tahap3_Peta.gs` menyiapkan sheet itu lengkap dengan dropdown.

## Bagikan
- Tautan lihat saja: tanpa panel filter dan tombol ekspor. Ini hanya tampilan, bukan pengaman.
- Untuk membatasi isi, kirim file Excel dari tombol Unduh Excel.

## Uji lokal
`python3 -m http.server` di folder ini, lalu buka http://localhost:8000. Membuka `index.html` langsung (file://) tidak bisa memuat CSV.
