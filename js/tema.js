/* Mengikuti tema (gelap/terang) dari portal yang membungkus halaman ini dalam iframe.
   Halaman ini memakai @media (prefers-color-scheme: dark). Fungsi di bawah menyalakan atau mematikan aturan itu
   dari luar, tanpa menggandakan CSS. Tanpa portal, tema tetap mengikuti pengaturan sistem. */
(function () {
  function aturanGelap() {
    var out = [];
    [].forEach.call(document.styleSheets, function (ss) {
      var rs; try { rs = ss.cssRules; } catch (e) { return; }          // stylesheet lintas domain (Google Fonts) tidak bisa dibaca
      [].forEach.call(rs, function (r) {
        // r.__asli menyimpan teks media aslinya, karena mediaText sudah berubah setelah dipanggil pertama kali
        if (r.type === 4 && /prefers-color-scheme:\s*dark/.test(r.__asli !== undefined ? r.__asli : r.media.mediaText)) out.push(r);
      });
    });
    return out;
  }
  window.__setTheme = function (t) {
    aturanGelap().forEach(function (r) {
      if (r.__asli === undefined) r.__asli = r.media.mediaText;
      r.media.mediaText = t === 'dark' ? 'all' : t === 'light' ? 'not all' : r.__asli;
    });
    document.documentElement.style.colorScheme = t === 'dark' || t === 'light' ? t : '';
  };
})();
