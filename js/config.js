/**
 * Pengaturan.
 *
 * apiUrl: URL aplikasi web Apps Script (RAB_Tahap4_API.gs), berakhiran /exec.
 * Semua data (RAB, produk sendiri, peta banding) dibaca lewat API itu, bukan lewat CSV publik.
 */
window.RAB_CONFIG = {
  apiUrl: '',

  // golongan harga awal (juta rupiah)
  batasHargaAwal: [10, 30, 50, 100, 250, 500, 1000],

  // kategori produk sendiri yang tidak dipakai untuk pencocokan
  kategoriDiabaikan: ['Jasa Layanan']
};
