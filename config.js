/**
 * Pengaturan sumber data.
 *
 * Cara mengisi URL (Google Sheet):
 *   File > Bagikan > Publikasikan ke web > pilih SHEET (bukan "Seluruh dokumen") > format CSV > Publikasikan.
 *   Salin tautan yang muncul. Bentuknya:
 *   https://docs.google.com/spreadsheets/d/e/2PACX-.../pub?gid=123456&single=true&output=csv
 *
 * Kosongkan URL (tulis '') untuk memakai berkas contoh di folder data/.
 */
window.RAB_CONFIG = {
  // sheet Data_Bersih (hasil Tahap 2) di spreadsheet RAB
  dataUrl: '',
  // sheet produk sendiri (INAPROC_SINKO_PRIMA_ALLOY) di spreadsheet katalog
  produkUrl: '',
  // sheet Peta_Banding (opsional): kolom "Produk Baku" dan "Produk Sendiri" (isi Nama_Produk persis)
  petaUrl: '',

  // berkas contoh bila URL di atas kosong atau gagal dimuat
  contoh: {
    data: 'data/data_bersih.csv',
    produk: 'data/produk_sendiri.csv',
    peta: 'data/peta_banding.csv'
  },

  // golongan harga awal (juta rupiah)
  batasHargaAwal: [10, 30, 50, 100, 250, 500, 1000],

  // kategori produk sendiri yang tidak dipakai untuk pencocokan otomatis
  kategoriDiabaikan: ['Jasa Layanan']
};
