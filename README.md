# Competitor Intelligence — versi online (tahap 1: Dashboard)

Tampilan online memakai **file yang sama persis** dengan aplikasi lokal (`app.js`, `api.js`, `charts.js`, `styles.css` tidak diedit).
Satu-satunya tambahan adalah `js/online.js`, yang mengganti sumber data dan menyembunyikan fitur yang butuh backend lokal.
Kalau aplikasi lokal berubah, cukup salin ulang keempat file itu.

## Pasang (urut)

### 1. Apps Script (proyek KOMPETITOR)
1. Tambah file baru `Online` (Script), tempel isi `gas/Online.gs`.
2. **Hapus `doGet` lama** di file lain. Hanya boleh ada satu `doGet`; versi di `Online.gs` sudah memuat Dashboard.html lama.
3. Pastikan Script property **`VIEW_TOKEN`** terisi dengan kode panjang dan sulit ditebak (WAJIB, lihat Keamanan).
4. Deploy > Manage deployments > Edit > Version: **New version** > Deploy.

### 2. Aplikasi lokal (Python)
1. Salin `python/app/online_export.py` ke folder `app/`.
2. Di `app/export_service.py`, pada `sync_to_google_sheets`, ganti baris terakhir `return legacy_analisis.kirim_ke_sheets(...)` dengan:
   ```python
   res = legacy_analisis.kirim_ke_sheets(tabel, df, url, token)
   try:
       from app import online_export
       res["online"] = online_export.kirim(url, token)
   except Exception as e:           # gagal kirim data online tidak boleh menggagalkan sinkron utama
       res["online_error"] = str(e)
   return res
   ```
   Dengan ini jadwal harian dan tombol sinkron ikut mengirim data online.
3. Uji sekali: `python -m app.online_export --kirim`. Tab **OL_JSON** akan muncul di Sheet kompetitor.

### 3. GitHub Pages
1. Salin folder `kompetitor/` ke root repo `Rancangan-Anggaran`.
2. Isi `kompetitor/js/config.js` dengan URL web app (`.../exec`).
3. Commit dan push. Buka `https://markom-sudo.github.io/Rancangan-Anggaran/kompetitor/`.
4. Uji lokal: `python3 -m http.server` di root repo, buka `http://localhost:8000/kompetitor/`.

## Status halaman
| Halaman | Online |
|---|---|
| Dashboard | Ya (tahap 1) |
| Product Search, Price Analysis, Market Overview, Data Snapshots, Competitor Database | Menyusul (menu tampil, isinya pesan "belum tersedia") |
| Categories, Mapping, Search History, Spec Analysis, semua Settings, Sync/Search, Export | Hanya aplikasi lokal (disembunyikan) |

## Keamanan
- URL web app tertulis di `config.js` dan repo ini **publik**, jadi siapa pun bisa memanggilnya. Yang menahan hanya `VIEW_TOKEN`. Tanpa itu, data terbuka.
- Kode akses dikirim di URL (GET) dan disimpan di `sessionStorage` (hilang saat tab ditutup). Ini pengaman ringan, bukan login penuh. Ganti kodenya jika bocor.
- Tidak ikut dikirim: catatan/memo spy, pesan galat scraping (`error_message`), log peringatan, konfigurasi profil (kata kunci, aturan spek).
- Harga produk internal (mis. "Internal: Rp ...") ikut tampil di Dashboard, jadi hanya bagikan kode ke orang yang memang boleh melihatnya.
