(function () {
'use strict';
var CFG = window.RAB_CONFIG;
var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

/* ---------------- util ---------------- */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
var nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
var ni = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
function rp(v) {
  if (!v) return '-';
  if (v >= 1e9) return 'Rp ' + nf.format(v / 1e9) + ' M';
  if (v >= 1e6) return 'Rp ' + nf.format(v / 1e6) + ' jt';
  return 'Rp ' + ni.format(v);
}
function rpPenuh(v) { return 'Rp ' + ni.format(v); }
function median(a) {
  if (!a.length) return 0;
  var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
function uniq(a) { return Array.from(new Set(a)); }
function jtLabel(x) { return x >= 1000 ? nf.format(x / 1000) + ' M' : nf.format(x) + ' jt'; }
function bandLabels(edges) {
  var out = [];
  for (var i = 0; i <= edges.length; i++) {
    if (i === 0) out.push('< ' + jtLabel(edges[0]));
    else if (i === edges.length) out.push('≥ ' + jtLabel(edges[i - 1]));
    else out.push(jtLabel(edges[i - 1]).replace(' jt', '') + '–' + jtLabel(edges[i]));
  }
  return out;
}
function bandIdx(harga, edges) {
  var m = harga / 1e6, i = 0;
  while (i < edges.length && m >= edges[i]) i++;
  return i;
}
function parseEdges(txt) {
  var a = String(txt).split(/[,;\s]+/).map(function (x) { return Number(String(x).replace(',', '.')); }).filter(function (x) { return x > 0 && isFinite(x); });
  a = uniq(a).sort(function (x, y) { return x - y; });
  return a.length ? a.slice(0, 10) : null;
}
function ramp(i, n) { return 'var(--b' + Math.min(7, Math.round(n <= 1 ? 3 : i * 7 / (n - 1))) + ')'; }
function tgl(iso) { try { return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } }
function banyak(a, n) { n = n || 3; return a.length > n ? a.slice(0, n).join(', ') + ' +' + (a.length - n) : a.join(', '); }
function angka(v, min, max, def) { var x = Number(v); if (!isFinite(x)) return def; return Math.min(max, Math.max(min, x)); }

/* ---------------- state ---------------- */
var FK = ['prov', 'rs', 'ruang', 'produk'];                    // dimensi filter (sama dengan nama kolom baris data)
var DDJ = { prov: 'Provinsi', rs: 'Satuan kerja / RS', ruang: 'Ruangan', produk: 'Produk' };
var INT = false, SESI = null, TOKEN = null, META = null, CAKUPAN = null;
var S = {
  jenis: 'Alat Kesehatan', prov: [], rs: [], ruang: [], produk: [], q: '', kami: '', urut: 'rs',
  edges: CFG.batasHargaAwal.slice(), manual: CFG.batasHargaAwal.slice(), manualSet: false, gmode: 'auto', gcatatan: '', ukur: 'usulan', pajak: 'pajak', tab: 'produk', buka: null, khusus: {}, band: null,
  st: '', tol: 10, tinggi: 60, minrs: 3, ps: 'indeks', qk: '', hal: '', pres: false, jb: '', banding: [], lihatBanding: false
};
var SH = { jenis: [], prov: [], rs: [], ruang: [], produk: [] };   // cakupan yang sedang disusun di dialog Bagikan
var DATA = [], PRODUK = [], PETA = {}, REV = null, ADA_JENIS = [];
var PROD_BY = {}, KOR = {}, KEL = {};   // produk kami menurut nama; koreksi per usulan; pengelompokan keluarga manual
var posisiDaftar = 0;
var tampil = { produk: 60, data: 200, peluang: 60 };
var TANPA = '(BUKAN PRODUK KAMI)';        // penanda di Peta_Banding: produk baku ini tidak ada padanannya
var BATAS_BANDING = 2, lainBuka = {};   // perbandingan produk sendiri: tampil 2, sisanya lewat tombol Lainnya
var BG_TIPE = 'link';                      // tipe Bagikan: 'link' atau 'xls'

function enc(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function dec(s) { var b = s.replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '='; return decodeURIComponent(escape(atob(b))); }
function simpanHash() {
  var o = {
    j: S.jenis, p: S.prov, s: S.rs, r: S.ruang, pr: S.produk, q: S.q, g: S.kami, u: S.urut, e: S.manual, gm: S.gmode, k: S.ukur, x: S.pajak,
    t: S.tab, b: S.buka, kh: S.khusus, st: S.st, tl: S.tol, tg: S.tinggi, mr: S.minrs, hl: S.hal, pm: S.pres ? 1 : 0, jb: S.jb, bd: S.banding, lb: S.lihatBanding ? 1 : 0
  };
  var parts = [];
  if (TOKEN) parts.push('t=' + TOKEN);
  parts.push('s=' + enc(JSON.stringify(o)));
  try { history.replaceState(null, '', '#' + parts.join('&')); } catch (e) { /* abaikan */ }
}
function bacaHash() {
  var h = location.hash.slice(1);
  var t = h.match(/(?:^|&)t=(B[0-9a-f]{40})/);
  if (t) TOKEN = t[1];
  var m = h.match(/(?:^|&)s=([^&]+)/);
  if (!m) return;
  try {
    var o = JSON.parse(dec(m[1]));
    function arr(x) { return Array.isArray(x) ? x.map(String) : []; }
    if (o.j) S.jenis = o.j;
    S.prov = arr(o.p); S.rs = arr(o.s); S.ruang = arr(o.r); S.produk = arr(o.pr);
    if (o.q) S.q = String(o.q);
    S.kami = (o.g === 'belum' || o.g === 1) ? 'belum' : (o.g === 'hanya' ? 'hanya' : '');
    if (o.u) S.urut = o.u;
    if (o.e && o.e.length) {
      var em = o.e.map(Number).filter(function (x) { return x > 0 && isFinite(x); });
      if (em.length) { S.manual = em; S.manualSet = true; S.edges = em.slice(); }
    }
    S.gmode = (o.gm === 'auto' || o.gm === 'produk' || o.gm === 'manual') ? o.gm : (o.e && o.e.length ? 'manual' : 'auto');
    if (o.k) S.ukur = o.k;
    if (o.x) S.pajak = o.x;
    if (o.t) S.tab = o.t;
    if (o.hl) S.hal = String(o.hl);
    S.pres = !!o.pm;
    if (S.tab === 'halaman') S.tab = 'peluang';          // tautan lama: tab Halaman produk sudah digabung ke Peluang
    if (o.jb) S.jb = String(o.jb);
    S.banding = arr(o.bd).slice(0, 4); S.lihatBanding = !!o.lb;
    if (o.b) S.buka = o.b;
    if (o.kh) S.khusus = o.kh;
    if (o.st) S.st = o.st;
    S.tol = angka(o.tl, 0, 50, 10); S.tinggi = angka(o.tg, 10, 100, 60); S.minrs = angka(o.mr, 1, 100, 3);
  } catch (e) { /* tautan rusak: pakai bawaan */ }
}

/* ---------------- API ---------------- */
function api(aksi, isi) {
  if (!CFG.apiUrl) return Promise.reject(new Error('apiUrl belum diisi di js/config.js'));
  var body = Object.assign({ aksi: aksi }, isi || {});
  return fetch(CFG.apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (j) {
      if (!j.ok) { var e = new Error(j.pesan || 'Gagal'); e.kode = j.kode; throw e; }
      return j;
    });
}
function galatApi(e) {
  if (e.kode === 'sesi') { SESI = null; sessionStorage.removeItem('rab_sesi'); tampilMasuk(e.message); return; }
  banner(e.message);
}
function banner(t) { var b = $('#banner'); b.textContent = t; b.hidden = !t; }

/* ---------------- normalisasi data ---------------- */
function normData(j) {
  var k = {};
  j.kolom.forEach(function (n, i) { k[n] = i; });
  return j.baris.map(function (r) {
    var q = Number(r[k.qty]) || 0, h = Number(r[k.harga]) || 0, id = String(r[k.id] || '');
    return {
      id: id, kode: id.slice(0, 6).toUpperCase(), rs: r[k.rs], prov: r[k.prov], kab: r[k.kab], jenis: r[k.jenis], ruang: r[k.ruang],
      sub: r[k.sub], produk: r[k.produk], asal: r[k.asal], qty: q, satuan: r[k.satuan], harga: h, total: q * h,
      link: r[k.link], penyedia: r[k.penyedia], ket: r[k.ket], tab: r[k.tab], baris: r[k.baris]
    };
  });
}

/* ---------------- pencocokan produk sendiri (hanya mode internal) ---------------- */
var STOP = new Set(['elitech', 'dengan', 'with', 'set', 'unit', 'tipe', 'type', 'for', 'and', 'dan', 'the', 'of', 'logo', 'medical', 'untuk', 'pro']);
var SIN = { pasien: 'patient', infus: 'infusion', infuse: 'infusion', timbangan: 'scale', bayi: 'baby', anestesi: 'anesthesia', anesthesi: 'anesthesia', mesin: 'machine', lampu: 'lamp', operasi: 'operating', meja: 'table', jantung: 'cardiac' };
function toks(s) {   // "3 channel", "3ch", "3 kanal" menjadi token ch3 supaya ECG 1 channel tidak sama dengan ECG 3 channel
  var t = String(s).toLowerCase().replace(/(\d+)\s*-?\s*(channels?|chanel|ch|kanal|saluran|lead)\b/g, ' ch$1 ');
  return uniq(t.replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (w) { return w.length >= 3 && !STOP.has(w); }).map(function (w) { return SIN[w] || w; }));
}
function tokCh(a) { return a.filter(function (w) { return /^ch\d+$/.test(w); })[0] || ''; }
function aktif(p) { return !p.status || p.status === 'ACTIVE'; }
function labelStatus(p) { return aktif(p) ? '' : ' (' + p.status.toLowerCase().replace(/_/g, ' ') + ')'; }
function hargaSendiri(p) { return S.pajak === 'pajak' ? (p.pajak || p.dpp) : (p.dpp || p.pajak); }
var cacheMatch = {};
function otomatis(namaBaku) {
  if (cacheMatch[namaBaku]) return cacheMatch[namaBaku];
  var t = toks(namaBaku), out = [];
  if (t.length) {
    var perlu = Math.max(1, Math.ceil(t.length * 0.67)), chB = tokCh(t);
    PRODUK.forEach(function (p) {
      if (CFG.kategoriDiabaikan.indexOf(p.kat) >= 0 || !aktif(p) || (!p.pajak && !p.dpp)) return;
      var pt = p._t || (p._t = toks(p.nama)), set = new Set(pt), hit = 0, chP = tokCh(pt);
      if (chB && chP && chB !== chP) return;   // jumlah channel berbeda = produk berbeda
      t.forEach(function (w) { if (set.has(w)) hit++; });
      if (hit >= perlu) out.push({ p: p, skor: hit / t.length - (pt.length - hit) * 0.01 });
    });
    out.sort(function (a, b) { return b.skor - a.skor; });
  }
  return cacheMatch[namaBaku] = out.map(function (x) { return x.p; });
}
function cocok(namaBaku) {  // -> {daftar, manual}
  var man = PETA[namaBaku];
  if (man && man.length) {
    var by = {};
    PRODUK.forEach(function (p) { by[p.nama] = p; });
    return { daftar: man.map(function (n) { return by[n]; }).filter(Boolean), manual: true };
  }
  return { daftar: otomatis(namaBaku), manual: false };
}
function bangunRev() {      // produk sendiri -> daftar produk baku yang cocok
  REV = {};
  uniq(DATA.filter(function (r) { return r.jenis === 'Alat Kesehatan'; }).map(function (r) { return r.produk; })).forEach(function (b) {
    cocok(b).daftar.forEach(function (p) { (REV[p.nama] || (REV[p.nama] = [])).push(b); });
  });
}
function simpanPeta(baku, list) {
  if (list.length) PETA[baku] = list; else delete PETA[baku];
  REV = null;
  render();
  api('peta_simpan', { sesi: SESI, baku: baku, daftar: list }).catch(function (e) {
    if (e.kode === 'sesi') galatApi(e); else banner('Pemetaan belum tersimpan di Sheet: ' + e.message);
  });
}

/* ---------------- olah data ---------------- */
function lolos(r, abaikan) {
  if (r.jenis !== S.jenis) return false;
  for (var i = 0; i < FK.length; i++) {
    var k = FK[i];
    if (k !== abaikan && S[k].length && S[k].indexOf(r[k]) < 0) return false;
  }
  return true;
}
function baris() {
  var q = S.q.trim().toLowerCase();
  return DATA.filter(function (r) {
    if (!lolos(r)) return false;
    return !q || (r.produk + ' ' + r.asal + ' ' + r.rs).toLowerCase().indexOf(q) >= 0;
  });
}
function edgesUntuk(nama) { return S.khusus[nama] || S.edges; }

/* ---------------- golongan harga dinamis ---------------- */
var MANTISA = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10];
function bulatJt(x) {                      // pembulatan enak dibaca (juta rupiah): 7,3 -> 7,5; 48 -> 50; 0,43 -> 0,4
  if (!(x > 0)) return 0;
  var m = Math.pow(10, Math.floor(Math.log10(x))), best = m, d = Infinity;
  MANTISA.forEach(function (c) { var dd = Math.abs(Math.log(x / (c * m))); if (dd < d) { d = dd; best = c * m; } });
  return Number(best.toPrecision(6));
}
function kuantil(a, q) {                   // a sudah terurut
  var pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}
function edgesOtomatis(hargaList) {        // hargaList dalam rupiah -> batas dalam juta, mengikuti sebaran data
  var a = hargaList.filter(function (h) { return h > 0; }).map(function (h) { return h / 1e6; }).sort(function (x, y) { return x - y; });
  if (a.length < 4 || a[0] === a[a.length - 1]) return null;
  var n = Math.min(7, Math.max(3, Math.round(Math.sqrt(a.length)))), e = [];
  for (var i = 1; i < n; i++) e.push(bulatJt(kuantil(a, i / n)));
  e = uniq(e).filter(function (x) { return x > a[0] && x <= a[a.length - 1]; }).sort(function (x, y) { return x - y; });
  return e.length ? e : null;
}
function edgesProduk() {                   // batas = harga produk kami (yang cocok dengan produk terpilih, atau semua bila tidak memilih)
  var pakai = [];
  S.produk.forEach(function (b) { cocok(b).daftar.forEach(function (p) { pakai.push(p); }); });
  if (!pakai.length) {
    pakai = PRODUK.filter(function (p) { return CFG.kategoriDiabaikan.indexOf(p.kat) < 0 && (!p.status || p.status === 'ACTIVE'); });
  }
  var h = uniq(pakai.map(function (p) { return Math.round(hargaSendiri(p) / 1e3) / 1e3; }).filter(function (x) { return x > 0; })).sort(function (x, y) { return x - y; });
  if (!h.length) return null;
  if (h.length <= 8) return h;
  var e = [];
  for (var i = 1; i < 8; i++) e.push(bulatJt(kuantil(h, i / 8)));
  return uniq(e).sort(function (x, y) { return x - y; });
}
function hitungEdges(rows) {               // menetapkan S.edges (yang dipakai semua tampilan dan ekspor)
  var e = null, mode = S.gmode;
  S.gcatatan = '';
  if (mode === 'manual') e = S.manual;
  else {
    if (mode === 'produk') {
      if (punyaKatalog()) {
        e = edgesProduk();
        if (e) S.gcatatan = 'Batas = harga produk kami' + (S.produk.length ? ' yang cocok dengan produk terpilih' : ' (semua produk aktif)') + (S.pajak === 'pajak' ? ', termasuk pajak.' : ', sebelum pajak.');
        else S.gcatatan = 'Belum ada harga produk kami yang cocok. Memakai golongan otomatis.';
      } else S.gcatatan = 'Harga produk kami hanya tersedia di mode internal untuk alat kesehatan. Memakai golongan otomatis.';
    }
    if (!e) {
      e = edgesOtomatis(rows.map(function (r) { return r.harga; }));
      if (e) { if (mode === 'auto') S.gcatatan = 'Batas dihitung dari sebaran harga data yang sedang tampil (ikut berubah saat filter atau produk berubah).'; }
      else { e = S.manual; S.gcatatan += (S.gcatatan ? ' ' : '') + 'Data terlalu sedikit atau seragam untuk dikelompokkan otomatis. Memakai batas manual.'; }
    }
  }
  S.edges = e && e.length ? e : CFG.batasHargaAwal.slice();
}
function agregat(rows) {
  var g = {};
  rows.forEach(function (r) {
    var a = g[r.produk] || (g[r.produk] = { nama: r.produk, rows: [], rs: new Set(), qty: 0, nilai: 0, hg: [] });
    a.rows.push(r); a.rs.add(r.rs); a.qty += r.qty; a.nilai += r.total; if (r.harga > 0) a.hg.push(r.harga);
  });
  return Object.keys(g).map(function (k) {
    var a = g[k], e = edgesUntuk(a.nama);
    a.edges = e;
    a.band = []; for (var i = 0; i <= e.length; i++) a.band.push(0);
    a.rows.forEach(function (r) { if (r.harga > 0) a.band[bandIdx(r.harga, e)] += S.ukur === 'unit' ? r.qty : 1; });
    a.min = a.hg.length ? Math.min.apply(null, a.hg) : 0;
    a.max = a.hg.length ? Math.max.apply(null, a.hg) : 0;
    a.med = median(a.hg);
    return a;
  });
}
function urutkan(list) {
  var k = S.urut;
  list.sort(function (a, b) {
    if (k === 'nama') return a.nama.localeCompare(b.nama);
    if (k === 'punya') return ((b.n || 0) > 0) - ((a.n || 0) > 0) || (b.n || 0) - (a.n || 0) || b.rs.size - a.rs.size || b.rows.length - a.rows.length;
    if (k === 'qty') return b.qty - a.qty;
    if (k === 'med') return b.med - a.med;
    if (k === 'nilai') return b.nilai - a.nilai;
    return b.rs.size - a.rs.size || b.rows.length - a.rows.length;
  });
  if (S.balik) list.reverse();
  return list;
}
function urlRab(r) { return r && r.id && String(r.id).length >= 20 ? 'https://drive.google.com/open?id=' + encodeURIComponent(r.id) : ''; }
function sumberHtml(r) {
  var kode = 'RAB ' + esc(r.kode), u = urlRab(r), pos = esc((r.tab ? 'tab ' + r.tab : '') + (r.baris ? ', baris ' + r.baris : ''));
  var k = u
    ? '<a class="kode tombol-rab" target="_blank" rel="noopener" href="' + esc(u) + '" data-pv="' + esc(u) + '" data-pvj="' + kode + '" title="Buka file RAB asli di Google Drive (perlu izin akses ke file itu)">' + kode + ' <span class="ikon" aria-hidden="true">\u2197</span></a>'
    : '<span class="kode tombol-rab nonaktif" aria-disabled="true" title="Kode file RAB. Tautan ke file belum tersedia">' + kode + '</span>';
  return k + '<div class="kecil" title="Posisi data di dalam file RAB">' + pos + '</div>';
}
function daftarLink(t) { return String(t || '').match(/https?:\/\/.*?(?=https?:\/\/|\s|$)/g) || []; }
function namaDariUrl(u) {
  var m = String(u).match(/katalog\.inaproc\.id\/([^\/?#]+)/i);
  return m ? m[1].replace(/-/g, ' ').replace(/\b\w/g, function (x) { return x.toUpperCase(); }) : String(u).replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
}
function slugProduk(u) {                       // nama produk dari tautan e-katalog: katalog.inaproc.id/<penyedia>/<produk>
  var m = String(u).match(/katalog\.inaproc\.id\/[^\/?#]+\/([^\/?#]+)/i), t = '';
  if (!m) return '';
  try { t = decodeURIComponent(m[1]); } catch (e) { t = m[1]; }
  return t.replace(/-/g, ' ').replace(/\b\w/g, function (x) { return x.toUpperCase(); });
}
function slugPenyedia(u) { var m = String(u).match(/katalog\.inaproc\.id\/([^\/?#]+)/i); return m ? m[1].toLowerCase() : ''; }
function acuanItem(u, label, judul, sub) {          // satu tautan acuan: klik = pratinjau di samping, Ctrl+klik = tab baru
  return '<span class="acuan"><a class="pv" href="' + esc(u) + '" target="_blank" rel="noopener" data-pv="' + esc(u) + '" data-pvj="' + esc(judul || label) +
    '" title="Klik: buka di jendela samping (dipakai ulang untuk tautan berikutnya). Ctrl+klik: tab baru. Shift+klik: tampilkan di halaman (hanya jika situsnya mengizinkan). ' + esc(u) + '">' + esc(label) + '</a>' +
    '<a class="pv-luar" href="' + esc(u) + '" target="_blank" rel="noopener" title="Buka di tab baru" aria-label="Buka di tab baru">\u2197</a></span>' +
    (sub ? '<div class="kecil" title="Nama produk di tautan e-katalog">' + esc(sub) + '</div>' : '');
}
function acuanHtml(r) {                        // tautan = kolom Link (Q) di Data_Bersih, nama = kolom Penyedia (R)
  var L = uniq(daftarLink(r.link));
  if (!L.length) return esc(r.penyedia);
  var konteks = r.rs + ((r.asal || r.produk) ? ' \u00b7 ' + (r.asal || r.produk) : '');
  return L.map(function (u, i) {
    var nm = i === 0 && r.penyedia ? r.penyedia : namaDariUrl(u), pr = slugProduk(u);
    return acuanItem(u, nm, nm + ' \u2014 ' + konteks, pr && pr !== nm ? pr : '');
  }).join('');
}
function penyediaHtml(r) { return acuanHtml(r); }

/* ---------------- dropdown centang ---------------- */
function ddBangun(host) {
  var k = host.dataset.dd.split('.')[1], j = DDJ[k];
  host.innerHTML = '<details class="dd"><summary><span>' + esc(j) + '</span><b data-info></b></summary><div class="dd-isi">' +
    '<input type="search" data-ddcari placeholder="Cari…" aria-label="Cari ' + esc(j) + '">' +
    '<div class="mini-aksi"><button type="button" class="tautan" data-ddsemua>Pilih yang tampil</button><button type="button" class="tautan" data-ddkosong>Kosongkan</button></div>' +
    '<div class="daftar" data-list></div></div></details>';
}
function ddOpsi(sc, key) {
  var st = sc === 'S' ? S : SH, m = {};
  DATA.forEach(function (r) {
    if (sc === 'S' ? r.jenis !== S.jenis : (!SH.jenis.length || SH.jenis.indexOf(r.jenis) < 0)) return;
    var ok = true;
    for (var i = 0; i < FK.length; i++) {
      var k = FK[i];
      if (k !== key && st[k].length && st[k].indexOf(r[k]) < 0) { ok = false; break; }
    }
    m[r[key]] = (m[r[key]] || 0) + (ok ? 1 : 0);
  });
  return Object.keys(m).sort(function (a, b) { return a.localeCompare(b); }).map(function (v) { return { v: v, n: m[v] }; });
}
function ddPerbarui(host) {
  if (!host.firstChild) ddBangun(host);
  var p = host.dataset.dd.split('.'), st = p[0] === 'S' ? S : SH, k = p[1], sel = st[k];
  var cari = $('[data-ddcari]', host).value.trim().toLowerCase();
  var vis = ddOpsi(p[0], k).filter(function (o) { return !cari || o.v.toLowerCase().indexOf(cari) >= 0; });
  host._vis = vis.map(function (o) { return o.v; });
  $('[data-list]', host).innerHTML = vis.length ? vis.map(function (o) {
    return '<label title="' + esc(o.v + ' · ' + o.n + ' usulan') + '"><input type="checkbox" data-ddv="' + esc(o.v) + '"' + (sel.indexOf(o.v) >= 0 ? ' checked' : '') + '><span>' + esc(o.v) + '</span><span class="n">' + o.n + '</span></label>';
  }).join('') : '<div class="kosong">Tidak ada yang cocok.</div>';
  $('[data-info]', host).textContent = sel.length ? sel.length + ' dipilih' : 'Semua';
}
function ddUbah(host, fn) {
  var p = host.dataset.dd.split('.');
  fn(p[0] === 'S' ? S[p[1]] : SH[p[1]]);
  if (p[0] === 'S') { S.buka = null; S.band = null; tampil.produk = 60; tampil.data = 200; tampil.peluang = 60; render(); } else renderBagikan();
}

/* ---------------- render: filter ---------------- */
function renderFilter() {
  var nAktif = FK.filter(function (k) { return S[k].length; }).length;
  $('.filter-lipat > summary').textContent = 'Filter' + (nAktif ? ' (' + nAktif + ' aktif)' : '');
  $$('#filter [data-dd]').forEach(ddPerbarui);
  $('#edges').value = S.edges.join(', ');
  $('#edges').classList.toggle('dinamis', S.gmode !== 'manual');
  $$('input[name=gmode]').forEach(function (i) { i.checked = i.value === S.gmode; });
  $('#gInfo').textContent = S.gmode === 'manual' ? 'Batas ditulis sendiri, dalam juta rupiah, dipisah koma.' : S.gcatatan;
  $('#presetG').style.display = S.gmode === 'manual' ? '' : 'none';
  $$('input[name=jenis]').forEach(function (i) {
    i.checked = i.value === S.jenis;
    i.closest('label').style.display = ADA_JENIS.indexOf(i.value) >= 0 ? '' : 'none';
  });
  $$('input[name=ukur]').forEach(function (i) { i.checked = i.value === S.ukur; });
  $$('input[name=pajak]').forEach(function (i) { i.checked = i.value === S.pajak; });
  $('#cari').value = S.q; $('#kami').value = S.kami;
  $('#lblGap').style.display = INT && S.jenis === 'Alat Kesehatan' && S.tab === 'produk' ? '' : 'none';
  $('#lblUrut').style.display = S.tab === 'produk' ? '' : 'none';
  var opP = $('#urut option[value=punya]');
  if (opP) { opP.hidden = opP.disabled = !punyaKatalog(); if (opP.disabled && S.urut === 'punya') S.urut = 'rs'; }
  $('#urut').value = S.urut;
  $$('.tab button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === S.tab ? 'true' : 'false'); });
}

/* ---------------- render: ringkasan ---------------- */
function renderRingkas(rows) {
  var rs = new Set(rows.map(function (r) { return r.rs; }));
  var prov = new Set(rows.map(function (r) { return r.prov; }));
  var prod = new Set(rows.map(function (r) { return r.produk; }));
  var qty = rows.reduce(function (a, r) { return a + r.qty; }, 0);
  var nilai = rows.reduce(function (a, r) { return a + r.total; }, 0);
  function k(b, s) { return '<div><b>' + b + '</b><span>' + s + '</span></div>'; }
  $('#ringkas').innerHTML = k(ni.format(rs.size), 'RS') + k(ni.format(prov.size), 'provinsi') + k(ni.format(prod.size), 'produk baku') +
    k(ni.format(rows.length), 'usulan') + k(ni.format(qty), 'unit') + k(rp(nilai), 'total nilai');
  var c = [S.jenis];
  FK.forEach(function (key) { if (S[key].length) c.push(DDJ[key] + ': ' + banyak(S[key])); });
  if (S.q) c.push('Cari: ' + S.q);
  if (INT && S.kami && S.jenis === 'Alat Kesehatan' && S.tab === 'produk') c.push(S.kami === 'hanya' ? 'Hanya produk kami' : 'Belum ada produk kami');
  $('#chipAktif').innerHTML = c.map(function (x) { return '<span class="c">' + esc(x) + '</span>'; }).join('');
}

/* ---------------- render: tangga harga ---------------- */
function tangga(a, besar, pinsData) {
  var e = a.edges, n = a.band.length, mx = Math.max.apply(null, a.band.concat([1])), lab = bandLabels(e);
  var html = '<div class="tangga' + (besar ? ' besar' : '') + '"' + (besar ? '' : ' aria-hidden="true"') + '>';
  for (var i = 0; i < n; i++) {
    var hgt = a.band[i] ? Math.max(8, Math.round(a.band[i] / mx * 100)) : 2;
    var pins = '';
    (pinsData || []).forEach(function (p) {
      if (bandIdx(p.h, e) === i) {
        var lo = i === 0 ? 0 : e[i - 1] * 1e6, hi = i === n - 1 ? Math.max(p.h, lo * 2) : e[i] * 1e6;
        var pos = Math.min(94, Math.max(6, (p.h - lo) / Math.max(1, hi - lo) * 100));
        pins += '<i class="pin" style="left:' + pos.toFixed(0) + '%" title="' + esc(p.nama + ' · ' + rpPenuh(p.h)) + '"></i>';
      }
    });
    if (besar) {
      html += '<button type="button" class="k' + (S.band === i ? ' dipilih' : '') + '" data-band="' + i + '" style="height:' + hgt + '%;background:' + ramp(i, n) + '" aria-label="' + esc(lab[i] + ': ' + a.band[i]) + '" title="' + esc('Golongan ' + lab[i] + ': ' + a.band[i] + (S.ukur === 'unit' ? ' unit' : ' usulan') + '. Klik untuk menyaring daftar di bawah.') + '"><span class="jml">' + (a.band[i] || '') + '</span>' + pins + '</button>';
    } else {
      html += '<div class="k" title="' + esc(lab[i] + ': ' + a.band[i]) + '" style="height:' + hgt + '%;background:' + ramp(i, n) + '">' + pins + '</div>';
    }
  }
  html += '</div>';
  if (besar) html += '<div class="label-tangga">' + lab.map(function (l) { return '<span>' + esc(l) + '</span>'; }).join('') + '</div>';
  return html;
}
function pinsDari(namaBaku) {
  return cocok(namaBaku).daftar.map(function (p) { return { nama: p.nama, h: hargaSendiri(p) }; }).filter(function (p) { return p.h > 0; });
}
function punyaKatalog() { return INT && S.jenis === 'Alat Kesehatan' && PRODUK.length > 0; }

/* ---------------- render: tab produk ---------------- */
function renderProduk(rows) {
  var list = agregat(rows), pk = punyaKatalog();
  list.forEach(function (a) { a.n = pk ? cocok(a.nama).daftar.length : 0; });
  if (S.kami && pk) list = list.filter(function (a) { return S.kami === 'hanya' ? a.n > 0 : a.n === 0; });
  urutkan(list);
  if (!list.length) { $('#panel').innerHTML = '<div class="kosong-besar"><b>Tidak ada produk yang cocok</b>Longgarkan filter atau kata pencarian.</div>'; return; }
  var bagian = list.slice(0, tampil.produk);
  var h = '<div class="kepala-produk"><span>Produk</span><span class="num">RS</span><span class="num">Unit</span><span class="k4">Harga min – tengah – maks</span><span class="k5">Sebaran per golongan harga' + (S.ukur === 'unit' ? ' (unit)' : '') + '</span></div>';
  bagian.forEach(function (a) {
    var terbuka = S.buka === a.nama;
    h += '<details class="baris-produk" data-produk="' + esc(a.nama) + '"' + (terbuka ? ' open' : '') + '><summary>' +
      '<div class="nama">' + esc(a.nama) + (a.n ? '<br><span class="lencana">' + a.n + ' produk kami</span>' : '') + '</div>' +
      '<div class="num">' + a.rs.size + '</div><div class="num">' + ni.format(a.qty) + '</div>' +
      '<div class="rentang">' + (a.min ? rp(a.min) + ' – ' + rp(a.max) + '<small>tengah ' + rp(a.med) + '</small>' : '-') + '</div>' +
      '<div>' + tangga(a, false, pk ? pinsDari(a.nama) : []) + '</div></summary>' +
      '<div class="detail" data-detail="1">' + (terbuka ? detail(a, pk) : '') + '</div></details>';
  });
  if (list.length > bagian.length) h += '<button type="button" class="btn lanjut" id="lanjutProduk">Tampilkan ' + Math.min(60, list.length - bagian.length) + ' lagi (sisa ' + (list.length - bagian.length) + ')</button>';
  $('#panel').innerHTML = h;
}
function detail(a, pk) {
  var rows = a.rows.slice().sort(function (x, y) { return y.harga - x.harga; });
  var lab = bandLabels(a.edges);
  var tampilRows = S.band === null ? rows : rows.filter(function (r) { return r.harga > 0 && bandIdx(r.harga, a.edges) === S.band; });
  var c = pk ? cocok(a.nama) : { daftar: [], manual: false };
  var pins = c.daftar.map(function (p) { return { nama: p.nama, h: hargaSendiri(p) }; }).filter(function (p) { return p.h > 0; });
  var h = '<section><h3>Sebaran harga usulan' + (S.band !== null ? ' · golongan ' + esc(lab[S.band]) : '') + '</h3>' + tangga(a, true, pins) +
    '<p class="bantu">Klik batang untuk menyaring daftar usulan di bawah' + (pins.length ? '. Penanda kuning = harga produk kami.' : '.') + '</p></section>';
  h += '<section class="statistik"><div><b>' + a.rows.length + '</b>usulan</div><div><b>' + a.rs.size + '</b>RS</div><div><b>' + ni.format(a.qty) + '</b>unit</div>' +
    '<div><b>' + rp(a.min) + '</b>harga terendah</div><div><b>' + rp(a.med) + '</b>harga tengah</div><div><b>' + rp(a.max) + '</b>harga tertinggi</div><div><b>' + rp(a.nilai) + '</b>total nilai</div></section>';
  h += '<section class="khusus khusus-edit"><label>Golongan khusus produk ini (jt): <input type="text" data-khusus="' + esc(a.nama) + '" value="' + esc(S.khusus[a.nama] ? S.khusus[a.nama].join(', ') : '') + '" placeholder="' + esc(S.edges.join(', ')) + '"></label>' +
    (S.khusus[a.nama] ? '<button type="button" class="tautan" data-hapus-khusus="' + esc(a.nama) + '">Pakai golongan umum</button>' : '') + '</section>';
  if (INT && S.jenis === 'Alat Kesehatan') {
    h += '<section><h3>Perbandingan dengan produk sendiri<span class="tag">' + (c.manual ? 'pilihan manual' : 'cocok otomatis') + '</span></h3>';
    if (!PRODUK.length) h += '<p class="kosong-info">Daftar produk sendiri kosong.</p>';
    else {
      if (c.daftar.length) {
        h += '<table class="banding"><thead><tr><th>Produk kami</th><th class="num">Harga</th><th>Golongan</th><th class="num">Usulan RS ≥ harga kami</th><th></th></tr></thead><tbody>';
        var bukaLain = !!lainBuka[a.nama];
        c.daftar.forEach(function (p, ip) {
          if (ip >= BATAS_BANDING && !bukaLain) return;
          var hs = hargaSendiri(p), n = a.rows.filter(function (r) { return r.harga >= hs; }).length, tot = a.rows.filter(function (r) { return r.harga > 0; }).length;
          h += '<tr><td>' + (p.url ? '<a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.nama) + '</a>' : esc(p.nama)) + (p.status && p.status !== 'ACTIVE' ? '<span class="tag">' + esc(p.status.toLowerCase().replace('_', ' ')) + '</span>' : '') + '</td>' +
            '<td class="num">' + rpPenuh(hs) + '</td><td>' + esc(bandLabels(a.edges)[bandIdx(hs, a.edges)]) + '</td>' +
            '<td class="num">' + (tot ? n + ' dari ' + tot + ' (' + Math.round(n * 100 / tot) + '%)' : '-') + '</td>' +
            '<td><button type="button" class="x" data-lepas="' + esc(p.nama) + '" aria-label="Lepas ' + esc(p.nama) + '">×</button></td></tr>';
        });
        h += '</tbody></table>';
        if (c.daftar.length > BATAS_BANDING) h += '<button type="button" class="tautan lainnya" data-lainnya="' + esc(a.nama) + '" aria-expanded="' + bukaLain + '">' + (bukaLain ? 'Tampilkan ' + BATAS_BANDING + ' saja' : 'Lainnya (' + (c.daftar.length - BATAS_BANDING) + ')') + '</button>';
        h += '<p class="bantu">Persentase tinggi berarti harga kami di bawah banyak anggaran usulan RS.</p>';
      } else h += '<p class="kosong-info">' + (c.manual ? 'Ditandai bukan produk kami. Tidak dihitung di Peluang.' : 'Belum ada produk kami yang cocok. Pilih manual di bawah bila ada.') + '</p>';
      h += '<div class="pilih-sendiri"><input type="text" list="dlTambah" autocomplete="off" data-tambah="' + esc(a.nama) + '" aria-label="Tambah produk sendiri" placeholder="Ketik nama produk sendiri…"><datalist id="dlTambah">' +
        PRODUK.filter(function (p) { return CFG.kategoriDiabaikan.indexOf(p.kat) < 0; }).map(function (p) { return '<option value="' + esc(p.nama) + '">' + esc(p.nama + labelStatus(p)) + '</option>'; }).join('') + '</datalist>' +
        (c.daftar.length ? '<button type="button" class="tautan" data-tanpa="' + esc(a.nama) + '">Bukan produk kami</button>' : '') +
        (c.manual ? '<button type="button" class="tautan" data-auto="' + esc(a.nama) + '">Kembali ke otomatis</button>' : '') + '</div>' +
        '<p class="bantu">Pilihan manual tersimpan di sheet Peta_Banding dan berlaku untuk semua.</p>';
    }
    h += '</section>';
  }
  h += '<section><h3>Daftar usulan (' + perRS(tampilRows).length + ' baris RS, ' + ni.format(tampilRows.reduce(function (a, x) { return a + x.qty; }, 0)) + ' unit)</h3>' + (INT ? '<div class="pilih-sendiri"><input type="text" list="dlKelompok" autocomplete="off" data-tujuan placeholder="Kelompok tujuan, mis. ECG 12 Channel"><datalist id="dlKelompok">' +
    Array.from(new Set(DATA.map(function (r) { return r.produk; }))).sort().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') +
    '</datalist> <button type="button" class="tautan" data-pindah>Pindahkan yang dicentang</button></div>' : '') + '<div class="tabel-bungkus"><table class="tabel"><thead><tr>' + (INT ? '<th><input type="checkbox" data-semua aria-label="Pilih semua"></th>' : '') + '<th>RS</th><th>Provinsi</th><th>Ruangan</th><th class="num">Qty</th><th class="num">Harga satuan</th><th>Golongan</th><th>Penyedia acuan</th><th>Sumber RAB</th></tr></thead><tbody>' +
    perRS(tampilRows).slice(0, 200).map(function (r) {
      return '<tr>' + (INT ? '<td><input type="checkbox" data-pilih="' + esc(r.kunci.join('~~')) + '" aria-label="Pilih usulan"></td>' : '') + '<td>' + esc(r.rs) + '<div class="kecil">' + esc(r.kab) + '</div></td><td>' + esc(r.prov) + '</td><td>' + esc(r.ruang) + (r.sub ? '<div class="kecil">' + esc(r.sub) + '</div>' : '') + '</td><td class="num">' + ni.format(r.qty) + ' ' + esc(r.satuan) + '</td><td class="num">' + rpPenuh(r.harga) + '</td><td>' + esc(r.harga > 0 ? bandLabels(a.edges)[bandIdx(r.harga, a.edges)] : '-') + '</td><td>' + penyediaHtml(r) + '</td><td>' + sumberHtml(r) + '</td></tr>';
    }).join('') + '</tbody></table></div>' + (perRS(tampilRows).length > 200 ? '<p class="bantu">Menampilkan 200 pertama. Unduh Excel untuk semuanya.</p>' : '') + '</section>';
  return h;
}

/* ---------------- render: tab ruangan ---------------- */
function renderRuangan(rows) {
  if (!rows.length) { $('#panel').innerHTML = '<div class="kosong-besar"><b>Tidak ada data</b>Longgarkan filter.</div>'; return; }
  var g = {};
  rows.forEach(function (r) { (g[r.ruang] || (g[r.ruang] = [])).push(r); });
  var keys = Object.keys(g).sort(function (a, b) { return g[b].length - g[a].length; });
  $('#panel').innerHTML = keys.map(function (k) {
    var rs = g[k], rsSet = new Set(rs.map(function (r) { return r.rs; }));
    var agg = urutkan(agregat(rs)).slice(0, 60);
    return '<details class="ruang"><summary><b>' + esc(k) + '</b><span>' + rsSet.size + ' RS · ' + rs.length + ' usulan · ' + rp(rs.reduce(function (a, r) { return a + r.total; }, 0)) + '</span></summary><div class="dalam"><div class="tabel-bungkus"><table class="tabel"><thead><tr><th>Produk</th><th class="num">RS</th><th class="num">Unit</th><th class="num">Harga tengah</th><th class="num">Total nilai</th></tr></thead><tbody>' +
      agg.map(function (a) { return '<tr><td>' + esc(a.nama) + '</td><td class="num">' + a.rs.size + '</td><td class="num">' + ni.format(a.qty) + '</td><td class="num">' + rp(a.med) + '</td><td class="num">' + rp(a.nilai) + '</td></tr>'; }).join('') +
      '</tbody></table></div></div></details>';
  }).join('');
}

/* ---------------- render: tab data ---------------- */
function renderData(rows) {
  if (!rows.length) { $('#panel').innerHTML = '<div class="kosong-besar"><b>Tidak ada data</b>Longgarkan filter.</div>'; return; }
  var r2 = rows.slice().sort(function (a, b) { return a.prov.localeCompare(b.prov) || a.rs.localeCompare(b.rs) || a.ruang.localeCompare(b.ruang); });
  var bagian = r2.slice(0, tampil.data);
  $('#panel').innerHTML = '<div class="tabel-bungkus"><table class="tabel"><thead><tr><th>Provinsi</th><th>RS</th><th>Ruangan</th><th>Produk</th><th class="num">Qty</th><th class="num">Harga satuan</th><th class="num">Total</th><th>Golongan</th><th>Sumber RAB</th></tr></thead><tbody>' +
    bagian.map(function (r) {
      return '<tr><td>' + esc(r.prov) + '</td><td>' + esc(r.rs) + '</td><td>' + esc(r.ruang) + '</td><td>' + esc(r.produk) + (r.asal && r.asal !== r.produk ? '<div class="kecil">' + esc(r.asal) + '</div>' : '') + '</td><td class="num">' + ni.format(r.qty) + ' ' + esc(r.satuan) + '</td><td class="num">' + rpPenuh(r.harga) + '</td><td class="num">' + rpPenuh(r.total) + '</td><td>' + esc(r.harga > 0 ? bandLabels(S.edges)[bandIdx(r.harga, S.edges)] : '-') + '</td><td>' + sumberHtml(r) + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
    (r2.length > bagian.length ? '<button type="button" class="btn lanjut" id="lanjutData">Tampilkan ' + Math.min(200, r2.length - bagian.length) + ' lagi (sisa ' + (r2.length - bagian.length) + ')</button>' : '');
}

/* ---------------- peluang (hanya mode internal) ---------------- */
var STATUS = { ada: 'Ada pasar', kecil: 'Pasar kecil', mahal: 'Anggaran di bawah harga kami', tidak: 'Tidak ada pasar' };
var INDEKS = { tinggi: 'Tinggi', sedang: 'Sedang', rendah: 'Rendah', tidak: '–' };
var INDEKS_PANJANG = { tinggi: 'Peluang tinggi', sedang: 'Peluang sedang', rendah: 'Peluang rendah', tidak: 'Belum ada usulan' };
var PIL_INDEKS = { tinggi: 'ada', sedang: 'kecil', rendah: 'mahal', tidak: 'tidak' };   // memakai warna pil status yang sudah ada
var BATAS_LIST = 2, BATAS_PERIKSA = 10, BATAS_KOREKSI = 5;

function kunciR(r) { return r.id + '|' + r.tab + '|' + r.baris; }       // identitas satu usulan (sama dengan kunci di sheet Koreksi_Usulan)
function kunciAuto(nama) {      // nama dasar: sebelum " + ", " WITH ", atau tanda kurung varian di ujung
  var x = String(nama).toUpperCase().trim().split(/\s\+\s|\sWITH\s|\s\+$/)[0];
  x = x.replace(/\s*\((?=WITH\b|\d)[^)]*\)?\s*$/, '').replace(/\s+/g, ' ').trim();
  return x || String(nama).toUpperCase().trim();
}
function kunciKel(nama) { return KEL[nama] || kunciAuto(nama); }
function kuantil(a, q) {
  if (!a.length) return 0;
  var s = a.slice().sort(function (x, y) { return x - y; }), i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
function bulat(v) { return Math.floor(v / 10000) * 10000; }
function produkBerharga() {
  return PRODUK.filter(function (p) { return CFG.kategoriDiabaikan.indexOf(p.kat) < 0 && hargaSendiri(p) > 0; });
}
function produkAktif() {        // yang ikut dihitung: produk aktif, ditambah yang dipilih sendiri
  var pilih = {};
  Object.keys(PETA).forEach(function (b) { PETA[b].forEach(function (n) { pilih[n] = 1; }); });
  Object.keys(KOR).forEach(function (k) { if (KOR[k].s !== 'BUKAN') pilih[KOR[k].p] = 1; });
  Object.keys(KEL).forEach(function (n) { pilih[n] = 1; });
  return produkBerharga().filter(function (p) { return aktif(p) || pilih[p.nama]; });
}
function targetProduk(r, cb) {   // produk kami yang menjadi padanan satu usulan: koreksi operator lebih dulu, lalu pencocokan otomatis / pemetaan baku
  var k = KOR[kunciR(r)];
  if (k) return k.s === 'BUKAN' ? [] : (PROD_BY[k.p] ? [PROD_BY[k.p]] : []);
  return cb[r.produk] || (cb[r.produk] = cocok(r.produk).daftar);
}
// jenis barang (untuk membandingkan produk sejenis); urutan penting: yang lebih khusus lebih dulu
var JENIS_BARANG = [
  [/^MEDICINE CUP|THERMAL PAPER|MOUTHPIECE/, 'Aksesori & habis pakai'],
  [/CENTRAL MONITOR/, 'Central monitor'], [/PATIENT SIMULATOR|NIBP SIMULATOR|SPO2 SIMULATOR/, 'Simulator alat'],
  [/PATIENT MONITOR/, 'Patient monitor'], [/PULSE OXIMETER|SPO2 MONITOR/, 'Pulse oximeter'],
  [/SYRINGE PUMP/, 'Syringe pump'], [/INFUSION PUMP/, 'Infusion pump'],
  [/INCUBATOR TRANSPORT/, 'Inkubator transport'], [/INCUBATOR/, 'Inkubator bayi'], [/PHOTOTHERAPY/, 'Fototerapi'],
  [/WARMER/, 'Infant warmer'], [/RESUSCITATOR/, 'Infant resuscitator'],
  [/HOLTER/, 'Holter'], [/ELECTROCARDIO|\bECG\b|\bEKG\b/, 'EKG'], [/ELECTROENCEPHALO|\bEEG\b/, 'EEG'],
  [/\bUSG\b|ULTRASOUND/, 'USG'], [/DOPPLER/, 'Doppler'], [/FETAL MONITOR/, 'Fetal monitor / CTG'],
  [/NEBULIZER/, 'Nebulizer'], [/SUCTION/, 'Suction'], [/OXYGEN CONCENTRATOR/, 'Oxygen concentrator'], [/DENTAL UNIT/, 'Dental unit'],
  [/LAMPU OPERASI/, 'Lampu operasi'], [/LAMPU PERIKSA/, 'Lampu periksa'],
  [/AIR STERILIZER/, 'Air sterilizer'], [/WATER STERILIZER/, 'Water sterilizer'], [/STERILI[SZ]/, 'Sterilisator'],
  [/(TIMBANGAN|SCALE).*(BAYI|BABY)/, 'Timbangan bayi'], [/TIMBANGAN|SCALE/, 'Timbangan'],
  [/THERMOMETER/, 'Termometer'], [/BLOOD PRESSURE|TENSI/, 'Tensimeter'], [/SPIROMETER/, 'Spirometer'], [/FILM VIEWER/, 'Film viewer']
];
function jenisBarang(nama) {
  var x = String(nama).toUpperCase();
  for (var i = 0; i < JENIS_BARANG.length; i++) if (JENIS_BARANG[i][0].test(x)) return JENIS_BARANG[i][1];
  return 'Lainnya';
}
function peluang(rows) {         // -> daftar keluarga produk kami beserta hitungannya
  var batas = 1 - S.tol / 100, fam = {}, urutan = [], cb = {};
  produkAktif().forEach(function (p) {
    var k = kunciKel(p.nama), f = fam[k];
    if (!f) { f = fam[k] = { key: k, members: [], rows: [] }; urutan.push(k); }
    f.members.push(p);
  });
  rows.forEach(function (r) {
    if (r.jenis !== 'Alat Kesehatan' || !(r.harga > 0)) return;
    var sudah = {};
    targetProduk(r, cb).forEach(function (p) {
      var k = kunciKel(p.nama), f = fam[k];
      if (!f || sudah[k]) return;
      sudah[k] = 1; f.rows.push(r);
    });
  });
  return urutan.map(function (k) { return hitungKel(fam[k], batas); });
}
function hitungKel(f, batas) {
  f.members.sort(function (a, b) { return hargaSendiri(a) - hargaSendiri(b) || a.nama.length - b.nama.length; });
  var hs = f.members.map(hargaSendiri);
  f.nama = f.members.reduce(function (m, p) { return p.nama.length < m.nama.length ? p : m; }).nama;    // nama internal terpendek = varian dasar
  f.stok = f.members.reduce(function (a, p) { return a + (p.stok || 0); }, 0);
  f.hmin = hs[0]; f.hmaks = hs[hs.length - 1]; f.lantai = f.hmin * batas;
  f.varian = f.members.map(function (p, i) { return { p: p, hk: hs[i], rows: [], rs: new Set(), unit: 0 }; });
  f.ok = []; f.bawah = []; f.all = f.rows;
  f.rows.forEach(function (r) {   // tiap usulan dipasangkan ke varian termahal yang anggarannya masih cukup
    var idx = -1;
    for (var i = f.varian.length - 1; i >= 0; i--) if (r.harga >= f.varian[i].hk * batas) { idx = i; break; }
    if (idx < 0) { f.bawah.push(r); return; }
    var v = f.varian[idx]; v.rows.push(r); v.rs.add(r.rs); v.unit += r.qty; f.ok.push(r);
  });
  f.rsAll = new Set(f.all.map(function (r) { return r.rs; }));
  f.rsOk = new Set(f.ok.map(function (r) { return r.rs; }));
  var hg = f.all.map(function (r) { return r.harga; });
  f.med = median(hg); f.p25 = kuantil(hg, 0.25); f.p75 = kuantil(hg, 0.75);
  f.cakupan = f.all.length ? f.ok.length / f.all.length : 0;
  f.unitOk = f.ok.reduce(function (a, r) { return a + r.qty; }, 0);
  f.nilai = f.varian.reduce(function (a, v) { return a + v.unit * v.hk; }, 0);       // potensi: unit yang cukup x harga kami
  f.jb = jenisBarang(f.nama);
  f.kurang = f.all.length && f.med < f.lantai ? f.lantai - f.med : 0;
  f.saran50 = f.all.length ? bulat(f.med) : 0;          // harga tertinggi yang masih menjangkau separuh usulan
  var cum = 0, best = 0; f.saranMaks = 0;
  f.all.slice().sort(function (a, b) { return b.harga - a.harga; }).forEach(function (r) {   // harga x unit yang cukup terbesar
    cum += r.qty || 1;
    var p = r.harga;
    if (p * cum > best) { best = p * cum; f.saranMaks = bulat(p); }
  });
  f.status = !f.all.length ? 'tidak' : !f.ok.length ? 'mahal' : f.rsOk.size >= S.minrs ? 'ada' : 'kecil';
  f.indeks = !f.all.length ? 'tidak' : (f.rsOk.size >= S.minrs && f.cakupan * 100 >= S.tinggi) ? 'tinggi' : (f.rsOk.size >= 1 && f.cakupan >= 0.3) ? 'sedang' : 'rendah';
  return f;
}
function lainTombol(kunci, n, batas) {
  if (n <= batas) return '';
  var b = !!lainBuka[kunci];
  return '<button type="button" class="tautan lainnya" data-lain="' + esc(kunci) + '" aria-expanded="' + b + '">' + (b ? 'Tampilkan ' + batas + ' saja' : 'Lainnya (' + (n - batas) + ')') + '</button>';
}
function lainBatas(kunci, batas) { return lainBuka[kunci] ? Infinity : batas; }
function daftarProdukOpsi() {   // dlProduk: untuk mencari; dlSemua: untuk memasangkan (termasuk yang belum aktif)
  function opsi(p) { return '<option value="' + esc(p.nama) + '">' + esc(labelStatus(p)) + '</option>'; }
  return '<datalist id="dlProduk">' + produkAktif().map(opsi).join('') + '</datalist><datalist id="dlSemua">' + produkBerharga().map(opsi).join('') + '</datalist>';
}
var KOMP = {}, KOMP_ADA = false;                           // dikirim spy ke Sheet kompetitor (tab KOMPETITOR), dibaca lewat API
var UN_KITA = CFG.usernameKita || 'pt-sinko-prima-alloy-kzwt';
function pantauHtml(key) {
  if (key === UN_KITA) return '<span class="pil s-ada">produk kami</span>';
  var k = KOMP[key];
  if (!k) return '<span class="pil s-tidak" title="Penyedia ini belum ada di daftar kompetitor spy">belum dipantau</span>';
  var p = [k.diawasi ? '<span class="pil s-ada">diawasi</span>' : '<span class="pil s-tidak">tidak diawasi</span>'];
  if (k.baru30) p.push('<span class="pil s-kecil" title="Produk baru dalam 30 hari terakhir">' + k.baru30 + ' produk baru</span>');
  if (k.ubah30) p.push('<span class="pil s-mahal" title="Perubahan harga dalam 30 hari terakhir">' + k.ubah30 + ' harga berubah</span>');
  if (k.kelas) p.push('<span class="kecil">' + esc(k.kelas) + (k.dasar ? ' · ' + esc(k.dasar) : '') + '</span>');
  return p.join(' ');
}
function kompetitorHtml(rows) {   // produk & penyedia kompetitor yang paling sering dijadikan acuan harga oleh RS (kolom Link dan Penyedia di RAB); baris bisa dibuka untuk rincian
  var P = {}, V = {}, nBaris = 0, nTanpa = 0;
  function kunciUrl(u) { return String(u).replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase(); }
  rows.forEach(function (r) {
    if (r.jenis !== 'Alat Kesehatan') return;
    nBaris++;
    var L = uniq(daftarLink(r.link).filter(function (u) { return /^https?:\/\//i.test(u); }));
    if (!L.length) { nTanpa++; return; }
    var sudahV = {};
    L.forEach(function (u, i) {
      var kp = kunciUrl(u), kv = slugPenyedia(u) || kp.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
      var nmV = i === 0 && r.penyedia ? r.penyedia : namaDariUrl(u);
      var p = P[kp] || (P[kp] = { key: kp, url: u, nama: slugProduk(u) || namaDariUrl(u), vendor: nmV, kv: kv, hg: [], rs: new Set(), qty: 0, nilai: 0, baku: {}, rows: [] });
      p.hg.push(r.harga); p.rs.add(r.rs); p.qty += r.qty; p.nilai += r.total; p.rows.push(r);
      var bk = r.produk || r.asal || '';
      if (bk) p.baku[bk] = (p.baku[bk] || 0) + 1;
      var v = V[kv] || (V[kv] = { key: kv, nama: nmV, hg: [], rs: new Set(), qty: 0, nilai: 0, prod: [] });
      if (!sudahV[kv]) { sudahV[kv] = 1; v.hg.push(r.harga); v.rs.add(r.rs); v.qty += r.qty; v.nilai += r.total; }   // satu usulan dihitung sekali per penyedia
      if (v.prod.indexOf(p) < 0) v.prod.push(p);
    });
  });
  var urutP = function (a, b) { return b.hg.length - a.hg.length || b.rs.size - a.rs.size || b.qty - a.qty; };
  var pk = Object.keys(P).map(function (k) { return P[k]; }).sort(urutP);
  var vk = Object.keys(V).map(function (k) { return V[k]; }).sort(urutP);
  var judul = '<h3 class="sub-judul">Produk kompetitor yang paling sering diacu RS</h3>';
  if (!pk.length) return judul + '<p class="kosong-info">Tidak ada usulan alat kesehatan pada filter ini yang mencantumkan tautan produk acuan.</p>';
  var med = function (o) { return median(o.hg.filter(function (x) { return x > 0; })); };
  var panah = function (buka) { return buka ? '\u25BE ' : '\u25B8 '; };
  var h = judul + '<p class="bantu">Dihitung dari tautan acuan e-katalog di RAB pada filter yang aktif: ' + ni.format(nBaris - nTanpa) + ' dari ' + ni.format(nBaris) + ' usulan alat kesehatan mencantumkan acuan. Satu usulan dihitung sekali per produk. Klik nama untuk melihat rinciannya. Harga tengah adalah anggaran RS yang mengacu ke produk itu, bukan daftar harga resmi penyedia.</p>';

  // rincian produk: daftar usulan RS yang mengacu ke produk itu
  function rincianProduk(o) {
    var kk = 'kd:pl:' + o.key, bt = lainBatas(kk, 20);
    var rs = o.rows.slice().sort(function (a, b) { return b.total - a.total; });
    return '<div class="tabel-bungkus"><table class="tabel"><thead><tr><th>RS</th><th>Ruangan</th><th>Produk baku / nama asal</th><th class="num">Qty</th><th class="num">Harga satuan</th><th class="num">Total</th><th>Sumber RAB</th></tr></thead><tbody>' +
      rs.slice(0, bt).map(function (r) {
        return '<tr><td>' + esc(r.rs) + '<div class="kecil">' + esc(r.kab) + (r.prov ? ', ' + esc(r.prov) : '') + '</div></td><td>' + esc(r.ruang) + '</td><td>' + esc(r.produk) + (r.asal && r.asal !== r.produk ? '<div class="kecil">' + esc(r.asal) + '</div>' : '') + '</td><td class="num">' + ni.format(r.qty) + '</td><td class="num">' + rp(r.harga) + '</td><td class="num">' + rp(r.total) + '</td><td>' + sumberHtml(r) + '</td></tr>';
      }).join('') + '</tbody></table></div>' + lainTombol(kk, rs.length, 20);
  }
  // rincian penyedia: semua produk penyedia itu yang disebut RS, beserta volumenya
  function rincianPenyedia(v) {
    var kk = 'kd:vl:' + v.key, bt = lainBatas(kk, 20);
    var L = v.prod.slice().sort(urutP);
    return '<div class="tabel-bungkus"><table class="tabel"><thead><tr><th>Produk yang disebut</th><th class="num">Usulan</th><th class="num">RS</th><th class="num">Unit</th><th class="num">Harga tengah di RAB</th><th class="num">Total nilai</th><th>Paling sering untuk produk baku</th></tr></thead><tbody>' +
      L.slice(0, bt).map(function (o) {
        var bk = Object.keys(o.baku).sort(function (a, b) { return o.baku[b] - o.baku[a]; }).slice(0, 3).map(function (n) { return esc(n) + ' (' + o.baku[n] + ')'; }).join(', ');
        return '<tr><td>' + acuanItem(o.url, o.nama, o.vendor + ' \u2014 ' + o.nama, '') + '</td><td class="num">' + o.hg.length + '</td><td class="num">' + o.rs.size + '</td><td class="num">' + ni.format(o.qty) + '</td><td class="num">' + rp(med(o)) + '</td><td class="num">' + rp(o.nilai) + '</td><td>' + (bk || '\u2013') + '</td></tr>';
      }).join('') + '</tbody></table></div>' + lainTombol(kk, L.length, 20);
  }

  var bp = lainBatas('komp:produk', 10);
  h += '<div class="tabel-bungkus"><table class="tabel"><thead><tr><th>Produk kompetitor</th><th>Penyedia</th><th class="num">Usulan</th><th class="num">RS</th><th class="num">Unit</th><th class="num">Harga tengah di RAB</th><th>Paling sering untuk produk baku</th></tr></thead><tbody>' +
    pk.slice(0, bp).map(function (o) {
      var kb = 'kd:p:' + o.key, buka = !!lainBuka[kb];
      var bk = Object.keys(o.baku).sort(function (a, b) { return o.baku[b] - o.baku[a]; }).slice(0, 3).map(function (n) { return esc(n) + ' (' + o.baku[n] + ')'; }).join(', ');
      return '<tr><td><button type="button" class="tautan" data-lain="' + esc(kb) + '" aria-expanded="' + buka + '" title="Lihat RS dan volume yang mengacu ke produk ini">' + panah(buka) + esc(o.nama) + '</button><div class="kecil">' + acuanItem(o.url, 'Buka di e-katalog', o.vendor + ' \u2014 ' + o.nama, '') + '</div></td><td>' + esc(o.vendor) + '</td><td class="num">' + o.hg.length + '</td><td class="num">' + o.rs.size + '</td><td class="num">' + ni.format(o.qty) + '</td><td class="num">' + rp(med(o)) + '</td><td>' + (bk || '\u2013') + '</td></tr>' +
        (buka ? '<tr class="rinci"><td colspan="7" style="background:var(--panel)">' + rincianProduk(o) + '</td></tr>' : '');
    }).join('') + '</tbody></table></div>' + lainTombol('komp:produk', pk.length, 10);

  var bv = lainBatas('komp:penyedia', 10);
  var infoButa = '';
  if (KOMP_ADA) {
    var teratas = vk.filter(function (v) { return v.key !== UN_KITA; }).slice(0, 25);
    var buta = teratas.filter(function (v) { return !KOMP[v.key]; });
    infoButa = '<p class="bantu"><b>' + buta.length + ' dari ' + teratas.length + ' penyedia teratas belum ada di daftar kompetitor spy</b>' +
      (buta.length ? ': ' + buta.slice(0, 6).map(function (v) { return esc(v.nama); }).join(', ') + (buta.length > 6 ? ' dan lainnya' : '') : '') + '.</p>';
  }
  h += '<h3 class="sub-judul">Penyedia kompetitor yang paling sering diacu</h3><p class="bantu">Kode di bawah nama penyedia adalah bagian tautan e-katalog (katalog.inaproc.id/<i>kode</i>), bisa dipakai untuk memilih kompetitor yang dipantau.</p>' + infoButa + '<div class="tabel-bungkus"><table class="tabel"><thead><tr><th>Penyedia</th><th class="num">Usulan</th><th class="num">RS</th><th class="num">Produk berbeda</th><th class="num">Unit</th><th class="num">Total nilai</th><th class="num">Harga tengah di RAB</th>' + (KOMP_ADA ? '<th>Pantauan spy</th>' : '') + '</tr></thead><tbody>' +
    vk.slice(0, bv).map(function (v) {
      var kb = 'kd:v:' + v.key, buka = !!lainBuka[kb];
      return '<tr><td><button type="button" class="tautan" data-lain="' + esc(kb) + '" aria-expanded="' + buka + '" title="Lihat produk apa saja dari penyedia ini yang disebut RS, beserta volumenya">' + panah(buka) + esc(v.nama) + '</button><div class="kecil">' + esc(v.key) + '</div></td><td class="num">' + v.hg.length + '</td><td class="num">' + v.rs.size + '</td><td class="num">' + v.prod.length + '</td><td class="num">' + ni.format(v.qty) + '</td><td class="num">' + rp(v.nilai) + '</td><td class="num">' + rp(med(v)) + '</td>' + (KOMP_ADA ? '<td>' + pantauHtml(v.key) + '</td>' : '') + '</tr>' +
        (buka ? '<tr class="rinci"><td colspan="' + (KOMP_ADA ? 8 : 7) + '" style="background:var(--panel)">' + rincianPenyedia(v) + '</td></tr>' : '');
    }).join('') + '</tbody></table></div>' + lainTombol('komp:penyedia', vk.length, 10);
  return h;
}
function renderPeluang(rows) {
  if (S.jenis !== 'Alat Kesehatan') {
    $('#panel').innerHTML = '<div class="kosong-besar"><b>Peluang dihitung untuk alat kesehatan</b>Ganti jenis ke Alat kesehatan.</div>'; return;
  }
  if (['indeks', 'rs', 'nilai', 'nama'].indexOf(S.ps) < 0) S.ps = 'indeks';
  var qk = S.qk.trim().toLowerCase();
  var semua = peluang(rows);
  var list = qk ? semua.filter(function (f) { return f.members.some(function (p) { return p.nama.toLowerCase().indexOf(qk) >= 0; }); }) : semua;
  var jbAda = uniq(semua.map(function (f) { return f.jb; })).sort();
  if (S.jb && jbAda.indexOf(S.jb) < 0) S.jb = '';
  if (S.jb) list = list.filter(function (f) { return f.jb === S.jb; });
  var dipilih = S.banding.map(function (k) { return semua.filter(function (f) { return f.key === k; })[0]; }).filter(Boolean);
  S.banding = dipilih.map(function (f) { return f.key; });
  if (dipilih.length < 2) S.lihatBanding = false;
  var hit = { ada: 0, kecil: 0, mahal: 0, tidak: 0 };
  list.forEach(function (x) { hit[x.status]++; });
  var h = '<section class="par-peluang">' +
    '<label>Cari produk kami<input type="text" id="cariKel" list="dlProduk" autocomplete="off" placeholder="mis. fox pro" value="' + esc(S.qk) + '"></label>' +
    '<label>Jenis barang<select data-par="jb"><option value="">Semua jenis</option>' + jbAda.map(function (j) { return '<option' + (S.jb === j ? ' selected' : '') + '>' + esc(j) + '</option>'; }).join('') + '</select></label>' +
    '<label>Toleransi harga (%)<input type="number" min="0" max="50" step="1" data-par="tol" value="' + S.tol + '"></label>' +
    '<label>Minimal RS untuk "ada pasar"<input type="number" min="1" max="100" step="1" data-par="minrs" value="' + S.minrs + '"></label>' +
    '<label>Usulan yang cukup untuk peluang tinggi (%)<input type="number" min="10" max="100" step="5" data-par="tinggi" value="' + S.tinggi + '"></label>' +
    '<label>Urutkan<select data-par="ps"><option value="indeks"' + (S.ps === 'indeks' ? ' selected' : '') + '>Peluang tertinggi</option><option value="rs"' + (S.ps === 'rs' ? ' selected' : '') + '>Jumlah RS yang cukup</option><option value="nilai"' + (S.ps === 'nilai' ? ' selected' : '') + '>Potensi nilai terbesar</option><option value="nama"' + (S.ps === 'nama' ? ' selected' : '') + '>Nama A–Z</option></select></label></section>' + daftarProdukOpsi();
  h += '<p class="cat-asumsi"><b>Cara membaca.</b> Produk kami dikelompokkan menjadi <b>keluarga</b>: nama dasar sama, bedanya aksesori (+ trolley, + UPS, + probe). Usulan RS dianggap <b>cukup</b> bila harga satuannya ≥ harga varian kami dikurangi toleransi, dan dipasangkan ke varian termahal yang masih cukup. <b>Peluang</b> adalah indeks dari bukti di data RAB (jumlah RS dan persentase usulan yang cukup), <b>bukan probabilitas menang</b>, karena data ini tidak memuat hasil tender. Data tidak memuat waktu, jadi "tren" di sini berarti posisi dan sebaran anggaran terhadap harga kami. Hanya produk aktif yang dicocokkan otomatis; produk lain ikut bila Anda memilihnya sendiri. Pencocokan yang keliru bisa dikoreksi di bagian "Periksa usulan". Filter provinsi, ruangan, RS di sebelah kiri ikut menentukan hasil.</p>';
  h += '<div class="kartu-status">' + ['ada', 'kecil', 'mahal', 'tidak'].map(function (k) {
    return '<button type="button" class="kartu s-' + k + (S.st === k ? ' dipilih' : '') + '" data-st="' + k + '"><b>' + hit[k] + '</b><span>' + STATUS[k] + '</span></button>';
  }).join('') + '</div>';
  var tl = S.st ? list.filter(function (x) { return x.status === S.st; }) : list;
  var rank = { tinggi: 0, sedang: 1, rendah: 2, tidak: 3 };
  tl.sort(function (a, b) {
    if (S.ps === 'nama') return a.nama.localeCompare(b.nama);
    if (S.ps === 'rs') return b.rsOk.size - a.rsOk.size || b.cakupan - a.cakupan;
    if (S.ps === 'nilai') return b.nilai - a.nilai;
    return rank[a.indeks] - rank[b.indeks] || b.rsOk.size - a.rsOk.size || b.cakupan - a.cakupan;
  });
  h += bandingHtml(dipilih);
  if (!tl.length) h += '<div class="kosong-besar"><b>Tidak ada produk pada kelompok ini</b>Pilih kelompok lain, ubah pencarian, atau longgarkan filter.</div>';
  else {
    h += '<div class="kepala-peluang"><span>Keluarga produk kami</span><span class="num">Harga varian</span><span class="num">RS yang cukup</span><span class="num">Usulan yang cukup</span><span class="num">Median anggaran</span><span>Peluang</span><span>Status</span></div>';
    var jbPilih = dipilih.length ? dipilih[0].jb : '';
    tl.slice(0, tampil.peluang).forEach(function (x) {
      var cek = S.banding.indexOf(x.key) >= 0, mati = !cek && (dipilih.length >= 4 || (jbPilih && x.jb !== jbPilih));
      h += '<div class="baris-peluang' + (cek ? ' dipilih' : '') + '"><label class="pilih-banding" title="' + esc(mati ? (dipilih.length >= 4 ? 'Maksimal 4 produk.' : 'Hanya bisa membandingkan sesama ' + jbPilih + '.') : 'Pilih untuk dibandingkan') + '"><input type="checkbox" data-banding="' + esc(x.key) + '" aria-label="Bandingkan ' + esc(x.nama) + '"' + (cek ? ' checked' : '') + (mati ? ' disabled' : '') + '></label>' +
        '<button type="button" class="isi-baris" data-halaman="' + esc(x.key) + '" title="Buka halaman produk">' +
        '<span class="nama">' + esc(x.nama) + '<small>' + esc(x.jb) + ' · ' + x.members.length + ' varian · stok ' + ni.format(x.stok) + '</small></span>' +
        '<span class="num">' + (x.hmin === x.hmaks ? rp(x.hmin) : rp(x.hmin) + ' – ' + rp(x.hmaks)) + '</span><span class="num">' + x.rsOk.size + ' / ' + x.rsAll.size + '</span><span class="num">' + x.ok.length + ' / ' + x.all.length + '</span>' +
        '<span class="num">' + (x.all.length ? rp(x.med) : '–') + '</span><span><span class="pil s-' + PIL_INDEKS[x.indeks] + '" title="' + esc(INDEKS_PANJANG[x.indeks]) + '">' + INDEKS[x.indeks] + '</span></span><span><span class="pil s-' + x.status + '">' + STATUS[x.status] + '</span></span></button></div>';
    });
    if (tl.length > tampil.peluang) h += '<button type="button" class="btn lanjut" id="lanjutPeluang">Tampilkan ' + Math.min(60, tl.length - tampil.peluang) + ' lagi (sisa ' + (tl.length - tampil.peluang) + ')</button>';
  }
  h += kompetitorHtml(rows);
  // permintaan yang belum punya produk kami (usulan yang tidak terhitung pada keluarga mana pun)
  var cbg = {};
  var gap = agregat(rows.filter(function (r) { return r.jenis === 'Alat Kesehatan' && !targetProduk(r, cbg).length; }))
    .sort(function (a, b) { return b.nilai - a.nilai; });
  if (gap.length) {
    h += '<h3 class="sub-judul">Permintaan yang belum ada produk kami (' + gap.length + ', nilai terbesar dulu)</h3><p class="bantu">Bila sebenarnya kami punya produknya, pilih di kolom kanan lalu klik Pasangkan.</p><div class="tabel-bungkus"><table class="tabel"><thead><tr><th>Produk baku</th><th class="num">RS</th><th class="num">Unit</th><th class="num">Harga tengah</th><th class="num">Total nilai</th><th>Produk kami</th></tr></thead><tbody>' +
      gap.slice(0, lainBatas('gap:semua', 15)).map(function (a) {
        return '<tr><td>' + esc(a.nama) + '</td><td class="num">' + a.rs.size + '</td><td class="num">' + ni.format(a.qty) + '</td><td class="num">' + rp(a.med) + '</td><td class="num">' + rp(a.nilai) + '</td>' +
          '<td><div class="koreksi"><input type="text" list="dlSemua" autocomplete="off" data-pasang-in placeholder="Pilih produk…" aria-label="Produk kami untuk ' + esc(a.nama) + '"><button type="button" class="btn" data-pasang="' + esc(a.nama) + '">Pasangkan</button></div></td></tr>';
      }).join('') + '</tbody></table></div>' + lainTombol('gap:semua', gap.length, 15);
  }
  h += koreksiTersimpanHtml();
  $('#panel').innerHTML = h;
}
function bandingHtml(L) {       // perbandingan 2-4 keluarga produk sejenis
  if (!L.length) return '<p class="bantu">Centang 2–4 produk sejenis untuk membandingkannya. Klik nama produk untuk membuka halamannya.</p>';
  var h = '<div class="bar-banding"><span><b>' + L.length + '</b> ' + esc(L[0].jb) + ' dipilih' + (L.length < 2 ? ', pilih satu lagi' : '') + '</span>' +
    '<button type="button" class="btn btn-utama" data-lihat-banding="1"' + (L.length < 2 ? ' disabled' : '') + '>' + (S.lihatBanding ? 'Tutup perbandingan' : 'Bandingkan') + '</button>' +
    '<button type="button" class="tautan" data-kosong-banding="1">Kosongkan</button></div>';
  if (!S.lihatBanding) return h;
  var diperiksa = function (f) { return f.all.filter(function (r) { var k = KOR[kunciR(r)]; return k && k.s !== 'BUKAN'; }).length; };
  var persen = function (a, b) { return b ? Math.round(100 * a / b) : 0; };
  // [judul, teks, nilai untuk menandai yang terbaik (opsional)]
  var ukuran = [
    ['Harga kami', function (f) { return f.hmin === f.hmaks ? rp(f.hmin) : rp(f.hmin) + ' – ' + rp(f.hmaks); }],
    ['Varian / stok', function (f) { return f.members.length + ' / ' + ni.format(f.stok); }],
    ['Permintaan (RS / usulan)', function (f) { return f.rsAll.size + ' RS / ' + f.all.length; }, function (f) { return f.rsAll.size; }],
    ['RS yang anggarannya cukup', function (f) { return f.rsOk.size + ' RS'; }, function (f) { return f.rsOk.size; }],
    ['Kecocokan harga (usulan cukup)', function (f) { return f.all.length ? persen(f.ok.length, f.all.length) + '% (' + f.ok.length + ' dari ' + f.all.length + ')' : '–'; }, function (f) { return f.cakupan; }],
    ['Median anggaran dibanding harga termurah', function (f) { return f.all.length ? persen(f.med, f.hmin) + '% (' + rp(f.med) + ')' : '–'; }, function (f) { return f.all.length ? f.med / f.hmin : 0; }],
    ['Unit yang cukup', function (f) { return ni.format(f.unitOk); }, function (f) { return f.unitOk; }],
    ['Potensi nilai', function (f) { return rp(f.nilai); }, function (f) { return f.nilai; }],
    ['Usulan sudah diperiksa', function (f) { return diperiksa(f) + ' dari ' + f.all.length; }],
    ['Peluang', function (f) { return INDEKS_PANJANG[f.indeks]; }]
  ];
  h += '<div class="tabel-bungkus"><table class="tabel tabel-banding"><thead><tr><th>Ukuran</th>' + L.map(function (f) { return '<th class="num"><button type="button" class="tautan" data-halaman="' + esc(f.key) + '">' + esc(f.nama) + '</button></th>'; }).join('') + '</tr></thead><tbody>';
  ukuran.forEach(function (u) {
    var v = u[2] ? L.map(u[2]) : null, mx = v ? Math.max.apply(null, v) : 0, beda = v && uniq(v).length > 1;
    h += '<tr><td>' + u[0] + '</td>' + L.map(function (f, i) { return '<td class="num' + (beda && v[i] === mx ? ' terbaik' : '') + '">' + esc(u[1](f)) + '</td>'; }).join('') + '</tr>';
  });
  return h + '</tbody></table></div><p class="bantu">Angka berlatar hijau = tertinggi di baris itu. Produk sejenis bisa mencocokkan usulan RS yang sama, jadi potensi nilainya jangan dijumlahkan. Ini peluang dari RAB, bukan data penjualan.</p>';
}
function koreksiTersimpanHtml() {
  var ks = Object.keys(KOR);
  if (!ks.length) return '';
  var idx = {};
  DATA.forEach(function (r) { idx[kunciR(r)] = r; });
  var lb = lainBatas('kor:semua', BATAS_KOREKSI);
  var h = '<h3 class="sub-judul">Koreksi yang sudah dibuat (' + ks.length + ')</h3><div class="tabel-bungkus"><table class="tabel"><thead><tr><th>Usulan</th><th>Hasil koreksi</th><th>Sumber RAB</th><th></th></tr></thead><tbody>';
  ks.slice(0, lb).forEach(function (k) {
    var r = idx[k], c = KOR[k];
    h += '<tr><td>' + (r ? esc(r.rs) + '<div class="kecil">' + esc(r.asal || r.produk) + '</div>' : '<span class="kecil">(usulan tidak ada pada data ini)</span>') + '</td><td>' +
      (c.s === 'BUKAN' ? 'Bukan produk kami' : c.s === 'VALID' ? 'Dinyatakan benar: ' + esc(c.p) : 'Dialihkan ke: ' + esc(c.p)) + '</td><td>' + (r ? sumberHtml(r) : '') + '</td>' +
      '<td><button type="button" class="tautan" data-koreksi="HAPUS" data-kunci="' + esc(k) + '">Kembalikan otomatis</button></td></tr>';
  });
  return h + '</tbody></table></div>' + lainTombol('kor:semua', ks.length, BATAS_KOREKSI);
}
function bagianTambahKeluarga() {
  return '<div class="aksi-internal"><div class="koreksi"><input type="text" list="dlSemua" autocomplete="off" data-kel-in placeholder="Tambahkan produk ke keluarga ini…" aria-label="Tambahkan produk ke keluarga ini"><button type="button" class="btn" data-kel-tambah="1">Tambah</button></div>' +
    '<p class="bantu">Keluarga dibentuk otomatis dari nama produk. Bila ada varian yang tidak ikut (mis. salah eja), ketik namanya lalu tambahkan. Varian yang tidak semestinya ikut bisa dipisahkan di tabel.</p></div>';
}
function tabelVarian(f) {
  var mx = Math.max(f.bawah.length, 1);
  f.varian.forEach(function (v) { mx = Math.max(mx, v.rows.length); });
  var bar = function (n, jenis) { return '<span class="jalur"><span class="batang ' + jenis + (n ? '' : ' kosong') + '" style="width:' + Math.round(100 * n / mx) + '%"></span></span>'; };
  var h = '<div class="tabel-bungkus"><table class="tabel"><thead><tr><th>Varian (nama internal)</th><th class="num">Harga kami</th><th class="num">Usulan paling cocok</th><th class="num">RS</th><th class="num">Unit</th><th>Sebaran</th><th class="aksi-internal"></th></tr></thead><tbody>';
  h += '<tr class="baris-bawah"><td>Di bawah varian termurah (anggaran tidak cukup)</td><td class="num">&lt; ' + rpPenuh(Math.round(f.lantai)) + '</td><td class="num">' + f.bawah.length + '</td><td class="num">' + uniq(f.bawah.map(function (r) { return r.rs; })).length + '</td><td class="num">' + ni.format(f.bawah.reduce(function (a, r) { return a + r.qty; }, 0)) + '</td><td>' + bar(f.bawah.length, 'bawah') + '</td><td class="aksi-internal"></td></tr>';
  f.varian.forEach(function (v) {
    var aksi = KEL[v.p.nama] ? '<button type="button" class="tautan" data-kel-auto="' + esc(v.p.nama) + '">Kembalikan otomatis</button>'
      : f.members.length > 1 ? '<button type="button" class="tautan" data-kel-keluar="' + esc(v.p.nama) + '">Pisahkan</button>' : '';
    h += '<tr><td>' + esc(v.p.nama) + '</td><td class="num">' + rpPenuh(v.hk) + '</td><td class="num">' + v.rows.length + '</td><td class="num">' + v.rs.size + '</td><td class="num">' + ni.format(v.unit) + '</td><td>' + bar(v.rows.length, 'cocok') + '</td><td class="aksi-internal">' + aksi + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function saranHtml(f) {
  var pct = function (a, b) { return b ? Math.round(100 * a / b) + '%' : '–'; };
  var h = '<ul class="saran">';
  h += '<li><b>Sebaran anggaran RS</b> (harga satuan): 25% usulan ≤ ' + rpPenuh(Math.round(f.p25)) + ', median ' + rpPenuh(Math.round(f.med)) + ', 75% usulan ≤ ' + rpPenuh(Math.round(f.p75)) + '. Median anggaran = ' + pct(f.med, f.hmin) + ' dari harga varian termurah kami.</li>';
  h += f.kurang > 0
    ? '<li><b>Kurang berapa:</b> median anggaran di bawah batas varian termurah (' + rpPenuh(Math.round(f.lantai)) + ', sudah dengan toleransi ' + S.tol + '%). Kurang ' + rpPenuh(Math.round(f.kurang)) + ' (' + pct(f.kurang, f.lantai) + ').</li>'
    : '<li><b>Posisi:</b> median anggaran sudah di atas batas varian termurah kami (' + rpPenuh(Math.round(f.lantai)) + ').</li>';
  h += '<li><b>Sebaiknya berapa:</b> harga sekitar ' + rpPenuh(f.saran50) + ' menjangkau separuh usulan; harga sekitar ' + rpPenuh(f.saranMaks) + ' memberi nilai terbesar (harga × unit yang cukup). Dihitung langsung dari anggaran RS, tanpa toleransi. Bukan jaminan menang.</li></ul>';
  return h;
}
function detailPeluang(f) {
  var h = '<section><h3>Varian dan sebaran anggaran RS</h3>' + tabelVarian(f) + bagianTambahKeluarga() + '</section>';
  if (!f.all.length) {
    return h + '<p class="kosong-info">Tidak ada usulan RS yang cocok dengan keluarga ini pada filter saat ini. Bila Anda yakin ada pasarnya, periksa pemetaan produk baku (tab Per produk) atau longgarkan filter provinsi.</p>';
  }
  h += '<section><h3>Posisi anggaran dan saran harga</h3>' + saranHtml(f) + '</section>';
  h += pembandingHtml(f);
  var by = {}, prov = {}, rsM = {};
  f.all.forEach(function (r) { (by[r.produk] || (by[r.produk] = [])).push(r); });
  f.ok.forEach(function (r) {
    var p = prov[r.prov] || (prov[r.prov] = { unit: 0, rs: new Set() });
    p.unit += r.qty; p.rs.add(r.rs);
    var o = rsM[r.rs] || (rsM[r.rs] = { rs: r.rs, prov: r.prov, qty: 0, harga: 0 });
    o.qty += r.qty; o.harga = Math.max(o.harga, r.harga);
  });
  var kb = 'kel:' + f.key + ':baku', lb = lainBatas(kb, BATAS_LIST), bk = Object.keys(by).sort(function (a, b) { return by[b].length - by[a].length; });
  h += '<section><h3>Produk baku yang cocok</h3><table class="banding"><thead><tr><th>Produk baku</th><th class="num">Usulan</th><th class="num">RS</th><th class="num">Harga tengah</th></tr></thead><tbody>' +
    bk.slice(0, lb).map(function (k) {
      return '<tr><td>' + esc(k) + '</td><td class="num">' + by[k].length + '</td><td class="num">' + uniq(by[k].map(function (r) { return r.rs; })).length + '</td><td class="num">' + rp(median(by[k].map(function (r) { return r.harga; }))) + '</td></tr>';
    }).join('') + '</tbody></table>' + lainTombol(kb, bk.length, BATAS_LIST) + '</section>';
  var kp = 'kel:' + f.key + ':prov', lp = lainBatas(kp, BATAS_LIST), pv = Object.keys(prov).sort(function (a, b) { return prov[b].unit - prov[a].unit; });
  if (pv.length) h += '<section><h3>Provinsi dengan potensi terbesar</h3><table class="banding"><thead><tr><th>Provinsi</th><th class="num">Unit usulan yang cukup</th><th class="num">RS</th></tr></thead><tbody>' +
    pv.slice(0, lp).map(function (k) { return '<tr><td>' + esc(k) + '</td><td class="num">' + ni.format(prov[k].unit) + '</td><td class="num">' + prov[k].rs.size + '</td></tr>'; }).join('') + '</tbody></table>' + lainTombol(kp, pv.length, BATAS_LIST) + '</section>';
  var rl = Object.keys(rsM).map(function (k) { return rsM[k]; }).sort(function (a, b) { return b.qty - a.qty; }).slice(0, 10);
  if (rl.length) h += '<section><h3>RS dengan usulan yang cukup (10 terbesar)</h3><div class="tabel-bungkus"><table class="tabel"><thead><tr><th>RS</th><th>Provinsi</th><th class="num">Unit</th><th class="num">Harga usulan tertinggi</th><th>Sumber RAB</th></tr></thead><tbody>' +
    rl.map(function (o) { var r0 = f.ok.filter(function (r) { return r.rs === o.rs; })[0]; return '<tr><td>' + esc(o.rs) + '</td><td>' + esc(o.prov) + '</td><td class="num">' + ni.format(o.qty) + '</td><td class="num">' + rpPenuh(o.harga) + '</td><td>' + sumberHtml(r0) + '</td></tr>'; }).join('') +
    '</tbody></table></div></section>';
  // periksa usulan: operator membuka sumber RAB lalu memastikan usulan ini memang produk yang dimaksud
  var kk = 'kel:' + f.key + ':periksa', lk = lainBatas(kk, BATAS_PERIKSA), us = f.all.slice().sort(function (a, b) { return b.harga - a.harga; });
  h += '<section class="aksi-internal"><h3>Periksa usulan (' + us.length + ')</h3><p class="bantu">Klik nama produk acuan untuk pratinjau e-katalog di samping, atau kode RAB untuk membuka sumbernya, lalu pastikan produknya. Bila keliru, ketik produk kami yang benar dan klik Pindahkan.</p><div class="tabel-bungkus"><table class="tabel"><thead><tr><th>RS dan nama usulan</th><th class="num">Harga satuan</th><th>Produk acuan (e-katalog)</th><th>Sumber RAB</th><th>Koreksi</th></tr></thead><tbody>' +
    us.slice(0, lk).map(function (r) {
      var k = kunciR(r), c = KOR[k], ke = esc(k);
      var tanda = !c ? 'otomatis' : c.s === 'VALID' ? 'sudah dinyatakan benar' : 'dialihkan ke ' + esc(c.p);
      return '<tr><td>' + esc(r.rs) + '<div class="kecil">' + esc(r.asal || r.produk) + (r.asal && r.asal !== r.produk ? ' → ' + esc(r.produk) : '') + '</div><div class="kecil">pencocokan: ' + tanda + '</div></td><td class="num">' + rpPenuh(r.harga) + '</td><td>' + (acuanHtml(r) || '<span class="kecil">tidak ada tautan</span>') + '</td><td>' + sumberHtml(r) + '</td>' +
        '<td><div class="koreksi"><input type="text" list="dlSemua" autocomplete="off" data-koreksi-in placeholder="Produk yang benar…" aria-label="Produk kami yang benar">' +
        '<button type="button" class="btn" data-koreksi="KOREKSI" data-kunci="' + ke + '">Pindahkan</button>' +
        '<button type="button" class="tautan" data-koreksi="VALID" data-kunci="' + ke + '" data-produk="' + esc(f.nama) + '">Sudah benar</button>' +
        '<button type="button" class="tautan" data-koreksi="BUKAN" data-kunci="' + ke + '">Bukan produk kami</button>' +
        (c ? '<button type="button" class="tautan" data-koreksi="HAPUS" data-kunci="' + ke + '">Kembalikan otomatis</button>' : '') + '</div></td></tr>';
    }).join('') + '</tbody></table></div>' + lainTombol(kk, us.length, BATAS_PERIKSA) + '</section>';
  return h;
}
function simpanKoreksi(items) {
  banner('');
  items.forEach(function (it) {
    if (it.status === 'HAPUS') delete KOR[it.kunci];
    else KOR[it.kunci] = { s: it.status, p: it.produk || '', pid: it.produkId || '' };
  });
  render();
  api('koreksi_simpan', { sesi: SESI, items: items }).catch(function (e) {
    if (e.kode === 'sesi') galatApi(e); else banner('Koreksi belum tersimpan di Sheet: ' + e.message + '. Pastikan RAB_Tahap4_Koreksi.gs sudah dipasang dan dideploy ulang.');
  });
}
function simpanKeluarga(items) {
  banner('');
  items.forEach(function (it) {
    if (!it.keluarga || it.keluarga === kunciAuto(it.produk)) { delete KEL[it.produk]; it.keluarga = ''; }
    else KEL[it.produk] = it.keluarga;
  });
  render();
  api('keluarga_simpan', { sesi: SESI, items: items }).catch(function (e) {
    if (e.kode === 'sesi') galatApi(e); else banner('Perubahan keluarga belum tersimpan di Sheet: ' + e.message + '. Pastikan RAB_Tahap4_Koreksi.gs sudah dipasang dan dideploy ulang.');
  });
}

/* ---------------- halaman produk (internal; dasar untuk presentasi) ---------------- */
function kpiHalaman(f) {
  var unit = f.ok.reduce(function (a, r) { return a + r.qty; }, 0), prov = uniq(f.ok.map(function (r) { return r.prov; })).length;
  var k = function (judul, nilai, cat) { return '<div class="kpi-h"><span>' + judul + '</span><b>' + nilai + '</b>' + (cat ? '<small>' + cat + '</small>' : '') + '</div>'; };
  return '<div class="kpi-halaman">' +
    k('RS yang anggarannya cukup', f.rsOk.size + ' / ' + f.rsAll.size, 'dari RS yang mengusulkan') +
    k('Usulan yang cukup', f.ok.length + ' / ' + f.all.length, f.all.length ? Math.round(f.cakupan * 100) + '% dari usulan' : 'belum ada usulan') +
    k('Unit usulan yang cukup', ni.format(unit), prov + ' provinsi') +
    k('Median anggaran RS', f.all.length ? rp(f.med) : '–', f.all.length ? Math.round(100 * f.med / f.hmin) + '% dari harga varian termurah' : '') +
    k('Potensi nilai', rp(f.nilai), 'unit cukup × harga kami') +
    k('Harga produk kami', f.hmin === f.hmaks ? rp(f.hmin) : rp(f.hmin) + ' – ' + rp(f.hmaks), f.members.length + ' varian') + '</div>';
}
function namaPenyediaHtml(o) {                 // nama penyedia (kolom R) sebagai tautan produk acuan (kolom Q), produk lain di bawahnya
  if (!o.urls.length) return esc(o.nama);
  var h = acuanItem(o.urls[0], o.nama, o.nama, slugProduk(o.urls[0]));
  if (o.urls.length > 1) {
    h += '<div class="kecil">Produk lain: </div>' + o.urls.slice(1, 4).map(function (u) {
      var n = slugProduk(u) || namaDariUrl(u);
      return acuanItem(u, n, o.nama + ' \u2014 ' + n);
    }).join('') + (o.urls.length > 4 ? '<div class="kecil">+' + (o.urls.length - 4) + ' lagi</div>' : '');
  }
  return h;
}
function pembandingHtml(f) {   // pembanding: penyedia / produk acuan e-katalog yang dipakai RS sebagai dasar harga
  var by = {};
  f.all.forEach(function (r) {
    var L = daftarLink(r.link), nm = r.penyedia || (L.length ? namaDariUrl(L[0]) : '');
    if (!nm) return;
    var o = by[nm] || (by[nm] = { nama: nm, hg: [], rs: new Set(), urls: [] });
    o.hg.push(r.harga); o.rs.add(r.rs);
    L.forEach(function (u) { if (/^https?:\/\//i.test(u) && slugPenyedia(u) === slugPenyedia(L[0]) && o.urls.indexOf(u) < 0) o.urls.push(u); });
  });
  var ks = Object.keys(by).sort(function (a, b) { return by[b].hg.length - by[a].hg.length; });
  if (!ks.length) return '<section><h3>Harga kami dibanding acuan di RAB</h3><p class="kosong-info">Tidak ada usulan yang mencantumkan penyedia acuan.</p></section>';
  var tanpa = f.all.length - ks.reduce(function (a, k) { return a + by[k].hg.length; }, 0);
  var kk = 'kel:' + f.key + ':penyedia', lb = lainBatas(kk, 10);
  return '<section><h3>Harga kami dibanding acuan di RAB</h3><table class="banding"><thead><tr><th>Penyedia / produk acuan</th><th class="num">Usulan</th><th class="num">RS</th><th class="num">Harga tengah di RAB</th><th class="num">Harga kami</th><th>Selisih</th></tr></thead><tbody>' +
    ks.slice(0, lb).map(function (k) {
      var o = by[k], m = median(o.hg.filter(function (x) { return x > 0; })), d = m ? Math.round((f.hmin - m) / m * 100) : 0;
      var teks = !m ? '–' : d < 0 ? 'kami lebih murah ' + (-d) + '%' : d > 0 ? 'kami lebih mahal ' + d + '%' : 'setara';
      return '<tr><td>' + namaPenyediaHtml(o) + '</td><td class="num">' + o.hg.length + '</td><td class="num">' + o.rs.size + '</td><td class="num">' + rp(m) + '</td><td class="num">' + rp(f.hmin) + '</td><td class="' + (d > 0 ? 'mahal' : d < 0 ? 'murah' : '') + '">' + teks + '</td></tr>';
    }).join('') + '</tbody></table>' + lainTombol(kk, ks.length, 10) +
    '<p class="bantu">Harga tengah di RAB adalah anggaran RS yang mengacu ke penyedia itu, bukan daftar harga resmi mereka. Harga kami = varian termurah' + (S.pajak === 'pajak' ? ', termasuk pajak' : ', sebelum pajak') + '.' + (tanpa ? ' ' + tanpa + ' usulan tidak mencantumkan penyedia.' : '') + '</p></section>';
}
function renderHalaman(rows) {
  var f = peluang(rows).filter(function (x) { return x.key === S.hal; })[0];
  var h = '<div class="hal-keluar"><button type="button" class="btn" data-pres="1">Keluar dari mode presentasi</button></div>' +
    '<section class="hal-bar aksi-internal"><button type="button" class="btn" data-kembali="1">← Kembali ke daftar</button><label>Pindah ke produk lain<input type="text" id="pilihHal" list="dlProduk" autocomplete="off" placeholder="Ketik nama produk, mis. fox pro" value="' + esc(f ? f.nama : '') + '"></label>' +
    (f ? '<button type="button" class="btn" data-pres="1">Mode presentasi</button><button type="button" class="btn" data-cetak="1">Cetak / simpan PDF</button>' : '') + '</section>' + daftarProdukOpsi();
  if (!f) { $('#panel').innerHTML = h + '<div class="kosong-besar"><b>Produk tidak ditemukan pada filter ini</b>Longgarkan filter atau kembali ke daftar.</div>'; return; }
  h += '<header class="hal-kepala"><div><h2>' + esc(f.nama) + '</h2><p>' + f.members.length + ' varian · stok ' + ni.format(f.stok) + '</p></div>' +
    '<div class="hal-pil"><span class="pil s-' + PIL_INDEKS[f.indeks] + '">' + INDEKS_PANJANG[f.indeks] + '</span> <span class="pil s-' + f.status + '">' + STATUS[f.status] + '</span></div></header>';
  h += kpiHalaman(f);
  h += '<p class="hal-sumber">Sumber: usulan RAB rumah sakit pada filter terpilih, toleransi harga ' + S.tol + '%. Peluang adalah indeks dari bukti di RAB, bukan probabilitas menang: RAB belum tentu menjadi pembelian.</p>';
  h += detailPeluang(f);
  $('#panel').innerHTML = h;
}

/* ---------------- render utama ---------------- */
function render() {
  if (S.tab === 'peluang' && !INT) S.tab = 'produk';
  var diHalaman = S.tab === 'peluang' && !!S.hal && S.jenis === 'Alat Kesehatan';
  var rows = baris();
  hitungEdges(rows);
  renderFilter();
  renderRingkas(rows);
  if (S.tab === 'produk') renderProduk(rows); else if (S.tab === 'ruangan') renderRuangan(rows);
  else if (diHalaman) renderHalaman(rows); else if (S.tab === 'peluang') renderPeluang(rows); else renderData(rows);
  document.body.classList.toggle('presentasi', diHalaman && !!S.pres);
  simpanHash();
}

/* ---------------- ekspor ---------------- */
var RP = '[$Rp-421] #,##0', NUM = '#,##0', TOSCA = '1F7A78';
var HINT_KOLOM = {
  'Nama Alias': 'Nama produk yang sudah diseragamkan dari berbagai penulisan di RAB.',
  'Nama Asal': 'Nama produk persis seperti tertulis di RAB rumah sakit.',
  'Jml RS': 'Jumlah satuan kerja / RS yang mengusulkan produk ini.', 'Jml Usulan': 'Jumlah baris usulan.', 'Total Qty': 'Total unit barang yang diusulkan.',
  'Harga Min': 'Harga satuan terendah.', 'Harga Tengah': 'Nilai tengah (median) harga satuan.', 'Harga Maks': 'Harga satuan tertinggi.',
  'Total Nilai': 'Jumlah Qty x harga satuan seluruh usulan.', 'Produk Kami (cocok)': 'Produk kami yang cocok dengan nama alias ini. Satu produk per baris di dalam sel.',
  'Provinsi': 'Provinsi RS pengusul.', 'Kab/Kota': 'Kabupaten / kota RS pengusul.', 'RS': 'Satuan kerja / rumah sakit pengusul.',
  'Ruangan': 'Ruangan penempatan alat menurut RAB, sudah dibakukan.', 'Sub Bagian': 'Sub bagian di dalam ruangan, bila ada.',
  'Qty': 'Jumlah barang yang diusulkan.', 'Satuan': 'Satuan barang.', 'Harga Satuan': 'Harga per satuan menurut RAB.', 'Total': 'Qty x harga satuan.',
  'Penyedia Acuan': 'Penyedia dan produk acuan di e-katalog yang dipakai RS sebagai dasar harga. Klik untuk membuka.',
  'Tautan Acuan Lain': 'Tautan acuan tambahan, satu per baris di dalam sel.', 'Link RAB': 'Klik untuk membuka file RAB asal (perlu izin akses ke file itu).',
  'Keterangan': 'Keterangan dari RAB.',
  'Keluarga Produk Kami': 'Produk kami dengan nama dasar sama; bedanya aksesori (+ trolley, + UPS, + probe).', 'Jumlah Varian': 'Banyaknya varian dalam keluarga.',
  'Harga Varian Termurah': 'Harga varian kami yang termurah.', 'Harga Varian Termahal': 'Harga varian kami yang termahal.',
  'Peluang': 'Indeks dari bukti di data RAB (jumlah RS dan persentase usulan yang cukup). Bukan probabilitas menang.', 'Status': 'Penilaian pasar untuk keluarga ini.',
  'RS Cukup': 'RS yang anggarannya cukup untuk varian kami (sudah dengan toleransi).', 'RS Total': 'Seluruh RS yang mengusulkan.',
  'Usulan Cukup': 'Usulan yang anggarannya cukup untuk varian kami.', 'Usulan Total': 'Seluruh baris usulan yang cocok.',
  'Median Anggaran': 'Nilai tengah harga satuan yang dianggarkan RS.', 'Anggaran P25': '25% usulan anggarannya sama atau lebih rendah dari angka ini.', 'Anggaran P75': '75% usulan anggarannya sama atau lebih rendah dari angka ini.',
  'Kurang dari Batas Varian Termurah': 'Selisih median anggaran ke batas varian termurah. 0 berarti median sudah cukup.',
  'Saran Harga (jangkau 50% usulan)': 'Harga tertinggi yang masih menjangkau separuh usulan. Hitungan, bukan jaminan menang.',
  'Saran Harga (nilai terbesar)': 'Harga yang memberi nilai terbesar (harga x unit usulan yang cukup). Hitungan, bukan jaminan menang.',
  'Varian': 'Nama internal varian.', 'Harga Varian': 'Harga varian kami. Pada baris "Di bawah varian termurah", batas anggaran terendah yang masih diterima.',
  'Usulan Paling Cocok': 'Usulan yang paling pas dengan varian ini (varian termahal yang anggarannya masih cukup).', 'Jml RS': 'Jumlah RS.', 'Unit': 'Total unit usulan.'
};
function hintKolom(h) {
  h = String(h);
  if (HINT_KOLOM[h]) return HINT_KOLOM[h];
  if (h.indexOf('Golongan ') === 0) return 'Jumlah usulan pada golongan harga ini (batas dalam juta rupiah).';
  return '';
}
function unduhBlob(blob, nama) {
  var u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = nama; document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
}
// SheetJS edisi gratis tidak bisa membekukan baris, jadi berkas hasilnya dibenahi dengan JSZip
function simpanXlsx(wb, nama) {
  var cadangan = function () { XLSX.writeFile(wb, nama); };
  if (!window.JSZip) { cadangan(); return; }
  window.JSZip.loadAsync(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })).then(function (z) {
    var tugas = [];
    Object.keys(z.files).forEach(function (n) {
      if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(n)) return;
      tugas.push(z.file(n).async('string').then(function (x) {
        z.file(n, x.replace(/<sheetView([^>]*?)\/>/, '<sheetView$1><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView>'));
      }));
    });
    return Promise.all(tugas).then(function () { return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }); });
  }).then(function (blob) { unduhBlob(blob, nama); }).catch(cadangan);
}
function slug(t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }

/* o.rows: baris yang diekspor (bawaan: yang sedang tampil); o.eksternal: tanpa golongan harga, produk kami, dan peluang */
function exportExcel(o) {
  o = o || {};
  var rows = o.rows || baris(), ext = o.eksternal !== undefined ? !!o.eksternal : !INT;
  var list = urutkan(agregat(rows)), wb = XLSX.utils.book_new();
  var edges = S.edges, lab = bandLabels(edges), pk = !ext && punyaKatalog();
  var HEAD = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { patternType: 'solid', fgColor: { rgb: TOSCA } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
  var LINK = { font: { bold: true, underline: true, color: { rgb: TOSCA } }, alignment: { vertical: 'top' } };

  // sel dapat berupa nilai biasa atau { v: teks, l: tautan }
  function nilaiSel(c) { return c && typeof c === 'object' ? c.v : c; }
  function tulis(nama, header, data, fmt) {
    var ws = XLSX.utils.aoa_to_sheet([header].concat(data.map(function (r) { return r.map(nilaiSel); })));
    var lebar = header.map(function (h) { return String(h).length; }), tinggi = [{ hpt: 32 }];
    header.forEach(function (h, j) {
      var sel = ws[XLSX.utils.encode_cell({ r: 0, c: j })], t = hintKolom(h);
      sel.s = HEAD;
      if (t) sel.c = [{ a: 'Kamus RS', t: t }];
    });
    data.forEach(function (r, i) {
      var baris = 1;
      r.forEach(function (c, j) {
        var v = nilaiSel(c), sel = ws[XLSX.utils.encode_cell({ r: i + 1, c: j })], teks;
        if (!sel) return;
        if (typeof v === 'number') {
          if (fmt[j]) sel.z = fmt[j];
          sel.s = { alignment: { vertical: 'top' } };
          teks = fmt[j] === RP ? 'Rp ' + ni.format(v) : ni.format(v);
        } else {
          teks = String(v == null ? '' : v);
          sel.s = { alignment: { vertical: 'top', wrapText: true } };
          if (c && typeof c === 'object' && c.l) { sel.l = { Target: c.l, Tooltip: 'Buka' }; sel.s = LINK; }
        }
        var bag = teks.split('\n');
        if (bag.length > baris) baris = bag.length;
        bag.forEach(function (t) { if (t.length > lebar[j]) lebar[j] = t.length; });
      });
      tinggi.push(baris > 1 ? { hpt: 15 * baris } : null);
    });
    ws['!cols'] = lebar.map(function (w) { return { wch: Math.min(60, Math.max(10, w + 2)) }; });
    ws['!rows'] = tinggi.map(function (t) { return t || {}; });
    if (data.length) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: data.length, c: header.length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, ws, nama);
  }

  // 1. ringkasan produk (versi eksternal tanpa golongan harga dan tanpa produk kami)
  var h1 = ['Nama Alias', 'Jml RS', 'Jml Usulan', 'Total Qty', 'Harga Min', 'Harga Tengah', 'Harga Maks', 'Total Nilai'];
  var f1 = [null, NUM, NUM, NUM, RP, RP, RP, RP];
  if (!ext) {
    h1 = h1.concat(lab.map(function (l) { return 'Golongan ' + l + (S.ukur === 'unit' ? ' (unit)' : ''); }));
    lab.forEach(function () { f1.push(NUM); });
  }
  if (pk) h1.push('Produk Kami (cocok)');
  var d1 = list.map(function (a) {
    var row = [a.nama, a.rs.size, a.rows.length, a.qty, a.min, a.med, a.max, a.nilai];
    if (!ext) {
      var band = lab.map(function () { return 0; });
      a.rows.forEach(function (r) { if (r.harga > 0) band[bandIdx(r.harga, edges)] += S.ukur === 'unit' ? r.qty : 1; });
      row = row.concat(band);
    }
    if (pk) row.push(cocok(a.nama).daftar.map(function (p) { return p.nama + ' (Rp ' + ni.format(hargaSendiri(p)) + ')'; }).join('\n'));   // satu produk per baris di dalam sel (Alt+Enter)
    return row;
  });
  tulis('Ringkasan Produk', h1, d1, f1);

  // 2. data rinci, dengan tautan ke file RAB sebagai acuan
  var h2 = ['Provinsi', 'Kab/Kota', 'RS', 'Ruangan', 'Sub Bagian', 'Nama Alias', 'Nama Asal', 'Qty', 'Satuan', 'Harga Satuan', 'Total', 'Penyedia Acuan', 'Tautan Acuan Lain', 'Link RAB', 'Keterangan'];
  var f2 = [null, null, null, null, null, null, null, NUM, null, RP, RP];
  var d2 = rows.slice().sort(function (a, b) { return a.prov.localeCompare(b.prov) || a.rs.localeCompare(b.rs) || a.ruang.localeCompare(b.ruang) || a.produk.localeCompare(b.produk); }).map(function (r) {
    var L = daftarLink(r.link), u = urlRab(r);
    var pv = L.length ? { v: r.penyedia || namaDariUrl(L[0]), l: L[0] } : (r.penyedia || '');
    return [r.prov, r.kab, r.rs, r.ruang, r.sub, r.produk, r.asal, r.qty, r.satuan, r.harga, r.total, pv, L.slice(1).join('\n'), u ? { v: 'Buka RAB', l: u } : '', r.ket];
  });
  tulis('Data Rinci', h2, d2, f2);

  // 3. khusus mode internal (bukan untuk dibagikan): peluang per keluarga produk kami dan per varian
  if (!ext && INT && S.jenis === 'Alat Kesehatan') {
    var kel = peluang(rows).filter(function (f) { return f.all.length; });
    var h3 = ['Keluarga Produk Kami', 'Jumlah Varian', 'Harga Varian Termurah', 'Harga Varian Termahal', 'Peluang', 'Status', 'RS Cukup', 'RS Total', 'Usulan Cukup', 'Usulan Total', 'Median Anggaran', 'Anggaran P25', 'Anggaran P75', 'Kurang dari Batas Varian Termurah', 'Saran Harga (jangkau 50% usulan)', 'Saran Harga (nilai terbesar)'];
    var f3 = [null, NUM, RP, RP, null, null, NUM, NUM, NUM, NUM, RP, RP, RP, RP, RP, RP];
    tulis('Peluang', h3, kel.map(function (f) { return [f.nama, f.members.length, f.hmin, f.hmaks, INDEKS_PANJANG[f.indeks], STATUS[f.status], f.rsOk.size, f.rsAll.size, f.ok.length, f.all.length, Math.round(f.med), Math.round(f.p25), Math.round(f.p75), Math.round(f.kurang), f.saran50, f.saranMaks]; }), f3);
    var h4 = ['Keluarga Produk Kami', 'Varian', 'Harga Varian', 'Usulan Paling Cocok', 'Jml RS', 'Unit'], d4 = [];
    kel.forEach(function (f) {
      d4.push([f.nama, '(Di bawah varian termurah)', Math.round(f.lantai), f.bawah.length, uniq(f.bawah.map(function (r) { return r.rs; })).length, f.bawah.reduce(function (a, r) { return a + r.qty; }, 0)]);
      f.varian.forEach(function (v) { d4.push([f.nama, v.p.nama, v.hk, v.rows.length, v.rs.size, v.unit]); });
    });
    tulis('Peluang Varian', h4, d4, [null, null, RP, NUM, NUM, NUM]);
  }
  simpanXlsx(wb, o.nama || ('kebutuhan-rs-2027-' + (S.jenis === 'Sarana' ? 'sarana' : 'alkes') + '.xlsx'));
}

/* ---------------- bagikan (internal) ---------------- */
function lolosSH(r) {
  if (!SH.jenis.length || SH.jenis.indexOf(r.jenis) < 0) return false;
  for (var i = 0; i < FK.length; i++) if (SH[FK[i]].length && SH[FK[i]].indexOf(r[FK[i]]) < 0) return false;
  return true;
}
function ringkasCakupan(sc) {
  var p = [];
  if (sc.jenis && sc.jenis.length) p.push(sc.jenis.join(' + '));
  FK.forEach(function (k) { p.push(DDJ[k] + ': ' + (sc[k] && sc[k].length ? banyak(sc[k], 2) : 'semua')); });
  return p.join(' · ');
}
function bukaBagikan() {
  SH = { jenis: [S.jenis], prov: S.prov.slice(), rs: S.rs.slice(), ruang: S.ruang.slice(), produk: S.produk.slice() };
  $('#bgLabel').value = ''; $('#bgHari').value = 30; $('#bgHasil').innerHTML = '';
  BG_TIPE = 'link';
  renderBagikan();
  muatDaftarBagikan();
  $('#dlgBagikan').showModal();
}
function renderBagikan() {
  $$('#dlgBagikan [data-dd]').forEach(ddPerbarui);
  $$('#dlgBagikan [data-bgjenis]').forEach(function (i) { i.checked = SH.jenis.indexOf(i.dataset.bgjenis) >= 0; });
  var rows = DATA.filter(lolosSH), h;
  if (!SH.jenis.length) h = '<span class="awas">Pilih jenis data.</span>';
  else {
    h = '<b>' + ni.format(rows.length) + ' baris</b> dari ' + uniq(rows.map(function (r) { return r.rs; })).length + ' RS di ' + uniq(rows.map(function (r) { return r.prov; })).length + ' provinsi akan ikut dibagikan.';
    var bebas = FK.filter(function (k) { return !SH[k].length; }).map(function (k) { return DDJ[k]; });
    if (bebas.length) h += '<br><span class="awas">Tidak dibatasi: ' + bebas.join(', ') + '.</span> Semua isi dimensi itu ikut terkirim.';
  }
  var xls = BG_TIPE === 'xls';
  if (xls && SH.jenis.length) h += '<br>File Excel berisi ringkasan produk dan data rinci. <b>Tanpa golongan harga</b> dan tanpa data produk kami.';
  $('#bgInfo').innerHTML = h;
  $$('#dlgBagikan input[name=bgtipe]').forEach(function (i) { i.checked = i.value === BG_TIPE; });
  $$('#dlgBagikan [data-hanya-link]').forEach(function (el) { el.hidden = xls; });
  $('#bgBuat').textContent = xls ? 'Unduh Excel' : 'Buat tautan';
  $('#bgBuat').disabled = !SH.jenis.length || !rows.length;
}
function urlBagikan(token) { return location.href.split('#')[0] + '#t=' + token; }
function muatDaftarBagikan() {
  $('#bgDaftar').innerHTML = '<div class="kosong">Memuat…</div>';
  api('bagikan_daftar', { sesi: SESI }).then(function (j) {
    if (!j.daftar.length) { $('#bgDaftar').innerHTML = '<div class="kosong">Belum ada tautan.</div>'; return; }
    $('#bgDaftar').innerHTML = '<table class="tabel"><thead><tr><th>Nama dan cakupan</th><th>Berlaku sampai</th><th class="num">Dibuka</th><th>Status</th><th></th></tr></thead><tbody>' + j.daftar.map(function (d) {
      return '<tr><td>' + esc(d.label || '(tanpa nama)') + '<div class="kecil">' + esc(ringkasCakupan(d.cakupan || {})) + '</div></td><td>' + esc(tgl(d.berlaku)) + '</td><td class="num">' + d.diakses + '</td><td><span class="status-t ' + esc(d.status) + '">' + esc(d.status) + '</span></td>' +
        '<td>' + (d.status === 'AKTIF' ? '<button type="button" class="tautan" data-bgsalin="' + esc(d.token) + '">Salin</button> · <button type="button" class="tautan" data-bgcabut="' + esc(d.token) + '">Cabut</button>' : '') + '</td></tr>';
    }).join('') + '</tbody></table>';
  }).catch(galatApi);
}
function salinTeks(t, tombol) {
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).catch(function () { window.prompt('Salin teks ini:', t); });
  if (tombol) { var a = tombol.textContent; tombol.textContent = 'Tersalin'; setTimeout(function () { tombol.textContent = a; }, 1500); }
}

/* ---------------- events ---------------- */
function pasangEvent() {
  document.addEventListener('change', function (e) {
    var t = e.target, host = t.closest && t.closest('[data-dd]');
    if (host && t.matches('[data-ddv]')) {
      ddUbah(host, function (arr) { var v = t.dataset.ddv, i = arr.indexOf(v); if (t.checked && i < 0) arr.push(v); if (!t.checked && i >= 0) arr.splice(i, 1); });
    } else if (t.name === 'jenis') { S.jenis = t.value; S.ruang = []; S.produk = []; S.buka = null; S.band = null; S.kami = ''; S.st = ''; render(); }
    else if (t.id === 'pilihHal') {
      var pH = PROD_BY[(t.value || '').trim()];
      if (!pH) { if ((t.value || '').trim()) banner('Pilih nama produk dari petunjuk yang muncul saat mengetik.'); return; }
      banner(''); S.hal = kunciKel(pH.nama); render();
    }
    else if (t.name === 'bgtipe') { BG_TIPE = t.value === 'xls' ? 'xls' : 'link'; $('#bgHasil').innerHTML = ''; renderBagikan(); }
    else if (t.name === 'ukur') { S.ukur = t.value; render(); }
    else if (t.name === 'pajak') { S.pajak = t.value; S.band = null; render(); }
    else if (t.name === 'gmode') {
      if (t.value === 'manual' && !S.manualSet) S.manual = S.edges.slice();   // mulai dari batas yang sedang terlihat
      S.gmode = t.value; S.band = null; render();
    }
    else if (t.id === 'kami') { S.kami = t.value; tampil.produk = 60; render(); }
    else if (t.id === 'urut') { S.urut = t.value; render(); }
    else if (t.id === 'edges') { var ed = parseEdges(t.value); if (ed) { S.manual = ed; S.manualSet = true; S.gmode = 'manual'; S.band = null; } render(); }
    else if (t.matches('[data-khusus]')) { var ek = parseEdges(t.value); if (ek) S.khusus[t.dataset.khusus] = ek; else delete S.khusus[t.dataset.khusus]; render(); }
    else if (t.matches('[data-banding]')) {
      var kb = t.dataset.banding, ib = S.banding.indexOf(kb);
      if (t.checked && ib < 0) S.banding.push(kb); if (!t.checked && ib >= 0) S.banding.splice(ib, 1);
      render();
    }
    else if (t.matches('[data-par]')) {
      var p = t.dataset.par;
      if (p === 'tol') S.tol = angka(t.value, 0, 50, 10);
      else if (p === 'tinggi') S.tinggi = angka(t.value, 10, 100, 60);
      else if (p === 'minrs') S.minrs = angka(t.value, 1, 100, 3);
      else if (p === 'ps') S.ps = t.value;
      else if (p === 'jb') { S.jb = t.value; tampil.peluang = 60; }
      render();
    }
    else if (t.matches('[data-bgjenis]')) {
      var v = t.dataset.bgjenis, i = SH.jenis.indexOf(v);
      if (t.checked && i < 0) SH.jenis.push(v); if (!t.checked && i >= 0) SH.jenis.splice(i, 1);
      renderBagikan();
    }
    else if (t.matches('[data-tambah]') && PRODUK.some(function (p) { return p.nama === t.value; })) {
      var n = t.dataset.tambah, cur = cocok(n).daftar.map(function (p2) { return p2.nama; });
      if (cur.indexOf(t.value) < 0) cur = cur.concat([t.value]);
      simpanPeta(n, cur);
    }
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'cari') { clearTimeout(pasangEvent._t); pasangEvent._t = setTimeout(function () { S.q = t.value; S.band = null; tampil.produk = 60; tampil.data = 200; render(); $('#cari').focus(); }, 200); }
    else if (t.id === 'cariKel') {
      clearTimeout(pasangEvent._t2);
      pasangEvent._t2 = setTimeout(function () { S.qk = t.value; tampil.peluang = 60; render(); var el = $('#cariKel'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 250);
    }
    else if (t.matches && t.matches('[data-ddcari]')) ddPerbarui(t.closest('[data-dd]'));
  });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button'); if (!t) return;
    var host = t.closest('[data-dd]');
    if (host && t.matches('[data-ddkosong]')) ddUbah(host, function (arr) { arr.length = 0; });
    else if (host && t.matches('[data-ddsemua]')) ddUbah(host, function (arr) { (host._vis || []).forEach(function (v) { if (arr.indexOf(v) < 0) arr.push(v); }); });
    else if (t.id === 'btnHasil') { $('.filter-lipat').open = false; $('#isi').scrollIntoView(); }
    else if (t.id === 'btnReset') { S.prov = []; S.rs = []; S.ruang = []; S.produk = []; S.q = ''; S.kami = ''; S.band = null; S.st = ''; S.jb = ''; S.banding = []; S.manual = CFG.batasHargaAwal.slice(); S.manualSet = false; S.gmode = 'auto'; S.khusus = {}; $$('[data-ddcari]').forEach(function (i) { i.value = ''; }); render(); }
    else if (t.dataset.edges) { S.manual = parseEdges(t.dataset.edges); S.manualSet = true; S.gmode = 'manual'; S.band = null; render(); }
    else if (t.dataset.tab) { S.tab = t.dataset.tab; S.hal = ''; S.pres = false; S.band = null; render(); }
    else if (t.dataset.kembali !== undefined) { S.hal = ''; S.pres = false; render(); window.scrollTo(0, posisiDaftar); }
    else if (t.dataset.lihatBanding !== undefined) { S.lihatBanding = !S.lihatBanding; render(); }
    else if (t.dataset.kosongBanding !== undefined) { S.banding = []; render(); }
    else if (t.dataset.band !== undefined) { var b = Number(t.dataset.band); S.band = S.band === b ? null : b; render(); }
    else if (t.dataset.st) { S.st = S.st === t.dataset.st ? '' : t.dataset.st; tampil.peluang = 60; render(); }
    else if (t.dataset.lepas) { var n = t.closest('[data-produk]').dataset.produk; var sisa = cocok(n).daftar.map(function (p) { return p.nama; }).filter(function (x) { return x !== t.dataset.lepas; }); simpanPeta(n, sisa.length ? sisa : [TANPA]); }
    else if (t.dataset.tanpa !== undefined) simpanPeta(t.dataset.tanpa, [TANPA]);
    else if (t.dataset.auto) simpanPeta(t.dataset.auto, []);
    else if (t.dataset.lainnya !== undefined) {
      var nmL = t.dataset.lainnya, dL = t.closest('[data-produk]');
      lainBuka[nmL] = !lainBuka[nmL];
      var agL = agregat(baris()).filter(function (x) { return x.nama === nmL; })[0];
      if (dL && agL) $('[data-detail]', dL).innerHTML = detail(agL, punyaKatalog());
    }
    else if (t.dataset.halaman !== undefined) { if (!S.hal) posisiDaftar = window.scrollY; S.tab = 'peluang'; S.hal = t.dataset.halaman; render(); window.scrollTo(0, 0); }
    else if (t.dataset.pres !== undefined) { S.pres = !S.pres; render(); window.scrollTo(0, 0); }
    else if (t.dataset.cetak !== undefined) window.print();
    else if (t.dataset.koreksi) {
      var stK = t.dataset.koreksi, itK = { kunci: t.dataset.kunci, status: stK };
      if (stK === 'KOREKSI') {
        var inK = $('[data-koreksi-in]', t.closest('td')), prK = PROD_BY[((inK && inK.value) || '').trim()];
        if (!prK) { banner('Ketik nama produk kami lalu pilih dari petunjuk yang muncul, baru klik Pindahkan.'); return; }
        itK.produk = prK.nama; itK.produkId = prK.id || '';
      } else if (stK === 'VALID') {
        var pvK = PROD_BY[t.dataset.produk];
        if (!pvK) return;
        itK.produk = pvK.nama; itK.produkId = pvK.id || '';
      }
      simpanKoreksi([itK]);
    }
    else if (t.dataset.pasang !== undefined) {
      var baku = t.dataset.pasang, inP = $('[data-pasang-in]', t.closest('td')), pP = PROD_BY[((inP && inP.value) || '').trim()];
      if (!pP) { banner('Ketik nama produk kami lalu pilih dari petunjuk yang muncul, baru klik Pasangkan.'); return; }
      banner('');
      var batal = DATA.filter(function (r) { var k = KOR[kunciR(r)]; return r.produk === baku && k && k.s === 'BUKAN'; }).map(function (r) { return { kunci: kunciR(r), status: 'HAPUS' }; });
      if (batal.length) simpanKoreksi(batal);
      simpanPeta(baku, [pP.nama]);
    }
    else if (t.dataset.kelTambah !== undefined) {
      var inKt = $('#panel [data-kel-in]'), pKt = PROD_BY[((inKt && inKt.value) || '').trim()];
      if (!pKt) { banner('Ketik nama produk kami lalu pilih dari petunjuk yang muncul, baru klik Tambah.'); return; }
      simpanKeluarga([{ produk: pKt.nama, keluarga: S.hal }]);
    }
    else if (t.dataset.kelKeluar !== undefined) simpanKeluarga([{ produk: t.dataset.kelKeluar, keluarga: 'PISAH: ' + t.dataset.kelKeluar.toUpperCase() }]);
    else if (t.dataset.kelAuto !== undefined) simpanKeluarga([{ produk: t.dataset.kelAuto, keluarga: '' }]);
    else if (t.dataset.lain !== undefined) {
      lainBuka[t.dataset.lain] = !lainBuka[t.dataset.lain];
      render();
    }
    else if (t.dataset.hapusKhusus) { delete S.khusus[t.dataset.hapusKhusus]; render(); }
    else if (t.id === 'lanjutProduk') { tampil.produk += 60; render(); }
    else if (t.id === 'lanjutData') { tampil.data += 200; render(); }
    else if (t.id === 'lanjutPeluang') { tampil.peluang += 60; render(); }
    else if (t.id === 'btnExcel') exportExcel();
    else if (t.id === 'btnBagikan') bukaBagikan();
    else if (t.id === 'bgTutup') $('#dlgBagikan').close();
    else if (t.id === 'bgPakaiFilter') { SH.jenis = [S.jenis]; FK.forEach(function (k) { SH[k] = S[k].slice(); }); renderBagikan(); }
    else if (t.id === 'bgBuat' && BG_TIPE === 'xls') {
      var rowsX = DATA.filter(lolosSH), lb = slug($('#bgLabel').value) || slug(SH.jenis.join('-'));
      exportExcel({ rows: rowsX, eksternal: true, nama: 'kebutuhan-rs-2027-bagikan-' + lb + '.xlsx' });
      $('#bgHasil').innerHTML = '<div class="bg-hasil"><b>Excel disiapkan.</b> ' + ni.format(rowsX.length) + ' baris, tanpa golongan harga. Kirim file hasil unduhan ke penerima.</div>';
    }
    else if (t.id === 'bgBuat') {
      t.disabled = true;
      api('bagikan_buat', { sesi: SESI, cakupan: SH, label: $('#bgLabel').value, hari: $('#bgHari').value }).then(function (j) {
        var url = urlBagikan(j.token);
        $('#bgHasil').innerHTML = '<div class="bg-hasil"><b>Tautan siap.</b> ' + ni.format(j.jumlah) + ' baris, berlaku sampai ' + esc(tgl(j.berlaku)) + '.<label class="tautan-blok"><input type="text" id="bgUrl" readonly value="' + esc(url) + '"><button type="button" class="btn" data-salin="bgUrl">Salin</button></label></div>';
        $('#bgUrl').select();
        muatDaftarBagikan();
      }).catch(function (er) { if (er.kode === 'sesi') { $('#dlgBagikan').close(); galatApi(er); } else $('#bgHasil').innerHTML = '<p class="galat">' + esc(er.message) + '</p>'; })
        .then(function () { renderBagikan(); });
    }
    else if (t.dataset.salin) { var inp = $('#' + t.dataset.salin); inp.select(); salinTeks(inp.value, t); }
    else if (t.dataset.bgsalin) salinTeks(urlBagikan(t.dataset.bgsalin), t);
    else if (t.dataset.bgcabut) {
      if (!window.confirm('Cabut tautan ini? Penerima tidak akan bisa membukanya lagi.')) return;
      api('bagikan_cabut', { sesi: SESI, token: t.dataset.bgcabut }).then(muatDaftarBagikan).catch(galatApi);
    }
    else if (t.id === 'btnKeluar') { sessionStorage.removeItem('rab_sesi'); location.reload(); }
  });
  // buka/tutup baris: isi detail dibuat saat dibuka
  document.addEventListener('toggle', function (e) {
    var d = e.target;
    if (!d.matches) return;
    if (d.matches('details.baris-produk')) {
      var nama = d.dataset.produk;
      if (d.open) {
        $$('details.baris-produk[open]').forEach(function (o) { if (o !== d) o.open = false; });
        if (S.buka !== nama) S.band = null;
        S.buka = nama;
        var a = agregat(baris()).filter(function (x) { return x.nama === nama; })[0];
        if (a) $('[data-detail]', d).innerHTML = detail(a, punyaKatalog());
        simpanHash();
      } else if (S.buka === nama) { S.buka = null; simpanHash(); }
    }
  }, true);
  $('#formMasuk').addEventListener('submit', function (e) {
    e.preventDefault();
    var tombol = $('#btnMasuk'); tombol.disabled = true; $('#galatMasuk').hidden = true;
    api('masuk', { sandi: $('#sandi').value }).then(function (j) {
      SESI = j.sesi; sessionStorage.setItem('rab_sesi', SESI); $('#sandi').value = '';
      $('#dlgMasuk').close();
      return muatInternal();
    }).catch(function (er) { $('#galatMasuk').textContent = er.message; $('#galatMasuk').hidden = false; })
      .then(function () { tombol.disabled = false; });
  });
  $('#dlgMasuk').addEventListener('cancel', function (e) { e.preventDefault(); });
}

/* ---------------- pratinjau tautan acuan (verifikasi cepat): jendela samping ---------------- */
var PV_POP = null;
function pvPanel() {
  var p = document.getElementById('pvPanel');
  if (p) return p;
  p = document.createElement('aside');
  p.id = 'pvPanel'; p.hidden = true; p.setAttribute('aria-label', 'Pratinjau di halaman');
  p.innerHTML = '<div class="pv-kepala"><div class="pv-judul" id="pvJudul"></div><div class="pv-aksi">' +
    '<button type="button" class="btn" data-pv-jendela title="Buka di jendela terpisah di sisi kanan layar.">Jendela samping</button>' +
    '<a class="btn" id="pvLuar" target="_blank" rel="noopener" title="Buka di tab baru">Tab baru \u2197</a>' +
    '<button type="button" class="btn" data-pv-tutup title="Tutup (Esc)" aria-label="Tutup">\u00d7</button></div></div>' +
    '<p class="bantu pv-info">Bila kotak di bawah kosong atau menolak tampil, situs itu melarang dibuka di dalam halaman lain (e-katalog termasuk). Pakai <b>Jendela samping</b>.</p>' +
    '<iframe id="pvFrame" title="Pratinjau" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-forms"></iframe>';
  document.body.appendChild(p);
  return p;
}
function pvTutup() {
  var p = document.getElementById('pvPanel');
  if (p) { p.hidden = true; $('#pvFrame').src = 'about:blank'; }
  document.body.classList.remove('pv-buka');
}
function hostAcuanAman(u) {                     // hanya situs e-katalog yang boleh memegang referensi ke halaman ini
  try { return /(^|\.)inaproc\.id$|^(drive|docs)\.google\.com$/i.test(new URL(u).hostname); } catch (e) { return false; }
}
function pvJendela(url) {                       // jendela terpisah di sisi kanan layar; satu jendela dipakai ulang untuk semua tautan
  banner('');
  // Tautan di RAB diisi oleh RS, bukan oleh kita. Untuk situs selain e-katalog, buka tanpa opener supaya halaman
  // tujuan tidak bisa mengarahkan halaman ini (yang memuat sesi/token) ke situs tiruan.
  if (!hostAcuanAman(url)) { window.open(url, '_blank', 'noopener,noreferrer'); return; }
  var ada = false;
  try { ada = !!(PV_POP && !PV_POP.closed); } catch (e) { ada = false; }
  if (ada) {
    try { PV_POP.location.replace(url); PV_POP.focus(); return; } catch (e) { /* lanjut ke window.open bernama */ }
  }
  var lebar = Math.min(760, Math.round(screen.availWidth * 0.5));
  var fitur = 'popup=yes,width=' + lebar + ',height=' + screen.availHeight + ',left=' + ((screen.availLeft || 0) + screen.availWidth - lebar) + ',top=' + (screen.availTop || 0);
  // nama tetap 'pratinjauAcuan': bila jendela bernama ini masih ada, browser memakainya ulang, bukan membuat baru
  // catatan: opener sengaja TIDAK diputus (opener = null), karena itu membuat jendela tidak bisa dipakai ulang
  PV_POP = window.open(url, 'pratinjauAcuan', fitur);
  if (!PV_POP) { banner('Browser memblokir jendela baru. Izinkan pop-up untuk situs ini, lalu klik tautannya lagi.'); return; }
  try { PV_POP.focus(); } catch (e) { /* abaikan */ }
}
function pvPanelBuka(url, judul) {              // hanya untuk situs yang mengizinkan ditampilkan di dalam halaman lain
  var p = pvPanel();
  p.hidden = false; document.body.classList.add('pv-buka');
  $('#pvJudul').textContent = judul || url; $('#pvJudul').title = judul || url;
  $('#pvLuar').href = url;
  $('#pvFrame').src = url;
}
function pasangPratinjau() {
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-pv]');
    if (a) {
      if (e.ctrlKey || e.metaKey || e.button !== 0) return;       // tab baru seperti biasa
      e.preventDefault();
      if (e.shiftKey) pvPanelBuka(a.dataset.pv, a.dataset.pvj);
      else { pvTutup(); pvJendela(a.dataset.pv); }
      return;
    }
    var b = e.target.closest && e.target.closest('button');
    if (!b) return;
    if (b.matches('[data-pv-tutup]')) pvTutup();
    else if (b.matches('[data-pv-jendela]')) { var u = $('#pvLuar').href; pvTutup(); pvJendela(u); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.body.classList.contains('pv-buka') && !document.querySelector('dialog[open]')) pvTutup();
  });
}

/* ---------------- petunjuk (hint) saat kursor disorot ---------------- */
var H_ID = {
  btnBagikan: 'Buat tautan khusus berisi data sesuai pilihan Anda. Penerima hanya menerima data di dalam pilihan itu.',
  btnExcel: 'Unduh data yang sedang tampil (sesuai filter) sebagai Excel: ringkasan produk dan data rinci beserta tautan ke RAB.',
  btnKeluar: 'Keluar dari mode internal.',
  btnReset: 'Kembalikan semua filter dan golongan harga ke pengaturan awal.',
  lencanaMode: 'Mode yang sedang dipakai. Internal: lengkap dengan perbandingan produk kami. Data bagikan: hanya data pada tautan ini.',
  cari: 'Cari berdasarkan nama produk (baku maupun nama asal di RAB) atau nama RS.',
  kami: 'Saring produk baku: semua, hanya yang belum ada produk kami, atau hanya yang sudah ada produk kami.',
  urut: 'Urutan daftar produk.',
  edges: 'Batas golongan harga dalam juta rupiah, dipisah koma. Mengetik di sini otomatis beralih ke mode Manual.',
  gInfo: 'Penjelasan cara batas golongan harga ditentukan saat ini.',
  sandi: 'Sandi mode internal.',
  btnMasuk: 'Masuk ke mode internal.',
  bgLabel: 'Nama tautan agar mudah Anda kenali kembali. Tidak terlihat oleh penerima.',
  bgHari: 'Lama tautan berlaku. Setelah itu tautan otomatis tidak bisa dibuka.',
  bgPakaiFilter: 'Salin pilihan filter yang sedang aktif ke cakupan tautan ini.',
  bgBuat: 'Buat tautan. Data di luar cakupan tidak pernah dikirim ke penerima.',
  bgTutup: 'Tutup jendela ini.',
  bgUrl: 'Tautan yang bisa Anda kirim ke penerima.',
  sumber: 'Sumber data dan waktu pembaruan terakhir.',
  ringkas: 'Ringkasan data sesuai filter yang aktif.',
  chipAktif: 'Filter yang sedang aktif.'
};
var H_SEL = [
  ['.tab button[data-tab=produk]', 'Daftar produk baku: jumlah RS, sebaran harga, dan golongan harga.'],
  ['.tab button[data-tab=ruangan]', 'Dikelompokkan per ruangan: produk apa yang diusulkan di tiap ruangan.'],
  ['.tab button[data-tab=data]', 'Seluruh baris usulan secara rinci, lengkap dengan sumber RAB.'],
  ['.tab button[data-tab=peluang]', 'Perbandingan dengan produk kami: ada pasar atau tidak, dan perkiraan besar peluangnya.'],
  ['input[name=jenis][value="Alat Kesehatan"]', 'Tampilkan usulan alat kesehatan.', 1],
  ['input[name=jenis][value=Sarana]', 'Tampilkan usulan sarana dan prasarana.', 1],
  ['input[name=ukur][value=usulan]', 'Sebaran golongan dihitung per baris usulan RS.', 1],
  ['input[name=ukur][value=unit]', 'Sebaran golongan dihitung per unit barang (qty).', 1],
  ['input[name=pajak][value=pajak]', 'Harga produk kami yang dipakai sudah termasuk pajak.', 1],
  ['input[name=pajak][value=dpp]', 'Harga produk kami yang dipakai sebelum pajak (DPP).', 1],
  ['input[name=gmode][value=auto]', 'Batas golongan dihitung otomatis dari sebaran harga data yang tampil. Ikut berubah saat filter atau produk berubah.', 1],
  ['input[name=gmode][value=produk]', 'Batas golongan mengikuti harga produk kami (dari spreadsheet katalog), jadi terlihat usulan yang di atas atau di bawah harga kami.', 1],
  ['input[name=gmode][value=manual]', 'Tulis sendiri batas golongan harga.', 1],
  ['#presetG .chip', 'Isi batas golongan dengan contoh ini (beralih ke Manual).'],
  ['#filter legend', 'Pengelompokan pada panel filter.'],
  ['.dd-isi [data-ddcari]', 'Ketik untuk mempersempit daftar pilihan.'],
  ['.dd-isi [data-ddsemua]', 'Centang semua pilihan yang sedang tampil pada daftar ini.'],
  ['.dd-isi [data-ddkosong]', 'Hapus semua centang. Tanpa centang berarti semua data ikut.'],
  ['.dd-isi .n', 'Jumlah usulan pada pilihan ini (mengikuti filter lain).'],
  ['.kartu.s-ada', 'Produk kami yang pasarnya ada: RS terjangkau mencapai batas minimal.'],
  ['.kartu.s-kecil', 'Ada usulan terjangkau, tetapi jumlah RS-nya di bawah batas minimal.'],
  ['.kartu.s-mahal', 'Ada usulan, tetapi anggarannya di bawah harga kami (di luar toleransi).'],
  ['.kartu.s-tidak', 'Tidak ada usulan RS yang cocok dengan produk ini pada filter saat ini.'],
  ['.pil.s-ada', 'Ada pasar: jumlah RS terjangkau memenuhi batas minimal.'],
  ['.pil.s-kecil', 'Pasar kecil: ada RS terjangkau, tapi jumlahnya di bawah batas minimal.'],
  ['.pil.s-mahal', 'Anggaran RS di bawah harga kami, di luar toleransi harga.'],
  ['.pil.s-tidak', 'Tidak ada usulan RS yang cocok dengan produk ini.'],
  ['.baris-produk > summary', 'Klik untuk membuka rincian produk ini.'],
  ['.ruang > summary', 'Klik untuk membuka daftar produk di ruangan ini.'],
  ['.lencana', 'Jumlah produk kami yang cocok dengan produk baku ini.'],
  ['.tag', 'Keterangan tambahan.'],
  ['.pin', 'Harga produk kami pada golongan ini.'],
  ['.tangga:not(.besar) .k', 'Jumlah usulan pada golongan harga ini.'],
  ['.label-tangga span', 'Rentang golongan harga (juta rupiah).'],
  ['.rentang', 'Harga satuan terendah sampai tertinggi, dan harga tengah (median).'],
  ['button.x', 'Lepas produk ini dari pemetaan produk baku.'],
  ['[data-tambah]', 'Pilih produk kami untuk dipasangkan dengan produk baku ini. Tersimpan di sheet Peta_Banding.'],
  ['[data-lainnya]', 'Tampilkan atau sembunyikan produk kami lainnya yang cocok.'],
  ['.tombol-rab:not(.nonaktif)', 'Buka file RAB asli di Google Drive (perlu izin akses).'],
  ['[data-auto]', 'Hapus pilihan manual dan kembali ke pencocokan otomatis.'],
  ['[data-khusus]', 'Batas golongan khusus untuk produk ini saja (juta rupiah). Kosongkan untuk memakai golongan umum.'],
  ['[data-hapus-khusus]', 'Kembali memakai golongan umum untuk produk ini.'],
  ['[data-par=tol]', 'Usulan RS dianggap terjangkau bila harganya minimal harga kami dikurangi persen ini.'],
  ['[data-par=tinggi]', 'Persentase usulan yang anggarannya cukup agar peluang dinilai Tinggi (selain syarat jumlah RS).'],
  ['#cariKel', 'Ketik nama produk kami, mis. fox pro. Petunjuk muncul saat mengetik.'],
  ['[data-koreksi=KOREKSI]', 'Pindahkan usulan ini ke produk kami yang Anda ketik di sebelahnya.'],
  ['[data-koreksi=VALID]', 'Tandai bahwa usulan ini memang termasuk keluarga ini.'],
  ['[data-koreksi=BUKAN]', 'Usulan ini bukan produk kami. Keluarkan dari hitungan.'],
  ['[data-koreksi=HAPUS]', 'Batalkan koreksi dan kembali ke pencocokan otomatis.'],
  ['[data-kel-tambah]', 'Masukkan produk yang diketik ke keluarga ini.'],
  ['[data-kel-keluar]', 'Pisahkan varian ini menjadi keluarga sendiri.'],
  ['[data-kel-auto]', 'Kembali ke pengelompokan otomatis untuk produk ini.'],
  ['[data-lain]', 'Tampilkan atau sembunyikan sisanya.'],
  ['[data-pres]', 'Tampilkan halaman tanpa panel filter dan tombol kerja, cocok untuk presentasi.'],
  ['[data-cetak]', 'Cetak halaman ini atau simpan sebagai PDF lewat dialog cetak browser.'],
  ['#pilihHal', 'Ketik nama produk kami lalu pilih dari petunjuk untuk berpindah halaman.'],
  ['[data-par=minrs]', 'Jumlah RS terjangkau minimal agar produk dianggap punya pasar.'],
  ['[data-par=ps]', 'Urutan daftar produk kami.'],
  ['.cat-asumsi', 'Cara membaca angka peluang.'],
  ['.btn.lanjut', 'Tampilkan baris berikutnya.'],
  ['.pv-luar', 'Buka di tab baru.'],
  ['[data-bgjenis]', 'Jenis data yang ikut dibagikan.', 1],
  ['[data-bgsalin]', 'Salin tautan ini ke papan klip.'],
  ['[data-bgcabut]', 'Matikan tautan ini sekarang juga.'],
  ['.status-t', 'Status tautan: AKTIF bisa dibuka, KADALUARSA sudah lewat masa berlaku, CABUT dimatikan.'],
  ['[data-salin]', 'Salin tautan.'],
  ['#dlgBagikan .dd summary', 'Pilih cakupan data yang dibagikan. Tidak ada yang dicentang berarti semua isi dimensi ini ikut terkirim.'],
  ['#filter .dd summary', 'Pilih satu atau lebih. Tidak ada yang dicentang berarti semua.'],
  ['.filter-lipat > summary', 'Buka atau tutup panel filter.'],
  ['.galat', 'Pesan kesalahan.'],
  ['.banner', 'Informasi untuk Anda.']
];
var H_TEKS = {
  'RS': 'Jumlah satuan kerja / rumah sakit.', 'Provinsi': 'Provinsi RS pengusul.', 'Ruangan': 'Ruangan penempatan alat menurut RAB, sudah dibakukan.',
  'Produk': 'Nama produk baku (nama asal di RAB tertulis kecil di bawahnya).', 'Qty': 'Jumlah barang yang diusulkan beserta satuannya.',
  'Harga satuan': 'Harga per satuan menurut RAB.', 'Total': 'Qty × harga satuan.', 'Golongan': 'Golongan harga untuk harga satuan ini.',
  'Penyedia acuan': 'Penyedia dan produk acuan di e-katalog yang dipakai RS sebagai dasar harga. Klik untuk membuka.',
  'Sumber RAB': 'File RAB asal data. Klik kode RAB untuk membuka file (perlu izin akses). Di bawahnya posisi tab dan baris.',
  'Unit': 'Total unit barang yang diusulkan.', 'Harga tengah': 'Nilai tengah (median) harga satuan.', 'Total nilai': 'Jumlah Qty × harga satuan semua usulan.',
  'Produk baku': 'Nama produk yang sudah diseragamkan dari berbagai penulisan di RAB.', 'Harga': 'Harga satuan produk kami.',
  'Produk kami': 'Produk kami yang cocok dengan produk baku atau permintaan ini.', 'Harga kami': 'Harga produk kami dari spreadsheet katalog.',
  'Keluarga produk kami': 'Produk kami dengan nama dasar sama; bedanya aksesori (+ trolley, + UPS, + probe).', 'Harga varian': 'Harga varian kami, termurah sampai termahal.',
  'RS yang cukup': 'RS yang anggarannya cukup untuk salah satu varian kami (dengan toleransi) / seluruh RS yang mengusulkan.',
  'Usulan yang cukup': 'Usulan yang anggarannya cukup / seluruh usulan yang cocok.', 'Median anggaran': 'Nilai tengah harga satuan yang dianggarkan RS.',
  'Peluang': 'Indeks dari bukti di data RAB (jumlah RS dan persentase usulan yang cukup). Bukan probabilitas menang: data ini tidak memuat hasil tender.',
  'Usulan': 'Jumlah baris usulan.', 'Status': 'Penilaian pasar untuk keluarga ini.',
  'Usulan RS ≥ harga kami': 'Berapa usulan RS yang anggarannya sama dengan atau di atas harga kami.',
  'Harga usulan tertinggi': 'Harga satuan tertinggi yang diusulkan RS tersebut.', 'Harga min – tengah – maks': 'Harga satuan terendah, tengah (median), dan tertinggi.'
};
var H_RINGKAS = { 'RS': 'Jumlah satuan kerja / RS yang mengusulkan sesuai filter.', 'provinsi': 'Jumlah provinsi pada data ini.', 'produk baku': 'Jumlah produk baku berbeda.',
  'usulan': 'Jumlah baris usulan.', 'unit': 'Total unit barang yang diusulkan.', 'total nilai': 'Jumlah Qty × harga satuan seluruh usulan.' };
function tandai(el, t) {
  if (!el || !t || el.getAttribute('title')) return;
  el.setAttribute('title', t);
  var lb = el.type === 'checkbox' || el.type === 'radio' ? el.closest('label') : null;
  if (lb && !lb.getAttribute('title')) lb.setAttribute('title', t);
}
function labelTabel() {        // di HP tiap baris tabel tampil sebagai kartu; judul kolom ditempel ke tiap sel
  $$('table.tabel:not(.tabel-banding), table.banding').forEach(function (t) {
    var judul = $$('thead th', t).map(function (th) { return th.textContent.trim(); });
    $$('tbody tr', t).forEach(function (tr) {
      $$('td', tr).forEach(function (td, i) { td.setAttribute('data-label', judul[i] || ''); });
    });
  });
}
/* hint untuk seluruh isi tab Peluang (daftar, perbandingan, halaman produk) */
var H_PEL = {
  th: {
    'Ukuran': 'Ukuran yang dibandingkan antarproduk.', 'Produk kompetitor': 'Produk kompetitor yang dijadikan acuan harga oleh RS (dari kolom Link di RAB).',
    'Penyedia': 'Penyedia / merek kompetitor yang tertulis di RAB atau tautan e-katalog.', 'Harga tengah di RAB': 'Nilai tengah anggaran RS yang mengacu ke produk atau penyedia ini. Bukan harga resmi mereka.',
    'Paling sering untuk produk baku': 'Produk baku yang paling sering diacu dengan produk kompetitor ini.', 'Produk berbeda': 'Jumlah produk baku berbeda yang diacu ke penyedia ini.',
    'Varian (nama internal)': 'Nama internal varian produk kami dalam keluarga ini.', 'Usulan paling cocok': 'Jumlah usulan yang paling pas dengan varian ini (varian termahal yang anggarannya masih cukup).',
    'Sebaran': 'Porsi usulan menurut golongan harga untuk varian ini.', 'Penyedia / produk acuan': 'Penyedia atau produk acuan di RAB yang dibandingkan dengan harga kami.',
    'Selisih': 'Harga kami dibanding harga tengah acuan di RAB: negatif berarti kami lebih murah.', 'Unit usulan yang cukup': 'Jumlah unit pada usulan yang anggarannya cukup untuk produk kami.',
    'RS dan nama usulan': 'Rumah sakit pengusul dan nama usulan seperti di RAB (setelah dibakukan).', 'Produk acuan (e-katalog)': 'Produk acuan e-katalog yang tertulis pada usulan ini.',
    'Koreksi': 'Periksa usulan ini: tandai benar, pindahkan ke produk lain, atau keluarkan dari hitungan.', 'Pantauan': 'Apakah penyedia ini sudah ada di daftar kompetitor yang dipantau.'
  },
  label: {
    'Cari produk kami': 'Ketik nama produk kami untuk menyaring daftar.', 'Jenis barang': 'Tampilkan satu jenis barang saja, mis. Patient monitor atau Syringe pump.',
    'Toleransi harga': 'Usulan RS dianggap terjangkau bila harganya minimal harga kami dikurangi persen ini.', 'Minimal RS': 'Jumlah RS terjangkau minimal agar produk dianggap punya pasar.',
    'Usulan yang cukup untuk peluang tinggi': 'Persentase usulan yang anggarannya cukup agar peluang dinilai Tinggi (selain syarat jumlah RS).',
    'Urutkan': 'Urutan daftar produk kami.', 'Pindah ke produk lain': 'Ketik nama produk kami lalu pilih dari petunjuk untuk berpindah halaman.'
  },
  ukuran: {
    'Harga kami': 'Harga varian kami (termurah sampai termahal) pada keluarga ini.', 'Varian / stok': 'Jumlah varian dalam keluarga dan total stok.',
    'Permintaan (RS / usulan)': 'Jumlah RS dan jumlah usulan yang cocok dengan produk ini. Makin banyak, makin besar permintaan.',
    'RS yang anggarannya cukup': 'RS yang anggarannya cukup untuk salah satu varian kami (dengan toleransi).',
    'Kecocokan harga (usulan cukup)': 'Persentase usulan yang anggarannya cukup untuk harga kami.',
    'Median anggaran dibanding harga termurah': 'Nilai tengah anggaran RS dibanding harga varian termurah kami. Di atas 100% berarti anggaran umumnya cukup.',
    'Unit yang cukup': 'Total unit pada usulan yang anggarannya cukup.', 'Potensi nilai': 'Unit yang cukup × harga kami. Perkiraan nilai peluang, bukan jaminan penjualan.',
    'Usulan sudah diperiksa': 'Usulan yang sudah Anda tandai benar atau dipindahkan. Makin banyak, makin bisa dipercaya angkanya.',
    'Peluang': 'Indeks dari bukti di data RAB, bukan probabilitas menang.'
  },
  kpi: {
    'RS yang anggarannya cukup': 'RS yang anggarannya cukup untuk salah satu varian kami / seluruh RS yang mengusulkan.', 'Usulan yang cukup': 'Usulan yang anggarannya cukup / seluruh usulan yang cocok.',
    'Unit usulan yang cukup': 'Total unit pada usulan yang anggarannya cukup.', 'Median anggaran RS': 'Nilai tengah harga satuan yang dianggarkan RS.',
    'Potensi nilai': 'Unit yang cukup × harga kami. Perkiraan, bukan jaminan penjualan.', 'Harga produk kami': 'Harga varian termurah kami (sesuai pilihan pajak di filter).'
  },
  judul: [
    ['Produk kompetitor yang paling sering', 'Produk kompetitor yang paling sering dijadikan acuan harga oleh RS pada filter ini.'],
    ['Penyedia kompetitor yang paling sering', 'Penyedia kompetitor yang paling sering dijadikan acuan oleh RS.'],
    ['Permintaan yang belum ada produk kami', 'Produk baku yang diusulkan RS tetapi belum cocok dengan produk kami. Pasangkan bila sebenarnya ada.'],
    ['Varian dan sebaran', 'Varian produk kami dalam keluarga ini dan sebaran anggaran RS terhadap harganya.'],
    ['Posisi anggaran', 'Letak anggaran RS terhadap harga kami, beserta saran harga.'],
    ['Harga kami dibanding', 'Harga kami dibanding harga tengah anggaran RS yang mengacu ke penyedia lain.'],
    ['Produk baku yang cocok', 'Produk baku di RAB yang dicocokkan ke keluarga ini.'], ['Provinsi dengan potensi', 'Provinsi dengan unit usulan yang cukup terbanyak.'],
    ['RS dengan usulan yang cukup', 'RS yang anggarannya cukup untuk produk kami, dengan tautan ke RAB asalnya.'], ['Periksa usulan', 'Periksa apakah tiap usulan memang cocok dengan produk ini, lalu koreksi bila keliru.']
  ],
  li: [
    ['Sebaran anggaran RS', 'Sebaran harga satuan yang dianggarkan RS: kuartil bawah, median, dan kuartil atas.'], ['Posisi:', 'Letak median anggaran terhadap harga varian termurah kami.'],
    ['Sebaiknya berapa', 'Saran harga dari hitungan data RAB tanpa toleransi. Bukan jaminan menang.']
  ]
};
function hintPeluang() {
  var p = $('#panel'); if (!p || S.tab !== 'peluang') return;
  var teks = function (e) { return e.textContent.replace(/\s+/g, ' ').trim(); };
  var awalan = function (t, daftar) { for (var i = 0; i < daftar.length; i++) if (t.indexOf(daftar[i][0]) === 0) return daftar[i][1]; return ''; };
  $$('th', p).forEach(function (e) { tandai(e, H_PEL.th[teks(e)]); });
  $$('label', p).forEach(function (e) {
    var t = teks(e), k = Object.keys(H_PEL.label).filter(function (x) { return t.indexOf(x) === 0; })[0];
    if (!k) return; tandai(e, H_PEL.label[k]); $$('input:not([type=checkbox]), select', e).forEach(function (c) { tandai(c, H_PEL.label[k]); });
  });
  $$('.tabel-banding tbody tr', p).forEach(function (tr) {
    var c = tr.children, h = H_PEL.ukuran[teks(c[0])];
    for (var i = 0; i < c.length; i++) tandai(c[i], i === 0 ? h : (c[i].classList.contains('terbaik') ? 'Tertinggi di baris ini. ' : '') + (h || ''));
  });
  $$('.kpi-h', p).forEach(function (e) { var sp = e.querySelector('span'); if (sp) tandai(e, H_PEL.kpi[teks(sp)]); });
  $$('h2, h3', p).forEach(function (e) { tandai(e, e.tagName === 'H2' ? 'Nama keluarga produk kami yang sedang dibuka.' : awalan(teks(e), H_PEL.judul)); });
  $$('li', p).forEach(function (e) { tandai(e, awalan(teks(e), H_PEL.li)); });
  tandai($('#panel .bar-banding > span'), 'Jumlah produk yang dipilih untuk dibandingkan (2–4, sejenis).');
  $$('[data-lihat-banding]', p).forEach(function (e) { tandai(e, 'Tampilkan atau tutup tabel perbandingan produk yang dicentang.'); });
  $$('[data-kosong-banding]', p).forEach(function (e) { tandai(e, 'Hapus semua centang perbandingan.'); });
  $$('.tabel-banding th [data-halaman]', p).forEach(function (e) { tandai(e, 'Buka halaman produk ini.'); });
  $$('[data-kembali]', p).forEach(function (e) { tandai(e, 'Kembali ke daftar peluang, posisi gulir tetap.'); });
  $$('[data-pasang-in]', p).forEach(function (e) { tandai(e, 'Ketik nama produk kami yang sebenarnya cocok dengan permintaan ini, lalu pilih dari petunjuk.'); });
  $$('[data-pasang]', p).forEach(function (e) { tandai(e, 'Pasangkan permintaan ini ke produk kami yang dipilih. Tersimpan di sheet Peta_Banding.'); });
  $$('[data-kel-in]', p).forEach(function (e) { tandai(e, 'Ketik nama produk kami untuk ditambahkan ke keluarga ini.'); });
  $$('[data-koreksi-in]', p).forEach(function (e) { tandai(e, 'Ketik produk kami yang benar untuk usulan ini, lalu klik Pindahkan.'); });
  $$('.jalur', p).forEach(function (e) { tandai(e, 'Batang hijau: porsi usulan pada varian ini. Batang kuning: usulan di bawah varian termurah.'); });
  $$('.hal-kepala .hal-pil', p).forEach(function (e) { tandai(e, 'Penilaian peluang dan ukuran pasar untuk produk ini.'); });
  $$('td', p).forEach(function (e) { var l = e.getAttribute('data-label'); if (l) tandai(e, H_TEKS[l] || H_PEL.th[l] || l); });   // sisa sel tabel: pakai arti kolomnya
  $$('.kepala-peluang span', p).forEach(function (e) { tandai(e, H_TEKS[teks(e)] || H_PEL.th[teks(e)]); });
  $$('.baris-peluang .nama small', p).forEach(function (e) { tandai(e, 'Jenis barang, jumlah varian, dan total stok keluarga produk ini.'); });
}
function pasangHint() {
  labelTabel();
  Object.keys(H_ID).forEach(function (k) { tandai(document.getElementById(k), H_ID[k]); });
  H_SEL.forEach(function (h) { $$(h[0]).forEach(function (el) { tandai(el, h[1]); if (h[2]) { var lb = el.closest('label'); if (lb) tandai(lb, h[1]); } }); });
  $$('th, .kepala-produk span, .kepala-peluang span').forEach(function (el) {
    var t = el.textContent.replace(/\s+/g, ' ').trim();
    tandai(el, H_TEKS[t] || (t.indexOf('Sebaran per golongan') === 0 ? 'Jumlah usulan pada tiap golongan harga. Tinggi batang menunjukkan jumlahnya; arahkan kursor ke batang untuk angka pastinya.' : ''));
  });
  $$('#ringkas div').forEach(function (el) { var sp = el.querySelector('span'); if (sp) tandai(el, H_RINGKAS[sp.textContent.trim()]); });
  $$('.chip-aktif .c').forEach(function (el) { tandai(el, 'Filter aktif: ' + el.textContent); });
  $$('.statistik div').forEach(function (el) { tandai(el, 'Ringkasan produk ini pada filter yang aktif.'); });
  $$('[data-dd]').forEach(function (h) { var k = (h.dataset.dd || '').split('.')[1]; tandai($('summary', h), 'Pilih ' + (DDJ[k] || '').toLowerCase() + '. Tidak ada yang dicentang berarti semua.'); });
  $$('button.k[aria-label]').forEach(function (el) { tandai(el, el.getAttribute('aria-label')); });
  hintPeluang();
}

/* ---------------- mulai ---------------- */
function tampilMasuk(pesan) {
  document.body.classList.add('menunggu');
  $('#sumber').textContent = 'Mode internal. Masuk untuk melihat data.';
  var g = $('#galatMasuk'); g.textContent = pesan || ''; g.hidden = !pesan;
  var d = $('#dlgMasuk'); if (!d.open) d.showModal();
  $('#sandi').focus();
}
function pasangData(j) {
  DATA = normData(j);
  ADA_JENIS = uniq(DATA.map(function (r) { return r.jenis; }));
  if (ADA_JENIS.indexOf(S.jenis) < 0) S.jenis = ADA_JENIS[0] || S.jenis;
  REV = null; cacheMatch = {};
}
function tampilkan() {
  document.body.classList.remove('menunggu');
  $$('#filter [data-dd]').forEach(ddBangun);
  $$('#dlgBagikan [data-dd]').forEach(ddBangun);
  banner('');
  render();
}
function perRS(rows) {                        // gabung per RS: file, harga, dan acuan yang sama jadi satu baris
  var g = {}, out = [];
  rows.forEach(function (r) {
    var k = [r.id, r.harga, r.link, r.penyedia, r.satuan].join('|'), o = g[k];
    if (!o) { o = g[k] = Object.assign({}, r, { qty: 0, total: 0, kunci: [], daftarRuang: [], daftarBaris: [] }); out.push(o); }
    o.qty += r.qty; o.total += r.total; o.kunci.push(kunciBaris(r));
    var ru = r.ruang + (r.sub ? ' - ' + r.sub : '');
    if (o.daftarRuang.indexOf(ru) < 0) o.daftarRuang.push(ru);
    o.daftarBaris.push((r.tab === o.tab ? '' : r.tab + ' ') + r.baris);
  });
  out.forEach(function (o) { o.ruang = o.daftarRuang.join(', '); o.sub = ''; o.baris = o.daftarBaris.join(', '); });
  return out;
}
/* ---------------- klik judul kolom untuk mengurutkan ---------------- */
function nilaiUrut(sel) {                       // angka (Rp, jt, M, unit) atau teks
  var t = (sel ? sel.innerText : '').trim().split('\n')[0];
  var m = t.match(/^(?:Rp|<|≥)?\s*(\d[\d.]*(?:,\d+)?)/i);
  if (!m) return t.toLowerCase();
  var x = Number(m[1].replace(/\./g, '').replace(',', '.')), sat = t.match(/\d\s*(jt|M)\b/);
  return x * (sat ? (sat[1] === 'M' ? 1e9 : 1e6) : 1);
}
document.addEventListener('click', function (e) {
  var th = e.target.closest('th');
  if (th && !th.querySelector('input') && th.closest('table') && th.closest('table').tBodies[0]) {
    var tb = th.closest('table').tBodies[0], i = th.cellIndex, naik = th.getAttribute('aria-sort') !== 'ascending';
    Array.from(th.parentNode.cells).forEach(function (c) { c.removeAttribute('aria-sort'); if (!c.querySelector('input')) c.textContent = c.textContent.replace(/ [▲▼]$/, ''); });
    th.setAttribute('aria-sort', naik ? 'ascending' : 'descending');
    th.textContent += naik ? ' ▲' : ' ▼';
    Array.from(tb.rows).sort(function (a, b) {
      var x = nilaiUrut(a.cells[i]), y = nilaiUrut(b.cells[i]);
      var d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'id', { numeric: true });
      return naik ? d : -d;
    }).forEach(function (tr) { tb.appendChild(tr); });
    return;
  }
  var sp = e.target.closest('.kepala-produk > span');
  if (!sp) return;
  var k = ['nama', 'rs', 'qty', 'med'][Array.prototype.indexOf.call(sp.parentNode.children, sp)];
  if (!k) return;
  S.balik = S.urut === k ? !S.balik : false;
  S.urut = k; $('#urut').value = k; render();
});
var gayaUrut = document.createElement('style');
gayaUrut.textContent = 'th,.kepala-produk>span:nth-child(-n+4){cursor:pointer;user-select:none}';
document.head.appendChild(gayaUrut);
function kunciBaris(r) { return [r.id, r.tab, r.baris].join('|'); }
document.addEventListener('change', function (e) {
  if (!e.target.matches('[data-semua]')) return;
  e.target.closest('table').querySelectorAll('[data-pilih]').forEach(function (c) { c.checked = e.target.checked; });
});
document.addEventListener('click', function (e) {
  var t = e.target.closest('[data-pindah]'); if (!t) return;
  var kotak = t.closest('section'), nama = kotak.querySelector('[data-tujuan]').value.trim();
  var kunci = Array.from(kotak.querySelectorAll('[data-pilih]:checked')).reduce(function (a, c) { return a.concat(c.dataset.pilih.split('~~')); }, []);
  if (!kunci.length || !nama) { banner('Centang usulan dan isi kelompok tujuan dulu.'); return; }
  t.disabled = true;
  api('pindah_baris', { sesi: SESI, kunci: kunci, nama: nama }).then(function () {
    DATA.forEach(function (r) { if (kunci.indexOf(kunciBaris(r)) >= 0) r.produk = nama; });
    banner(''); REV = null; render();
  }).catch(function (err) {
    t.disabled = false;
    if (err.kode === 'sesi') galatApi(err); else banner('Gagal memindahkan: ' + err.message);
  });
});

function muatInternal() {
  $('#sumber').textContent = 'Memuat data…';
  return api('data', { sesi: SESI }).then(function (j) {
    INT = true;
    document.body.classList.add('mode-internal');
    $('#lencanaMode').textContent = 'Internal'; $('#lencanaMode').className = 'mode internal'; $('#lencanaMode').hidden = false;
    pasangData(j);
    PRODUK = j.produk || []; PETA = j.peta || {};
    PROD_BY = {}; PRODUK.forEach(function (p) { PROD_BY[p.nama] = p; }); KOR = {}; KEL = {}; KOMP = {}; KOMP_ADA = false;
    $('#sumber').textContent = ni.format(DATA.length) + ' usulan, ' + ni.format(PRODUK.length) + ' produk sendiri (harga dan stok langsung dari spreadsheet katalog). Diperbarui ' + new Date(j.diperbarui).toLocaleString('id-ID') + '.';
    tampilkan();
    api('koreksi_baca', { sesi: SESI }).then(function (k) {
      KOR = k.koreksi || {}; KEL = k.keluarga || {};
      if (S.tab === 'peluang') render();
    }).catch(function () { /* Apps Script koreksi belum dipasang: fitur koreksi tetap jalan di sesi ini, tanpa penyimpanan */ });
    api('kompetitor_baca', { sesi: SESI }).then(function (k) {
      KOMP = {}; (k.daftar || []).forEach(function (x) { KOMP[x.username] = x; }); KOMP_ADA = !!k.ada;
      if (S.tab === 'peluang') render();
    }).catch(function () { /* aksi kompetitor_baca belum dipasang atau Sheet kompetitor belum terhubung: kolom Pantauan spy disembunyikan */ });
  }).catch(galatApi);
}
function muatBagikan() {
  $('#sumber').textContent = 'Memuat data…';
  api('data_bagikan', { token: TOKEN }).then(function (j) {
    INT = false; META = j.meta; CAKUPAN = j.cakupan;
    $('#lencanaMode').textContent = 'Data bagikan'; $('#lencanaMode').hidden = false;
    pasangData(j);
    $('#sumber').textContent = (META.label ? META.label + '. ' : '') + ni.format(DATA.length) + ' usulan. Berlaku sampai ' + tgl(META.berlaku) + '.';
    tampilkan();
    var batas = FK.filter(function (k) { return CAKUPAN[k] && CAKUPAN[k].length; }).map(function (k) { return DDJ[k] + ': ' + banyak(CAKUPAN[k], 2); });
    if (batas.length) banner('Data dibatasi untuk ' + batas.join(' · '));
  }).catch(function (e) { document.body.classList.add('menunggu'); $('#sumber').textContent = ''; banner(e.message); });
}
function mulai() {
  bacaHash();
  if (window.matchMedia('(max-width: 700px)').matches) $('.filter-lipat').open = false;
  pasangEvent();
  pasangPratinjau();
  pasangHint();
  var tunda = null;
  new MutationObserver(function () { clearTimeout(tunda); tunda = setTimeout(pasangHint, 60); }).observe(document.body, { childList: true, subtree: true });
  if (!CFG.apiUrl) { banner('apiUrl belum diisi di js/config.js.'); return; }
  if (TOKEN) { muatBagikan(); return; }
  SESI = sessionStorage.getItem('rab_sesi');
  if (SESI) muatInternal(); else tampilMasuk();
}
mulai();
})();
