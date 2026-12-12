(function () {
'use strict';
var CFG = window.RAB_CONFIG;
var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

/* ---------------- util ---------------- */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function num(v) {
  if (typeof v === 'number') return v;
  var s = String(v == null ? '' : v).trim();
  if (!s) return 0;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  s = s.replace(/[^\d,.-]/g, '');
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/[.,]/g, '');
  return Number(s) || 0;
}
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

/* ---------------- state ---------------- */
var S = {
  jenis: 'Alat Kesehatan', prov: [], ruang: [], q: '', gap: false, urut: 'rs',
  edges: CFG.batasHargaAwal.slice(), ukur: 'usulan', pajak: 'pajak',
  tab: 'produk', buka: null, khusus: {}, peta: {}, lihat: false, band: null
};
var DATA = [], PRODUK = [], PETA_SHEET = {}, SAMPLE = false;
var tampil = { produk: 60, data: 200 };

function simpanHash() {
  var o = {
    j: S.jenis, p: S.prov, r: S.ruang, q: S.q, g: S.gap ? 1 : 0, u: S.urut, e: S.edges, k: S.ukur, x: S.pajak,
    t: S.tab, b: S.buka, kh: S.khusus, pt: S.peta
  };
  try {
    var js = JSON.stringify(o);
    history.replaceState(null, '', '#s=' + btoa(unescape(encodeURIComponent(js))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + (S.lihat ? '&lihat=1' : ''));
  } catch (e) { /* abaikan */ }
}
function bacaHash() {
  var h = location.hash.slice(1);
  if (/(^|&)lihat=1/.test(h)) S.lihat = true;
  var m = h.match(/(?:^|&)s=([^&]+)/);
  if (!m) return;
  try {
    var b = m[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    var o = JSON.parse(decodeURIComponent(escape(atob(b))));
    if (o.j) S.jenis = o.j;
    if (o.p) S.prov = o.p;
    if (o.r) S.ruang = o.r;
    if (o.q) S.q = o.q;
    S.gap = !!o.g;
    if (o.u) S.urut = o.u;
    if (o.e && o.e.length) S.edges = o.e;
    if (o.k) S.ukur = o.k;
    if (o.x) S.pajak = o.x;
    if (o.t) S.tab = o.t;
    if (o.b) S.buka = o.b;
    if (o.kh) S.khusus = o.kh;
    if (o.pt) S.peta = o.pt;
  } catch (e) { /* tautan rusak: pakai bawaan */ }
}
function bangunUrl(lihat) {
  simpanHash();
  var base = location.href.split('#')[0];
  var h = location.hash.replace(/&lihat=1/, '');
  return base + h + (lihat ? '&lihat=1' : '');
}

/* ---------------- muat data ---------------- */
function ambilCsv(url) {
  return fetch(url, { cache: 'no-store' }).then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.text();
  }).then(function (t) {
    if (/^\s*<!doctype html|^\s*<html/i.test(t)) throw new Error('bukan CSV (sheet belum dipublikasikan?)');
    return Papa.parse(t, { header: true, skipEmptyLines: true }).data;
  });
}
function muat(urlUtama, contoh, nama) {
  if (!urlUtama) return ambilCsv(contoh).then(function (d) { return { rows: d, contoh: true }; });
  return ambilCsv(urlUtama).then(function (d) { return { rows: d, contoh: false }; }).catch(function (e) {
    banner('Sheet "' + nama + '" gagal dimuat (' + e.message + '). Memakai data contoh.');
    return ambilCsv(contoh).then(function (d) { return { rows: d, contoh: true }; });
  });
}
function banner(t) { var b = $('#banner'); b.textContent = t; b.hidden = !t; }

function normData(rows) {
  return rows.map(function (r) {
    var q = num(r['Qty']), h = num(r['Harga Satuan']);
    return {
      id: r['FileID'], rs: (r['RS'] || '').trim(), prov: (r['Provinsi'] || '').trim(), kab: r['Kab/Kota'] || '',
      jenis: r['Jenis'] || 'Alat Kesehatan', ruang: r['Ruangan Baku'] || '(Tanpa ruangan)', sub: r['Sub Bagian'] || '',
      produk: (r['Produk Baku'] || r['Produk Asal'] || '').trim(), asal: r['Produk Asal'] || '', qty: q,
      satuan: r['Satuan Baku'] || r['Satuan Asal'] || '', harga: h, total: q * h, link: r['Link'] || '', penyedia: r['Penyedia'] || ''
    };
  }).filter(function (x) { return x.produk && x.rs; });
}
function normProduk(rows) {
  return rows.map(function (r) {
    return {
      id: r['ID_Produk'], nama: (r['Nama_Produk'] || '').trim(), status: r['Status'] || '', kat: r['Kategori'] || '',
      dpp: num(r['Harga_Sebelum_Pajak']), pajak: num(r['Harga_Termasuk_Pajak']), merek: r['Merek'] || '',
      stok: num(r['Akumulasi_Stok']), tkdn: r['TKDN'] || '', gambar: r['URL_Gambar'] || '', url: r['URL_Produk'] || ''
    };
  }).filter(function (x) { return x.nama; });
}

/* ---------------- pencocokan produk sendiri ---------------- */
var STOP = new Set(['elitech', 'dengan', 'with', 'set', 'unit', 'tipe', 'type', 'for', 'and', 'dan', 'the', 'of', 'logo', 'medical', 'untuk', 'pro']);
var SIN = { pasien: 'patient', infus: 'infusion', infuse: 'infusion', timbangan: 'scale', bayi: 'baby', anestesi: 'anesthesia', anesthesi: 'anesthesia', mesin: 'machine', lampu: 'lamp', operasi: 'operating', meja: 'table', jantung: 'cardiac' };
function toks(s) {
  return uniq(String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (w) { return w.length >= 3 && !STOP.has(w); }).map(function (w) { return SIN[w] || w; }));
}
function hargaSendiri(p) { return S.pajak === 'pajak' ? (p.pajak || p.dpp) : (p.dpp || p.pajak); }
var cacheMatch = {};
function otomatis(namaBaku) {
  if (cacheMatch[namaBaku]) return cacheMatch[namaBaku];
  var t = toks(namaBaku), out = [];
  if (t.length) {
    var perlu = Math.max(1, Math.ceil(t.length * 0.67));
    PRODUK.forEach(function (p) {
      if (CFG.kategoriDiabaikan.indexOf(p.kat) >= 0 || !p.pajak && !p.dpp) return;
      var pt = p._t || (p._t = toks(p.nama)), set = new Set(pt), hit = 0;
      t.forEach(function (w) { if (set.has(w)) hit++; });
      if (hit >= perlu) out.push({ p: p, skor: hit / t.length - (pt.length - hit) * 0.01 });
    });
    out.sort(function (a, b) { return b.skor - a.skor; });
  }
  return cacheMatch[namaBaku] = out.slice(0, 8).map(function (x) { return x.p; });
}
function cocok(namaBaku) {  // -> {daftar, manual}
  var man = S.peta[namaBaku] || (PETA_SHEET[namaBaku] && PETA_SHEET[namaBaku].length ? PETA_SHEET[namaBaku] : null);
  if (man) {
    var by = {};
    PRODUK.forEach(function (p) { by[p.nama] = p; });
    return { daftar: man.map(function (n) { return by[n]; }).filter(Boolean), manual: true };
  }
  return { daftar: otomatis(namaBaku), manual: false };
}

/* ---------------- olah data ---------------- */
function baris() {
  var q = S.q.trim().toLowerCase();
  return DATA.filter(function (r) {
    if (r.jenis !== S.jenis) return false;
    if (S.prov.length && S.prov.indexOf(r.prov) < 0) return false;
    if (S.ruang.length && S.ruang.indexOf(r.ruang) < 0) return false;
    if (q && (r.produk + ' ' + r.asal + ' ' + r.rs).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
}
function edgesUntuk(nama) { return S.khusus[nama] || S.edges; }
function agregat(rows) {
  var g = {};
  rows.forEach(function (r) {
    var a = g[r.produk] || (g[r.produk] = { nama: r.produk, rows: [], rs: new Set(), qty: 0, nilai: 0, hg: [] });
    a.rows.push(r); a.rs.add(r.rs); a.qty += r.qty; a.nilai += r.total; if (r.harga > 0) a.hg.push(r.harga);
  });
  var out = Object.keys(g).map(function (k) {
    var a = g[k], e = edgesUntuk(a.nama);
    a.edges = e;
    a.band = []; for (var i = 0; i <= e.length; i++) a.band.push(0);
    a.rows.forEach(function (r) { if (r.harga > 0) a.band[bandIdx(r.harga, e)] += S.ukur === 'unit' ? r.qty : 1; });
    a.min = a.hg.length ? Math.min.apply(null, a.hg) : 0;
    a.max = a.hg.length ? Math.max.apply(null, a.hg) : 0;
    a.med = median(a.hg);
    return a;
  });
  return out;
}
function urutkan(list) {
  var k = S.urut;
  list.sort(function (a, b) {
    if (k === 'nama') return a.nama.localeCompare(b.nama);
    if (k === 'qty') return b.qty - a.qty;
    if (k === 'med') return b.med - a.med;
    if (k === 'nilai') return b.nilai - a.nilai;
    return b.rs.size - a.rs.size || b.rows.length - a.rows.length;
  });
  return list;
}

/* ---------------- render: filter ---------------- */
function hitung(rows, key) { var m = {}; rows.forEach(function (r) { m[r[key]] = (m[r[key]] || 0) + 1; }); return m; }
function renderFilter() {
  var dasar = DATA.filter(function (r) { return r.jenis === S.jenis; });
  var cp = hitung(S.ruang.length ? dasar.filter(function (r) { return S.ruang.indexOf(r.ruang) >= 0; }) : dasar, 'prov');
  var cari = $('#cariProv').value.trim().toLowerCase();
  var provs = Object.keys(hitung(dasar, 'prov')).sort().filter(function (p) { return !cari || p.toLowerCase().indexOf(cari) >= 0; });
  $('#listProv').innerHTML = provs.length ? provs.map(function (p) {
    return '<label><input type="checkbox" data-prov="' + esc(p) + '"' + (S.prov.indexOf(p) >= 0 ? ' checked' : '') + '><span>' + esc(p) + '</span><span class="n">' + (cp[p] || 0) + '</span></label>';
  }).join('') : '<div class="kosong">Tidak ada provinsi yang cocok.</div>';
  var cr = hitung(S.prov.length ? dasar.filter(function (r) { return S.prov.indexOf(r.prov) >= 0; }) : dasar, 'ruang');
  var rooms = Object.keys(hitung(dasar, 'ruang')).sort();
  $('#listRuang').innerHTML = rooms.map(function (p) {
    return '<label><input type="checkbox" data-ruang="' + esc(p) + '"' + (S.ruang.indexOf(p) >= 0 ? ' checked' : '') + '><span>' + esc(p) + '</span><span class="n">' + (cr[p] || 0) + '</span></label>';
  }).join('');
  $('#bantuProv').textContent = S.prov.length ? S.prov.length + ' provinsi dipilih.' : 'Tidak ada yang dicentang = semua provinsi.';
  $('#edges').value = S.edges.join(', ');
  $$('input[name=jenis]').forEach(function (i) { i.checked = i.value === S.jenis; });
  $$('input[name=ukur]').forEach(function (i) { i.checked = i.value === S.ukur; });
  $$('input[name=pajak]').forEach(function (i) { i.checked = i.value === S.pajak; });
  $('#cari').value = S.q; $('#gap').checked = S.gap; $('#urut').value = S.urut;
  $('#lblGap').style.display = S.jenis === 'Alat Kesehatan' && S.tab === 'produk' ? '' : 'none';
  $('#grupRuang').style.display = '';
  $$('.tab button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === S.tab ? 'true' : 'false'); });
  $('#urut').parentNode.style.display = S.tab === 'produk' ? '' : 'none';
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
  var c = [];
  if (S.prov.length) c.push('Provinsi: ' + (S.prov.length > 3 ? S.prov.slice(0, 3).join(', ') + ' +' + (S.prov.length - 3) : S.prov.join(', ')));
  if (S.ruang.length) c.push('Ruangan: ' + (S.ruang.length > 3 ? S.ruang.slice(0, 3).join(', ') + ' +' + (S.ruang.length - 3) : S.ruang.join(', ')));
  if (S.q) c.push('Cari: ' + S.q);
  if (S.gap && S.jenis === 'Alat Kesehatan') c.push('Belum ada produk kami');
  c.unshift(S.jenis);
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
      html += '<button type="button" class="k' + (S.band === i ? ' dipilih' : '') + '" data-band="' + i + '" style="height:' + hgt + '%;background:' + ramp(i, n) + '" aria-label="' + esc(lab[i] + ': ' + a.band[i]) + '"><span class="jml">' + (a.band[i] || '') + '</span>' + pins + '</button>';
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

/* ---------------- render: tab produk ---------------- */
function renderProduk(rows) {
  var list = agregat(rows);
  var punyaKatalog = S.jenis === 'Alat Kesehatan' && PRODUK.length > 0;
  list.forEach(function (a) { a.n = punyaKatalog ? cocok(a.nama).daftar.length : 0; });
  if (S.gap && punyaKatalog) list = list.filter(function (a) { return a.n === 0; });
  urutkan(list);
  if (!list.length) { $('#panel').innerHTML = '<div class="kosong-besar"><b>Tidak ada produk yang cocok</b>Longgarkan filter provinsi, ruangan, atau kata pencarian.</div>'; return; }
  var tot = rows.length ? 1 : 0, bagian = list.slice(0, tampil.produk);
  var h = '<div class="kepala-produk"><span>Produk</span><span class="num">RS</span><span class="num">Unit</span><span class="k4">Harga min – tengah – maks</span><span class="k5">Sebaran per golongan harga' + (S.ukur === 'unit' ? ' (unit)' : '') + '</span></div>';
  bagian.forEach(function (a) {
    var terbuka = S.buka === a.nama;
    h += '<details class="baris-produk" data-produk="' + esc(a.nama) + '"' + (terbuka ? ' open' : '') + '><summary>' +
      '<div class="nama">' + esc(a.nama) + (a.n ? '<br><span class="lencana">' + a.n + ' produk kami</span>' : '') + '</div>' +
      '<div class="num">' + a.rs.size + '</div><div class="num">' + ni.format(a.qty) + '</div>' +
      '<div class="rentang">' + (a.min ? rp(a.min) + ' – ' + rp(a.max) + '<small>tengah ' + rp(a.med) + '</small>' : '-') + '</div>' +
      '<div>' + tangga(a, false, punyaKatalog ? pinsDari(a.nama) : []) + '</div></summary>' +
      '<div class="detail" data-detail="1">' + (terbuka ? detail(a, punyaKatalog) : '') + '</div></details>';
  });
  if (list.length > bagian.length) h += '<button type="button" class="btn lanjut" id="lanjutProduk">Tampilkan ' + Math.min(60, list.length - bagian.length) + ' lagi (sisa ' + (list.length - bagian.length) + ')</button>';
  $('#panel').innerHTML = h;
}
function detail(a, punyaKatalog) {
  var rows = a.rows.slice().sort(function (x, y) { return y.harga - x.harga; });
  var lab = bandLabels(a.edges);
  var tampilRows = S.band === null ? rows : rows.filter(function (r) { return r.harga > 0 && bandIdx(r.harga, a.edges) === S.band; });
  var c = punyaKatalog ? cocok(a.nama) : { daftar: [], manual: false };
  var pins = c.daftar.map(function (p) { return { nama: p.nama, h: hargaSendiri(p) }; }).filter(function (p) { return p.h > 0; });
  var h = '<section><h3>Sebaran harga usulan' + (S.band !== null ? ' · golongan ' + esc(lab[S.band]) : '') + '</h3>' + tangga(a, true, pins) +
    '<p class="bantu">Klik batang untuk menyaring daftar usulan di bawah' + (pins.length ? '. Penanda kuning = harga produk kami.' : '.') + '</p></section>';
  h += '<section class="statistik"><div><b>' + a.rows.length + '</b>usulan</div><div><b>' + a.rs.size + '</b>RS</div><div><b>' + ni.format(a.qty) + '</b>unit</div>' +
    '<div><b>' + rp(a.min) + '</b>harga terendah</div><div><b>' + rp(a.med) + '</b>harga tengah</div><div><b>' + rp(a.max) + '</b>harga tertinggi</div><div><b>' + rp(a.nilai) + '</b>total nilai</div></section>';
  h += '<section class="khusus khusus-edit"><label>Golongan khusus produk ini (jt): <input type="text" data-khusus="' + esc(a.nama) + '" value="' + esc(S.khusus[a.nama] ? S.khusus[a.nama].join(', ') : '') + '" placeholder="' + esc(S.edges.join(', ')) + '"></label>' +
    (S.khusus[a.nama] ? '<button type="button" class="tautan" data-hapus-khusus="' + esc(a.nama) + '">Pakai golongan umum</button>' : '') + '</section>';
  if (S.jenis === 'Alat Kesehatan') {
    h += '<section><h3>Perbandingan dengan produk sendiri' + (c.manual ? '<span class="tag">pilihan manual</span>' : '<span class="tag">cocok otomatis</span>') + '</h3>';
    if (!PRODUK.length) h += '<p class="kosong-info">Daftar produk sendiri belum dimuat.</p>';
    else {
      if (c.daftar.length) {
        h += '<table class="banding"><thead><tr><th>Produk kami</th><th class="num">Harga</th><th>Golongan</th><th class="num">Usulan RS ≥ harga kami</th><th></th></tr></thead><tbody>';
        c.daftar.forEach(function (p) {
          var hs = hargaSendiri(p), n = a.rows.filter(function (r) { return r.harga >= hs; }).length, tot = a.rows.filter(function (r) { return r.harga > 0; }).length;
          h += '<tr><td>' + (p.url ? '<a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.nama) + '</a>' : esc(p.nama)) + (p.status && p.status !== 'ACTIVE' ? '<span class="tag">' + esc(p.status.toLowerCase().replace('_', ' ')) + '</span>' : '') + '</td>' +
            '<td class="num">' + rpPenuh(hs) + '</td><td>' + esc(bandLabels(a.edges)[bandIdx(hs, a.edges)]) + '</td>' +
            '<td class="num">' + (tot ? n + ' dari ' + tot + ' (' + Math.round(n * 100 / tot) + '%)' : '-') + '</td>' +
            '<td><button type="button" class="x" data-lepas="' + esc(p.nama) + '" aria-label="Lepas ' + esc(p.nama) + '">×</button></td></tr>';
        });
        h += '</tbody></table><p class="bantu">Persentase tinggi berarti harga kami di bawah banyak anggaran usulan RS.</p>';
      } else h += '<p class="kosong-info">Belum ada produk kami yang cocok. Pilih manual di bawah bila ada.</p>';
      h += '<div class="pilih-sendiri"><select data-tambah="' + esc(a.nama) + '" aria-label="Tambah produk sendiri"><option value="">Tambah produk sendiri…</option>' +
        PRODUK.filter(function (p) { return CFG.kategoriDiabaikan.indexOf(p.kat) < 0; }).map(function (p) { return '<option value="' + esc(p.nama) + '">' + esc(p.nama) + '</option>'; }).join('') + '</select>' +
        (c.manual ? '<button type="button" class="tautan" data-auto="' + esc(a.nama) + '">Kembali ke otomatis</button>' : '') +
        (S.peta[a.nama] ? '<button type="button" class="tautan" data-salin-peta="1">Salin pemetaan untuk Sheet</button>' : '') + '</div>';
    }
    h += '</section>';
  }
  h += '<section><h3>Daftar usulan (' + tampilRows.length + ')</h3><div class="tabel-bungkus"><table class="tabel"><thead><tr><th>RS</th><th>Provinsi</th><th>Ruangan</th><th class="num">Qty</th><th class="num">Harga satuan</th><th>Golongan</th><th>Penyedia acuan</th></tr></thead><tbody>' +
    tampilRows.slice(0, 200).map(function (r) {
      return '<tr><td>' + esc(r.rs) + '<div class="kecil">' + esc(r.kab) + '</div></td><td>' + esc(r.prov) + '</td><td>' + esc(r.ruang) + (r.sub ? '<div class="kecil">' + esc(r.sub) + '</div>' : '') + '</td><td class="num">' + ni.format(r.qty) + ' ' + esc(r.satuan) + '</td><td class="num">' + rpPenuh(r.harga) + '</td><td>' + esc(r.harga > 0 ? bandLabels(a.edges)[bandIdx(r.harga, a.edges)] : '-') + '</td><td>' + (r.link ? '<a href="' + esc(r.link) + '" target="_blank" rel="noopener">' + esc(r.penyedia || 'tautan') + '</a>' : esc(r.penyedia)) + '</td></tr>';
    }).join('') + '</tbody></table></div>' + (tampilRows.length > 200 ? '<p class="bantu">Menampilkan 200 pertama. Unduh Excel untuk semuanya.</p>' : '') + '</section>';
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
  $('#panel').innerHTML = '<div class="tabel-bungkus"><table class="tabel"><thead><tr><th>Provinsi</th><th>RS</th><th>Ruangan</th><th>Produk</th><th class="num">Qty</th><th class="num">Harga satuan</th><th class="num">Total</th><th>Golongan</th></tr></thead><tbody>' +
    bagian.map(function (r) {
      return '<tr><td>' + esc(r.prov) + '</td><td>' + esc(r.rs) + '</td><td>' + esc(r.ruang) + '</td><td>' + esc(r.produk) + '</td><td class="num">' + ni.format(r.qty) + ' ' + esc(r.satuan) + '</td><td class="num">' + rpPenuh(r.harga) + '</td><td class="num">' + rpPenuh(r.total) + '</td><td>' + esc(r.harga > 0 ? bandLabels(S.edges)[bandIdx(r.harga, S.edges)] : '-') + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
    (r2.length > bagian.length ? '<button type="button" class="btn lanjut" id="lanjutData">Tampilkan ' + Math.min(200, r2.length - bagian.length) + ' lagi (sisa ' + (r2.length - bagian.length) + ')</button>' : '');
}

function render() {
  var rows = baris();
  renderFilter();
  renderRingkas(rows);
  if (S.tab === 'produk') renderProduk(rows); else if (S.tab === 'ruangan') renderRuangan(rows); else renderData(rows);
  document.body.classList.toggle('lihat', S.lihat);
  simpanHash();
}

/* ---------------- ekspor ---------------- */
function exportExcel() {
  var rows = baris(), list = urutkan(agregat(rows)), wb = XLSX.utils.book_new();
  var edges = S.edges, lab = bandLabels(edges);
  var info = [['Filter', 'Nilai'], ['Jenis', S.jenis], ['Provinsi', S.prov.join(', ') || 'Semua'], ['Ruangan', S.ruang.join(', ') || 'Semua'], ['Pencarian', S.q || '-'],
    ['Golongan harga (jt)', edges.join(', ')], ['Dibuat', new Date().toLocaleString('id-ID')], ['Sumber', SAMPLE ? 'Data contoh' : 'Google Sheet']];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info), 'Filter');
  var rp1 = [['Produk Baku', 'Jml RS', 'Jml Usulan', 'Total Qty', 'Harga Min', 'Harga Tengah', 'Harga Maks', 'Total Nilai'].concat(lab.map(function (l) { return 'Golongan ' + l; })).concat(['Produk Kami (cocok)'])];
  list.forEach(function (a) {
    var e = a.edges, b = a.band;
    var mine = S.jenis === 'Alat Kesehatan' && PRODUK.length ? cocok(a.nama).daftar.map(function (p) { return p.nama + ' (' + hargaSendiri(p) + ')'; }).join('; ') : '';
    rp1.push([a.nama, a.rs.size, a.rows.length, a.qty, a.min, a.med, a.max, a.nilai].concat(b.length === lab.length ? b : b).concat([mine]));
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rp1), 'Ringkasan Produk');
  var g = {};
  rows.forEach(function (r) { var k = [r.prov, r.rs, r.ruang].join('|'); (g[k] || (g[k] = { r: r, p: {}, n: 0, q: 0, v: 0 })); g[k].n++; g[k].q += r.qty; g[k].v += r.total; g[k].p[r.produk] = (g[k].p[r.produk] || 0) + r.qty; });
  var rr = [['Provinsi', 'Kab/Kota', 'RS', 'Ruangan', 'Jml Produk', 'Jml Usulan', 'Total Qty', 'Total Nilai', 'Daftar Produk (qty)']];
  Object.keys(g).sort().forEach(function (k) {
    var x = g[k];
    rr.push([x.r.prov, x.r.kab, x.r.rs, x.r.ruang, Object.keys(x.p).length, x.n, x.q, x.v, Object.keys(x.p).sort(function (a, b) { return x.p[b] - x.p[a]; }).map(function (p) { return p + ' (' + x.p[p] + ')'; }).join('; ')]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rr), 'Rekap Ruangan');
  var dd = [['Provinsi', 'Kab/Kota', 'RS', 'Ruangan', 'Sub Bagian', 'Produk Baku', 'Produk Asal', 'Qty', 'Satuan', 'Harga Satuan', 'Total', 'Golongan Harga', 'Penyedia Acuan', 'Tautan Acuan']];
  rows.forEach(function (r) { dd.push([r.prov, r.kab, r.rs, r.ruang, r.sub, r.produk, r.asal, r.qty, r.satuan, r.harga, r.total, r.harga > 0 ? bandLabels(S.edges)[bandIdx(r.harga, S.edges)] : '', r.penyedia, r.link]); });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dd), 'Data Rinci');
  XLSX.writeFile(wb, 'kebutuhan-rs-2027-' + (S.jenis === 'Sarana' ? 'sarana' : 'alkes') + '.xlsx');
}

/* ---------------- events ---------------- */
function ubah(fn) { fn(); render(); }
function pasangEvent() {
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches('[data-prov]')) ubah(function () { var v = t.dataset.prov, i = S.prov.indexOf(v); if (t.checked && i < 0) S.prov.push(v); if (!t.checked && i >= 0) S.prov.splice(i, 1); });
    else if (t.matches('[data-ruang]')) ubah(function () { var v = t.dataset.ruang, i = S.ruang.indexOf(v); if (t.checked && i < 0) S.ruang.push(v); if (!t.checked && i >= 0) S.ruang.splice(i, 1); });
    else if (t.name === 'jenis') ubah(function () { S.jenis = t.value; S.ruang = []; S.buka = null; S.band = null; S.gap = false; });
    else if (t.name === 'ukur') ubah(function () { S.ukur = t.value; });
    else if (t.name === 'pajak') ubah(function () { S.pajak = t.value; });
    else if (t.id === 'gap') ubah(function () { S.gap = t.checked; });
    else if (t.id === 'urut') ubah(function () { S.urut = t.value; });
    else if (t.id === 'edges') { var ed = parseEdges(t.value); ubah(function () { if (ed) S.edges = ed; }); }
    else if (t.matches('[data-khusus]')) { var ek = parseEdges(t.value); ubah(function () { if (ek) S.khusus[t.dataset.khusus] = ek; else delete S.khusus[t.dataset.khusus]; }); }
    else if (t.matches('[data-tambah]') && t.value) ubah(function () {
      var n = t.dataset.tambah, cur = S.peta[n] || cocok(n).daftar.map(function (p) { return p.nama; });
      if (cur.indexOf(t.value) < 0) cur = cur.concat([t.value]);
      S.peta[n] = cur;
    });
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'cari') { clearTimeout(pasangEvent._t); pasangEvent._t = setTimeout(function () { S.q = t.value; tampil.produk = 60; tampil.data = 200; render(); $('#cari').focus(); }, 200); }
    if (t.id === 'cariProv') renderFilter();
  });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button'); if (!t) return;
    if (t.id === 'provKosong') ubah(function () { S.prov = []; });
    else if (t.id === 'provSemua') ubah(function () { $$('#listProv [data-prov]').forEach(function (i) { if (S.prov.indexOf(i.dataset.prov) < 0) S.prov.push(i.dataset.prov); }); });
    else if (t.id === 'ruangKosong') ubah(function () { S.ruang = []; });
    else if (t.id === 'btnReset') ubah(function () { S.prov = []; S.ruang = []; S.q = ''; S.gap = false; S.band = null; S.edges = CFG.batasHargaAwal.slice(); S.khusus = {}; $('#cariProv').value = ''; });
    else if (t.dataset.edges) ubah(function () { S.edges = parseEdges(t.dataset.edges); });
    else if (t.dataset.tab) ubah(function () { S.tab = t.dataset.tab; S.band = null; });
    else if (t.dataset.band !== undefined) ubah(function () { var b = Number(t.dataset.band); S.band = S.band === b ? null : b; });
    else if (t.dataset.lepas) ubah(function () { var n = t.closest('[data-produk]').dataset.produk; var cur = (S.peta[n] || cocok(n).daftar.map(function (p) { return p.nama; })).filter(function (x) { return x !== t.dataset.lepas; }); S.peta[n] = cur; });
    else if (t.dataset.auto) ubah(function () { delete S.peta[t.dataset.auto]; });
    else if (t.dataset.hapusKhusus) ubah(function () { delete S.khusus[t.dataset.hapusKhusus]; });
    else if (t.dataset.salinPeta) salinPeta();
    else if (t.id === 'lanjutProduk') { tampil.produk += 60; render(); }
    else if (t.id === 'lanjutData') { tampil.data += 200; render(); }
    else if (t.id === 'btnExcel' || t.id === 'btnExcel2') exportExcel();
    else if (t.id === 'btnBagikan') { $('#urlLihat').value = bangunUrl(true); $('#urlBiasa').value = bangunUrl(false); $('#dlgBagikan').showModal(); }
    else if (t.dataset.salin) { var inp = $('#' + t.dataset.salin); inp.select(); (navigator.clipboard ? navigator.clipboard.writeText(inp.value) : Promise.reject()).catch(function () { document.execCommand('copy'); }); t.textContent = 'Tersalin'; setTimeout(function () { t.textContent = 'Salin'; }, 1500); }
  });
  // buka/tutup baris produk: render detail saat dibuka
  document.addEventListener('toggle', function (e) {
    var d = e.target;
    if (!d.matches || !d.matches('details.baris-produk')) return;
    var nama = d.dataset.produk;
    if (d.open) {
      $$('details.baris-produk[open]').forEach(function (o) { if (o !== d) { o.open = false; } });
      S.buka = nama; S.band = null;
      var a = agregat(baris()).filter(function (x) { return x.nama === nama; })[0];
      if (a) $('[data-detail]', d).innerHTML = detail(a, S.jenis === 'Alat Kesehatan' && PRODUK.length > 0);
      simpanHash();
    } else if (S.buka === nama) { S.buka = null; simpanHash(); }
  }, true);
}
function salinPeta() {
  var linhas = ['Produk Baku\tProduk Sendiri'];
  Object.keys(S.peta).forEach(function (k) { S.peta[k].forEach(function (n) { linhas.push(k + '\t' + n); }); });
  var t = linhas.join('\n');
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { banner('Pemetaan disalin. Tempel di sheet Peta_Banding (mulai sel A2), lalu terbitkan ulang.'); }).catch(function () { window.prompt('Salin teks ini:', t); });
}

/* ---------------- mulai ---------------- */
function mulai() {
  bacaHash();
  document.body.classList.toggle('lihat', S.lihat);
  Promise.all([
    muat(CFG.dataUrl, CFG.contoh.data, 'Data_Bersih'),
    muat(CFG.produkUrl, CFG.contoh.produk, 'produk sendiri'),
    (CFG.petaUrl ? muat(CFG.petaUrl, CFG.contoh.peta, 'Peta_Banding') : ambilCsv(CFG.contoh.peta).then(function (d) { return { rows: d, contoh: true }; }).catch(function () { return { rows: [], contoh: true }; }))
  ]).then(function (r) {
    DATA = normData(r[0].rows); PRODUK = normProduk(r[1].rows); SAMPLE = r[0].contoh;
    r[2].rows.forEach(function (x) { var a = (x['Produk Baku'] || '').trim(), b = (x['Produk Sendiri'] || '').trim(); if (a && b) (PETA_SHEET[a] || (PETA_SHEET[a] = [])).push(b); });
    $('#sumber').textContent = (SAMPLE ? 'Data contoh. Isi js/config.js untuk memakai Google Sheet. ' : 'Dari Google Sheet. ') + ni.format(DATA.length) + ' usulan, ' + ni.format(PRODUK.length) + ' produk sendiri.';
    if (SAMPLE) banner('Sedang menampilkan data contoh, bukan data terbaru.');
    if (!DATA.some(function (x) { return x.jenis === S.jenis; })) S.jenis = DATA.length ? DATA[0].jenis : S.jenis;
    pasangEvent();
    render();
  }).catch(function (e) {
    banner('Data tidak bisa dimuat: ' + e.message + '. Periksa js/config.js atau buka lewat server (bukan file://).');
  });
}
mulai();
})();
