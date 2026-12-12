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
  dataUrl: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRUSRoqPP64H98mmCEJia1_iOZn_M1bECuunYhEABhnlTxnncF0chztujUigauQjoqKBIxD9cZyyBhL/pub?gid=1871684607&single=true&output=csv',
  // sheet produk sendiri (INAPROC_SINKO_PRIMA_ALLOY) di spreadsheet katalog
  produkUrl: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRZO8G_32v79K4GqRfamP-zmRjhteMEYWZ3zfDbZYOYxrIDQBjNBfswyn0x_gAyzFU7J0PMGmh18nHC/pub?gid=985356723&single=true&output=csv',
  // sheet Peta_Banding (opsional): kolom "Produk Baku" dan "Produk Sendiri" (isi Nama_Produk persis)
  petaUrl: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRUSRoqPP64H98mmCEJia1_iOZn_M1bECuunYhEABhnlTxnncF0chztujUigauQjoqKBIxD9cZyyBhL/pub?gid=340645872&single=true&output=csv',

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
