/* Lapisan online untuk Competitor Intelligence.
 *
 * app.js, api.js, charts.js dan styles.css adalah salinan PERSIS dari aplikasi lokal (tidak diedit), jadi tampilannya sama
 * dan pembaruan dari lokal tinggal ditimpa. File ini hanya:
 *   1. mengganti sumber data: /api/... diganti pembacaan bundel JSON dari Apps Script (dilindungi kode akses),
 *   2. menyembunyikan menu/tombol yang butuh backend lokal (scraping, pengaturan, edit),
 *   3. menampilkan pesan di halaman yang belum tersedia online.
 * Dimuat PALING AKHIR, sebelum DOMContentLoaded.
 */
(function () {
  "use strict";

  // Halaman yang sudah bisa dipakai online. Tambahkan nama halaman di sini saat datanya sudah dikirim.
  var ONLINE_PAGES = { dashboard: true };
  // Halaman yang memang hanya ada di aplikasi lokal (butuh scraping, pengaturan, atau menulis data).
  var LOCAL_ONLY = {
    categories: 1, mapping: 1, "search-history": 1, "spec-analysis": 1,
    "product-config": 1, "general-settings": 1, "advanced-settings": 1,
  };

  var CFG = window.ONLINE_CONFIG || {};
  var CACHE_MS = 5 * 60 * 1000;
  var cache = new Map();
  var kode = "";
  try { kode = sessionStorage.getItem("ci_kode") || ""; } catch (_) {}
  var pendingLogin = null;

  // ---------------------------------------------------------------- akses ke Apps Script
  function askCode(wrong) {
    if (pendingLogin) return pendingLogin;
    pendingLogin = new Promise(function (resolve) {
      var wrap = document.createElement("div");
      wrap.className = "modal-backdrop";
      wrap.id = "ciLogin";
      wrap.innerHTML =
        '<div class="modal-card" style="max-width:380px">' +
        '<div class="modal-header"><h3>Kode akses</h3></div>' +
        '<div class="modal-body">' +
        '<div class="form-group"><label for="ciKode">Masukkan kode akses dari admin</label>' +
        '<input type="password" id="ciKode" autocomplete="current-password"></div>' +
        '<div class="muted" id="ciKodeMsg" style="margin-bottom:12px">' + (wrong ? "Kode salah, coba lagi." : "&nbsp;") + "</div>" +
        '<button class="btn btn-primary" id="ciKodeOk" style="width:100%">Masuk</button>' +
        "</div></div>";
      document.body.appendChild(wrap);
      var inp = wrap.querySelector("#ciKode");
      var go = function () {
        kode = inp.value;
        try { sessionStorage.setItem("ci_kode", kode); } catch (_) {}
        wrap.remove();
        pendingLogin = null;
        resolve();
      };
      wrap.querySelector("#ciKodeOk").addEventListener("click", go);
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
      inp.focus();
    });
    return pendingLogin;
  }

  async function fetchBundle(key) {
    var hit = cache.get(key);
    if (hit && Date.now() - hit.t < CACHE_MS) return hit.v;
    var wrong = false;
    for (;;) {
      var u = new URL(CFG.webappUrl);
      u.searchParams.set("action", "bundle");
      u.searchParams.set("kunci", key);
      u.searchParams.set("kode", kode);
      var res;
      try {
        res = await fetch(u.toString());        // GET polos: tanpa header khusus, jadi tidak kena preflight CORS
      } catch (e) {
        throw new Error("Tidak bisa menghubungi server data. Cek URL web app di js/config.js dan koneksi internet.");
      }
      var data;
      try { data = await res.json(); } catch (_) {
        throw new Error("Respons server data tidak dikenali. Pastikan web app di-deploy dengan akses 'Anyone'.");
      }
      if (data.perluKode) {
        try { sessionStorage.removeItem("ci_kode"); } catch (_) {}
        await askCode(wrong || !!kode);
        wrong = true;
        continue;
      }
      if (!data.ok) throw new Error(data.error || "Data tidak tersedia.");
      cache.set(key, { t: Date.now(), v: data.data });
      return data.data;
    }
  }

  // ---------------------------------------------------------------- pengganti /api/...
  var NOT_LOCAL = "Fitur ini hanya tersedia di aplikasi lokal.";

  window.apiRequest = async function (url, options) {
    options = options || {};
    var method = (options.method || "GET").toUpperCase();
    var u = new URL(url, location.href);
    var path = u.pathname;
    var q = u.searchParams;
    if (method !== "GET") throw new Error(NOT_LOCAL);

    if (path === "/api/profiles") return fetchBundle("profiles");
    if (path === "/api/dashboard") {
      return fetchBundle("dashboard|" + (q.get("profile_name") || "") + "|" + (q.get("days") || "30"));
    }
    // dipanggil app.js saat start; jawabannya kosong supaya tidak ada yang tampil
    if (path === "/api/settings") return {};
    if (path === "/api/search-history") return { items: [] };
    if (path === "/api/spy/notifications") return { items: [], unread: 0 };
    throw new Error(NOT_LOCAL);
  };

  window.downloadExport = function () { showToast("Export hanya tersedia di aplikasi lokal.", "info"); };
  window.refreshSchedulerPill = function () {};
  window.checkActiveRunningSession = function () {};
  window.initSpyUI = function () {};      // dipasang kembali saat halaman Competitor Database sudah online

  // ---------------------------------------------------------------- halaman
  var originalRenderPage = window.renderPage;
  window.renderPage = async function (page) {
    if (ONLINE_PAGES[page]) return originalRenderPage(page);
    STATE.renderToken = (STATE.renderToken || 0) + 1;
    var msg = LOCAL_ONLY[page]
      ? "Halaman ini hanya tersedia di aplikasi lokal (butuh scraping, pengaturan, atau menyimpan data)."
      : "Halaman ini belum tersedia di versi online. Sementara, buka lewat aplikasi lokal.";
    document.getElementById("mainContent").innerHTML =
      '<div class="card"><div class="empty-state"><h4>' + esc((PAGE_META[page] || [page])[0]) + "</h4>" + esc(msg) + "</div></div>";
  };

  // ---------------------------------------------------------------- tampilan: sembunyikan yang tidak berlaku online
  document.addEventListener("DOMContentLoaded", function () {
    Object.keys(LOCAL_ONLY).forEach(function (p) {
      document.querySelectorAll('.nav-item[data-page="' + p + '"]').forEach(function (el) { el.remove(); });
    });
    document.querySelectorAll(".nav-group").forEach(function (g) {
      if (g.textContent.trim() === "SETTINGS") g.remove();
    });
    var tb = document.querySelector(".topbar-right");
    if (tb) tb.classList.add("hidden");           // Sync Harian & Search Competitors (butuh backend)
    var foot = document.getElementById("sidebarSchedStatus");
    if (foot) {
      foot.classList.remove("on");
      foot.querySelector("span:last-child").textContent = "Memuat tanggal data...";
      fetchBundle("meta").then(function (m) {
        foot.querySelector("span:last-child").textContent = "Data per " + String(m.generated_at || "-").replace("T", " ").slice(0, 16);
      }).catch(function () { foot.querySelector("span:last-child").textContent = "Mode online (baca saja)"; });
    }
    // tombol Export di halaman mana pun tidak berlaku online
    var main = document.getElementById("mainContent");
    if (main) {
      new MutationObserver(function () {
        main.querySelectorAll('[onclick^="downloadExport"]').forEach(function (b) { b.remove(); });
      }).observe(main, { childList: true, subtree: true });
    }
  });
})();
