/* Competitor Intelligence — Main SPA Controller & Page Renderers */

const STATE = {
  page: "dashboard",
  profiles: [],
  activeSessionId: null,
  eventSource: null,
  searchState: {
    mode: "category",
    page: 1,
    page_size: 25,
    sort_by: "last_updated_at",
    sort_dir: "desc",
    session_id: "",
  },
};

const PAGE_META = {
  dashboard: ["Dashboard", "Ringkasan pasar kompetitor INAPROC secara real-time"],
  search: ["Product Search", "Temukan dan bandingkan produk kompetitor dari katalog INAPROC"],
  categories: ["Product Categories", "Daftar profil kategori alat kesehatan yang dipantau"],
  competitors: ["Competitor Database", "Penyedia kompetitor + spy: pantau penyedia ber-NIE/AKD dan bermerek lewat log manuver dan catatan manual"],
  mapping: ["Product Mapping", "Petakan produk internal perusahaan ke profil pencarian kompetitor"],
  "price-analysis": ["Price Analysis", "Analisis posisi harga produk internal dibanding median pasar"],
  "spec-analysis": ["Specification Analysis", "Matriks perbandingan spesifikasi teknis dan verifikasi manual"],
  "market-overview": ["Market Overview", "Intelijen pasar berdasarkan kategori, wilayah, dan merek"],
  "search-history": ["Search History", "Riwayat sesi pencarian dan pengambilan data"],
  snapshots: ["Data Snapshots", "Pelacakan perubahan harga dan produk baru antar snapshot harian"],
  "product-config": ["Product Configuration", "Kelola profil pencarian, kata kunci, dan aturan spesifikasi tanpa edit JSON"],
  "general-settings": ["General Settings", "Pengaturan aplikasi, jadwal otomatis harian, backup, dan Google Sheets"],
  "advanced-settings": ["Advanced Settings", "Konfigurasi teknis Playwright, timeout, retry, dan log sistem"],
};

// ------------------------------------------------------------------ Init & Navigation
document.addEventListener("DOMContentLoaded", async () => {
  // Menu "Product Categories" tidak dipakai: sembunyikan dari sidebar.
  document.querySelectorAll('.nav-item[data-page="categories"]').forEach((el) => el.remove());
  document.getElementById("toggleSidebar").addEventListener("click", () => {
    const sb = document.getElementById("sidebar");
    const mw = document.querySelector(".main-wrap");
    if (window.innerWidth <= 900) sb.classList.toggle("open");
    else {
      sb.classList.toggle("collapsed");
      mw.classList.toggle("expanded");
    }
  });

  document.querySelectorAll(".nav-item").forEach((el) => {
    el.addEventListener("click", () => navigateTo(el.dataset.page));
  });

  document.getElementById("btnRunAutoNow").addEventListener("click", async () => {
    try {
      const task = await apiPost("/api/scheduler/run-now");
      showToast("Sync harian dimulai di background", "success");
      attachLiveSession(task.id);
    } catch (e) {
      showToast(e.message, "error");
    }
  });

  document.getElementById("btnCancelLiveSearch").addEventListener("click", async () => {
    if (!STATE.activeSessionId) return;
    try {
      await apiPost(`/api/search/${STATE.activeSessionId}/cancel`);
      showToast("Permintaan pembatalan dikirim", "info");
    } catch (e) {
      showToast(e.message, "error");
    }
  });

  await refreshProfiles();
  await refreshSchedulerPill();
  await checkActiveRunningSession();
  initSpyUI();
  navigateTo("dashboard");
});

async function checkActiveRunningSession() {
  try {
    const res = await apiGet("/api/search-history?limit=5");
    const active = (res.items || []).find((s) => s.status === "running" || s.status === "queued");
    if (active) {
      attachLiveSession(active.id);
    }
  } catch (_) {}
}

async function refreshProfiles() {
  try {
    const res = await apiGet("/api/profiles");
    STATE.profiles = res.items || [];
  } catch (e) {
    STATE.profiles = [];
  }
}

async function refreshSchedulerPill() {
  try {
    const s = await apiGet("/api/settings");
    const pill = document.getElementById("sidebarSchedStatus");
    if (s.scheduler_enabled) {
      pill.classList.add("on");
      const n = Number(s.scheduler_interval_days) || 1;
      pill.querySelector("span:last-child").textContent = `Auto-Scrape: ${s.scheduler_time || "07:00"}${n > 1 ? ` / ${n} hari` : ""}`;
    } else {
      pill.classList.remove("on");
      pill.querySelector("span:last-child").textContent = "Auto-Scrape: Off";
    }
  } catch (_) {}
}

function navigateTo(page) {
  STATE.page = page;
  document.querySelectorAll(".nav-item").forEach((el) => {
    el.classList.toggle("active", el.dataset.page === page);
  });
  const meta = PAGE_META[page] || [page, ""];
  document.getElementById("pageTitle").textContent = meta[0];
  document.getElementById("pageSubtitle").textContent = meta[1];
  if (window.innerWidth <= 900) document.getElementById("sidebar").classList.remove("open");
  renderPage(page);
}

async function renderPage(page) {
  const token = (STATE.renderToken = (STATE.renderToken || 0) + 1);
  const main = document.getElementById("mainContent");
  main.innerHTML = `<div class="card"><div class="muted">Memuat data...</div></div>`;
  try {
    if (page === "dashboard") await renderDashboard();
    else if (page === "search") await renderSearchPage();
    else if (page === "categories") await renderCategoriesPage();
    else if (page === "competitors") await renderCompetitorsPage();
    else if (page === "mapping") await renderMappingPage();
    else if (page === "price-analysis") await renderPriceAnalysisPage();
    else if (page === "spec-analysis") await renderSpecAnalysisPage();
    else if (page === "market-overview") await renderMarketOverviewPage();
    else if (page === "search-history") await renderSearchHistoryPage();
    else if (page === "snapshots") await renderSnapshotsPage();
    else if (page === "product-config") await renderProductConfigPage();
    else if (page === "general-settings") await renderGeneralSettingsPage();
    else if (page === "advanced-settings") await renderAdvancedSettingsPage();
  } catch (e) {
    // Pengguna sudah pindah halaman saat halaman ini masih memuat (umum di jaringan LAN yang lebih lambat):
    // abaikan error dari render lama supaya tidak menimpa halaman yang sedang dibuka.
    if (token !== STATE.renderToken) return;
    main.innerHTML = `<div class="card"><div class="badge badge-red">Error</div> <span style="margin-left:8px">${esc(e.message)}</span></div>`;
  }
}

function profileOptionsHtml(selectedName = "", includeAll = true) {
  let html = includeAll ? `<option value="">Semua Kategori / Profil</option>` : "";
  for (const p of STATE.profiles) {
    const sel = p.name === selectedName ? "selected" : "";
    html += `<option value="${esc(p.name)}" data-id="${p.id}" ${sel}>${esc(p.name)}</option>`;
  }
  return html;
}

// ------------------------------------------------------------------ Live Search SSE
function attachLiveSession(sessionId) {
  STATE.activeSessionId = sessionId;
  const banner = document.getElementById("liveSearchBanner");
  banner.classList.remove("hidden");
  if (STATE.eventSource) STATE.eventSource.close();

  const es = new EventSource(`/api/search/${sessionId}/stream`);
  STATE.eventSource = es;

  es.addEventListener("progress", (ev) => {
    const d = JSON.parse(ev.data);
    document.getElementById("liveStage").textContent = d.stage || d.status;
    document.getElementById("liveStats").textContent =
      `${d.pages_processed || 0} halaman diproses | ${d.products_collected || 0} produk terkumpul`;

    if (["completed", "failed", "cancelled"].includes(d.status)) {
      es.close();
      STATE.eventSource = null;
      setTimeout(() => banner.classList.add("hidden"), 2500);
      if (d.status === "completed") {
        showToast(`Pencarian selesai: ${d.products_collected} produk dikumpulkan`, "success");
        STATE.searchState.session_id = sessionId;
        if (STATE.page === "search") loadSearchResults();
        else if (STATE.page === "dashboard") renderDashboard();
      } else if (d.status === "failed") {
        showToast(d.error_message || "Pencarian gagal", "error");
      } else {
        showToast("Pencarian dibatalkan", "info");
      }
    }
  });

  es.onerror = () => {
    es.close();
    STATE.eventSource = null;
  };
}

// ------------------------------------------------------------------ 1. Dashboard
async function renderDashboard() {
  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="card" style="background:#EFF6FF;border-color:#BFDBFE;padding:14px 20px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <div>
          <strong style="color:var(--primary);">Panduan Cepat Operator:</strong>
          <span class="muted" style="color:var(--text);margin-left:6px;">
            <b>1.</b> Cari / cocokkan barang di <a href="#" onclick="navigateTo('search');return false;"><b>Product Search</b></a>
            &nbsp;→&nbsp; <b>2.</b> Cek posisi SPH & Pagu di <a href="#" onclick="navigateTo('price-analysis');return false;"><b>Price Analysis</b></a>
            &nbsp;→&nbsp; <b>3.</b> Bagikan ke tim lewat <a href="#" onclick="navigateTo('general-settings');return false;"><b>Google Sheets</b></a>
          </span>
        </div>
      </div>
    </div>
    <div class="card" style="padding:14px 20px;">
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:space-between;">
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <select id="dashProfFilter" style="width:240px;">${profileOptionsHtml()}</select>
          <select id="dashDaysFilter" style="width:160px;">
            <option value="7">7 Hari Terakhir</option>
            <option value="30" selected>30 Hari Terakhir</option>
            <option value="90">90 Hari Terakhir</option>
          </select>
        </div>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-outline btn-sm" onclick="downloadExport('xlsx', document.getElementById('dashProfFilter').value)">Export Excel</button>
          <button class="btn btn-outline btn-sm" onclick="downloadExport('pdf', document.getElementById('dashProfFilter').value)">Export PDF</button>
        </div>
      </div>
    </div>
    <div class="kpi-grid" id="dashKpis"></div>
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div class="card-title">Distribusi Harga Kompetitor</div>
          <div class="muted" id="dashPriceMeta"></div>
        </div>
        <div class="chart-box"><canvas id="chartDashPrice"></canvas></div>
      </div>
      <div class="card">
        <div class="card-header">
          <div class="card-title">Top Kompetitor (Jumlah Produk)</div>
        </div>
        <div class="chart-box"><canvas id="chartDashTopComp"></canvas></div>
      </div>
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><div class="card-title">Perubahan Harga Terbaru</div></div>
        <div id="dashPriceChanges"></div>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Produk Kompetitor Baru Terdeteksi</div></div>
        <div id="dashNewProducts"></div>
      </div>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">Aktivitas & Log Terakhir</div></div>
      <div id="dashActivities"></div>
    </div>
  `;

  const loadDash = async () => {
    const prof = document.getElementById("dashProfFilter").value;
    const days = document.getElementById("dashDaysFilter").value;
    const d = await apiGet(`/api/dashboard?profile_name=${encodeURIComponent(prof)}&days=${days}`);
    const k = d.kpis;
    document.getElementById("dashKpis").innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Total Products Monitored</div><div class="kpi-value">${k.total_products_monitored}</div><div class="kpi-sub">Produk kompetitor aktif</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Competitors</div><div class="kpi-value">${k.total_competitors}</div><div class="kpi-sub">Penyedia unik</div></div>
      <div class="kpi-card"><div class="kpi-label">Matching Products</div><div class="kpi-value" style="color:var(--success)">${k.matching_products}</div><div class="kpi-sub">Sesuai spesifikasi</div></div>
      <div class="kpi-card"><div class="kpi-label">Needs Verification</div><div class="kpi-value" style="color:var(--warning)">${k.products_requiring_verification}</div><div class="kpi-sub">Perlu tinjauan manual</div></div>
      <div class="kpi-card"><div class="kpi-label">New Competitors (7d)</div><div class="kpi-value" style="color:var(--primary)">${k.newly_discovered_competitors}</div><div class="kpi-sub">Penyedia baru ditemukan</div></div>
    `;

    const pd = d.price_distribution;
    document.getElementById("dashPriceMeta").textContent =
      `Median: ${fmtIDR(pd.median_price)} | Avg: ${fmtIDR(pd.avg_price)} | Internal: ${fmtIDR(pd.internal_price)}`;
    renderBarChart(
      "chartDashPrice",
      (pd.bins || []).map((b) => b.label),
      [{ label: "Jumlah Produk", data: (pd.bins || []).map((b) => b.count), backgroundColor: "#2563EB", borderRadius: 6 }]
    );

    const tc = d.top_competitors || [];
    renderBarChart(
      "chartDashTopComp",
      tc.map((c) => (c.seller_name || c.seller_username || "").slice(0, 24)),
      [{ label: "Produk", data: tc.map((c) => c.product_count), backgroundColor: "#16A34A", borderRadius: 6 }],
      true
    );

    const pc = d.price_changes || [];
    document.getElementById("dashPriceChanges").innerHTML = pc.length
      ? `<div class="table-wrap"><table><thead><tr><th>Produk</th><th>Lama</th><th>Baru</th><th>Selisih</th></tr></thead><tbody>
          ${pc.map((x) => `<tr><td>${esc(x.product_name.slice(0, 40))}</td><td>${fmtIDR(x.price_old)}</td><td>${fmtIDR(x.price_new)}</td>
          <td><span class="badge ${x.diff > 0 ? "badge-red" : "badge-green"}">${x.pct_change > 0 ? "+" : ""}${x.pct_change}%</span></td></tr>`).join("")}
        </tbody></table></div>`
      : `<div class="empty-state">Belum ada perbandingan snapshot (>= 2 tanggal snapshot diperlukan).</div>`;

    const np = d.newly_discovered_products || [];
    document.getElementById("dashNewProducts").innerHTML = np.length
      ? `<div class="table-wrap"><table><thead><tr><th>Produk</th><th>Penyedia</th><th>Harga</th><th>Status</th></tr></thead><tbody>
          ${np.map((x) => `<tr><td><a href="#" onclick="openProductModal('${esc(x.product_id)}');return false;">${esc(x.name.slice(0, 40))}</a></td>
          <td>${esc(x.seller_name)}</td><td>${fmtIDR(x.price)}</td><td>${specBadge(x)}</td></tr>`).join("")}
        </tbody></table></div>`
      : `<div class="empty-state">Belum ada produk baru pada rentang waktu ini.</div>`;

    const sess = d.recent_activities?.sessions || [];
    document.getElementById("dashActivities").innerHTML = sess.length
      ? `<div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Mode</th><th>Profil</th><th>Status</th><th>Produk</th><th>Durasi</th></tr></thead><tbody>
          ${sess.map((s) => `<tr><td>${fmtDate(s.started_at)}</td><td>${esc(s.mode)}</td><td>${esc(s.profile_name)}</td>
          <td><span class="badge ${s.status === "completed" ? "badge-green" : s.status === "failed" ? "badge-red" : "badge-blue"}">${esc(s.status)}</span></td>
          <td>${s.products_collected || 0}</td><td>${s.duration_seconds || 0}s</td></tr>`).join("")}
        </tbody></table></div>`
      : `<div class="empty-state">Belum ada aktivitas pencarian.</div>`;
  };

  document.getElementById("dashProfFilter").addEventListener("change", loadDash);
  document.getElementById("dashDaysFilter").addEventListener("change", loadDash);
  await loadDash();
}

// ------------------------------------------------------------------ 2. Product Search
async function renderSearchPage() {
  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title" style="font-size:17px;">Find Competitors</div>
          <div class="muted">Pilih kategori produk atau masukkan kata kunci bebas, lalu klik Search Competitors</div>
        </div>
        <div class="tabs" style="margin-bottom:0;border:none;">
          <button class="tab-btn active" id="tabModeCat" onclick="switchSearchMode('category')" title="Cari berdasarkan profil kategori & aturan spesifikasi yang sudah dikonfigurasi">Category Search</button>
          <button class="tab-btn" id="tabModeFree" onclick="switchSearchMode('free')" title="Cari kata kunci bebas apa saja di katalog INAPROC">Free Search</button>
          <button class="tab-btn" id="tabModeTender" onclick="switchSearchMode('tender')" title="Tempel spesifikasi kunci tender untuk mencari kompetitor yang paling mendekati secara instan">Tender Spec Matcher</button>
        </div>
      </div>

      <div id="globalExcludeBox" style="margin:0 0 12px;padding:10px 12px;border:1px dashed var(--border, #CBD5E1);border-radius:8px;">
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
          <div class="form-group" style="flex:1;min-width:260px;margin-bottom:0;">
            <label title="Berlaku global: Category Search, Free Search, Tender Spec Matcher, dan export. Dicocokkan ke merek, nama produk, dan nama penyedia (huruf besar/kecil tidak berpengaruh).">Pengecualian Global (kata kunci)</label>
            <input type="text" id="globalExclude" placeholder="Contoh: Kalmed, Endo, Abbott (pisahkan dengan koma)" />
          </div>
          <button type="button" class="btn btn-outline" id="btnSaveExclude">Simpan Pengecualian</button>
        </div>
        <div class="muted" style="margin-top:4px;">Produk yang merek, nama, atau penyedianya memuat kata ini tidak ditampilkan di semua pencarian. Produk Elitech tidak terpengaruh. Kosongkan lalu simpan untuk mematikan.</div>
      </div>

      <div id="searchCatBox" class="form-grid">
        <div class="form-group">
          <label>Pilih Profil / Kategori Produk</label>
          <select id="srchProfileId">
            ${STATE.profiles.map((p) => `<option value="${p.id}" data-name="${esc(p.name)}">${esc(p.name)} (${(p.keywords || []).length} kata kunci)</option>`).join("")}
          </select>
        </div>
      </div>

      <div id="searchFreeBox" class="form-grid hidden">
        <div class="form-group">
          <label>Kata Kunci Pencarian</label>
          <input type="text" id="srchKeyword" placeholder="Nama, merek, NIE / AKL / AKD, SKP-IP, atau kata di spesifikasi..." />
          <div class="muted" style="margin-top:4px;">Bisa berupa nama, merek, penyedia, nomor izin edar (NIE/AKL/AKD), SKP-IP, atau kata apa pun di spesifikasi dan deskripsi produk. Hasilnya dicari di data tersimpan dulu; kalau belum ada, baru di INAPROC.</div>
          <div style="margin-top:6px;"><button type="button" class="btn btn-outline btn-sm" id="btnLocalAll" title="Cari hanya di data yang sudah tersimpan (nama, merek, penyedia, NIE, SKP-IP, spesifikasi, deskripsi), tanpa mengakses INAPROC">Cari di Semua Data Tersimpan</button></div>
        </div>
        <div class="form-group">
          <label>Metode Pencocokan</label>
          <select id="srchMatchMode">
            <option value="name_and_spec">Name and Specification Matching</option>
            <option value="name_only">Name Matching Only</option>
          </select>
        </div>
      </div>

      <div id="searchTenderBox" class="hidden">
        <div class="form-grid">
          <div class="form-group">
            <label title="Pilih kategori produk yang ingin dicocokkan">Kategori / Profil</label>
            <select id="tmProfile">${profileOptionsHtml()}</select>
          </div>
          <div class="form-group">
            <label title="Opsional: masukkan harga estimasi / SPH Anda untuk mengurutkan berdasarkan kedekatan harga">Target Harga / SPH (Rp, Opsional)</label>
            <input type="text" inputmode="numeric" class="idr-input" id="tmTargetPrice" placeholder="Contoh: 1.443.000 atau 20.000.000" />
          </div>
          <div class="form-group">
            <label title="Opsional: harga yang akan kita tawarkan (exc PPN). Jika diisi, harga kompetitor diberi warna: hijau = kita lebih murah (menang), merah = kompetitor lebih murah (kalah), lengkap dengan selisihnya">Penawaran Internal (Rp, Opsional)</label>
            <input type="text" inputmode="numeric" class="idr-input" id="tmInternalOffer" placeholder="Contoh: 8.000.000" />
          </div>
        </div>
        <div class="form-group">
          <label title="Pisahkan beberapa spesifikasi kunci dengan koma atau baris baru">Catatan / Spesifikasi Kunci Tender</label>
          <textarea id="tmSpecNotes" rows="2" placeholder="Contoh Nebulizer: air jet, 6 ml, 65 dB, adult, pediatric &#10;Contoh Oximeter: neonate, SpO2, PI, RS-232, battery"></textarea>
        </div>
        <div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center;margin:2px 0 12px;">
          <span style="font-size:12.5px;font-weight:600;">Filter:</span>
          <label style="display:inline-flex;gap:6px;align-items:center;font-weight:500;cursor:pointer;" title="Produk Dalam Negeri. Jika PDN dan Import sama-sama dicentang, keduanya ditampilkan."><input type="checkbox" id="tmPdn" style="width:auto;" /> PDN</label>
          <label style="display:inline-flex;gap:6px;align-items:center;font-weight:500;cursor:pointer;" title="Produk impor. Jika PDN dan Import sama-sama dicentang, keduanya ditampilkan."><input type="checkbox" id="tmImport" style="width:auto;" /> Import</label>
          <label style="display:inline-flex;gap:6px;align-items:center;font-weight:500;cursor:pointer;" title="Hanya produk yang berlabel Verified di INAPROC"><input type="checkbox" id="tmVerified" style="width:auto;" /> Verified</label>
          <label style="display:inline-flex;gap:6px;align-items:center;font-weight:500;cursor:pointer;" title="Hanya produk layak tender: merek terisi (bukan '-') dan punya NIE atau SKP-IP."><input type="checkbox" id="tmBranded" style="width:auto;" /> Hanya Bermerek (Brand)</label>
          <label style="display:inline-flex;gap:6px;align-items:center;font-weight:500;" title="Hanya produk dengan nilai TKDN minimal sekian persen">Minimum TKDN (%) <input type="number" id="tmMinTkdn" min="0" max="100" step="any" placeholder="mis. 25" style="width:90px;" /></label>
        </div>
        <div style="display:flex;gap:10px;align-items:center;">
          <button class="btn btn-primary" id="btnTenderMatch">Cari yang Paling Mendekati</button>
          <span class="muted">Mencari langsung ke Spesifikasi Produk, Deskripsi, & NIE yang tersimpan (dengan highlight).</span>
        </div>
      </div>

      <div id="searchScrapeFilters">
      <div class="form-grid" style="margin-top:8px;">
        <div class="form-group"><label>Harga Minimum (Rp)</label><input type="text" inputmode="numeric" class="idr-input" id="fltMinPrice" placeholder="Contoh: 15.000.000" /></div>
        <div class="form-group"><label>Harga Maksimum (Rp)</label><input type="text" inputmode="numeric" class="idr-input" id="fltMaxPrice" placeholder="Opsional" /></div>
        <div class="form-group"><label>Merek (Brand)</label><input type="text" id="fltBrand" placeholder="Filter merek..." /></div>
        <div class="form-group"><label>Penyedia (Provider)</label><input type="text" id="fltProvider" placeholder="Filter nama toko..." /></div>
      </div>
      <div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center;margin:2px 0 10px;">
        <span style="font-size:12.5px;font-weight:600;">Label Produk:</span>
        <label style="display:inline-flex;gap:6px;align-items:center;font-weight:500;cursor:pointer;" title="Produk Dalam Negeri. Jika PDN dan Import sama-sama dicentang, keduanya ditampilkan."><input type="checkbox" id="fltPdn" style="width:auto;" /> PDN</label>
        <label style="display:inline-flex;gap:6px;align-items:center;font-weight:500;cursor:pointer;" title="Produk impor. Jika PDN dan Import sama-sama dicentang, keduanya ditampilkan."><input type="checkbox" id="fltImport" style="width:auto;" /> Import</label>
        <label style="display:inline-flex;gap:6px;align-items:center;font-weight:500;cursor:pointer;" title="Hanya produk yang berlabel Verified di INAPROC"><input type="checkbox" id="fltVerified" style="width:auto;" /> Verified</label>
        <label style="display:inline-flex;gap:6px;align-items:center;font-weight:500;cursor:pointer;" title="Hanya produk yang punya merek (brand). Penyedia tanpa merek umumnya distributor. Saat Search Competitors dijalankan, produk tanpa merek juga dilewati sehingga scraping lebih cepat."><input type="checkbox" id="fltBranded" style="width:auto;" /> Hanya Bermerek (Brand)</label>
        <span class="muted">Label PDN/Import/Verified menyaring tampilan. "Hanya Bermerek" juga membatasi data yang diambil saat scraping.</span>
      </div>

      <details class="advanced-box">
        <summary title="Klik untuk membuka filter tambahan seperti provinsi, TKDN, dan jumlah halaman">Advanced Filters</summary>
        <div class="form-grid" style="margin-top:12px;">
          <div class="form-group"><label title="Saring penyedia berdasarkan nama provinsi">Provinsi</label><input type="text" id="fltProvince" placeholder="Contoh: Jawa Timur" /></div>
          <div class="form-group"><label title="Hanya tampilkan produk dengan nilai TKDN minimal sekian persen">Minimum TKDN (%)</label><input type="number" id="fltTkdn" placeholder="Contoh: 25" /></div>
          <div class="form-group"><label title="Batas maksimal halaman hasil pencarian INAPROC yang diambil per kata kunci">Number of Search Pages</label><input type="number" id="fltMaxPages" value="6" min="1" max="30" /></div>
          <div class="form-group"><label title="Filter hasil tabel berdasarkan kecocokan spesifikasi">Filter Status Spesifikasi (Tabel)</label>
            <select id="fltSpecStatus">
              <option value="">Semua Status</option>
              <option value="SESUAI">Matching (Green)</option>
              <option value="PERLU_CEK">Needs Verification (Yellow)</option>
              <option value="TIDAK_SESUAI">Not Matching (Red)</option>
            </select>
          </div>
        </div>
      </details>

      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
        <div style="display:flex;gap:10px;">
          <button class="btn btn-primary" id="btnStartScrape" title="Pakai data tersimpan bila lebih baru dari batas hari di Pengaturan; kalau tidak ada atau sudah lama, ambil dari INAPROC">SEARCH COMPETITORS</button>
          <button class="btn btn-outline" id="btnFilterExisting" title="Saring data produk yang sudah tersimpan di database lokal tanpa scraping ulang">Filter Data Tersimpan</button>
          <button class="btn btn-outline" id="btnResetSearch" title="Kosongkan semua filter pencarian">RESET FILTERS</button>
        </div>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-outline btn-sm" onclick="downloadExport('csv', getSelectedSearchProfileName(), STATE.searchState.session_id)">CSV</button>
          <button class="btn btn-outline btn-sm" onclick="downloadExport('xlsx', getSelectedSearchProfileName(), STATE.searchState.session_id)">Excel</button>
          <button class="btn btn-outline btn-sm" onclick="downloadExport('pdf', getSelectedSearchProfileName(), STATE.searchState.session_id)">PDF</button>
        </div>
      </div>
      </div>
    </div>

    <div id="cacheNotice"></div>
    <div class="card">
      <div class="card-header">
        <div class="card-title" id="resultsTitle">Hasil Produk Kompetitor</div>
        <div style="display:flex;gap:10px;align-items:center;" id="resultsToolbar">
          <input type="text" id="tblQuickSearch" placeholder="Cari di dalam tabel..." style="width:220px;" />
          <select id="tblSortBy" style="width:170px;">
            <option value="last_updated_at">Urutkan: Terbaru</option>
            <option value="price">Urutkan: Harga</option>
            <option value="name">Urutkan: Nama Produk</option>
            <option value="tkdn">Urutkan: TKDN</option>
          </select>
        </div>
      </div>
      <div id="searchResultsWrap"></div>
    </div>
  `;

  document.getElementById("btnStartScrape").addEventListener("click", async () => {
    const mode = STATE.searchState.mode;
    const filters = {
      min_price: parseDots(document.getElementById("fltMinPrice").value),
      max_price: parseDots(document.getElementById("fltMaxPrice").value),
      brand: document.getElementById("fltBrand").value.trim(),
      provider: document.getElementById("fltProvider").value.trim(),
      province: document.getElementById("fltProvince").value.trim(),
      min_tkdn: document.getElementById("fltTkdn").value ? Number(document.getElementById("fltTkdn").value) : null,
      max_pages: Number(document.getElementById("fltMaxPages").value || 6),
      match_mode: document.getElementById("srchMatchMode").value,
      only_branded: document.getElementById("fltBranded").checked,
    };
    const body = { mode, filters };
    if (mode === "category") {
      body.profile_id = Number(document.getElementById("srchProfileId").value);
    } else {
      body.keyword = document.getElementById("srchKeyword").value.trim();
      if (!body.keyword) return showToast("Masukkan kata kunci pencarian terlebih dahulu", "error");
    }
    STATE.searchState.lastBody = body;
    STATE.searchState.qAll = "";
    await startCompetitorSearch(body);
  });

  document.getElementById("btnLocalAll").addEventListener("click", () => {
    const kw = document.getElementById("srchKeyword").value.trim();
    if (!kw) return showToast("Masukkan kata kunci, NIE, atau kata di spesifikasi terlebih dahulu", "error");
    clearCacheNotice();
    STATE.searchState.qAll = kw;
    STATE.searchState.session_id = "";
    STATE.searchState.page = 1;
    loadSearchResults();
  });
  document.getElementById("srchProfileId").addEventListener("change", clearCacheNotice);
  document.getElementById("srchKeyword").addEventListener("input", clearCacheNotice);

  document.getElementById("btnFilterExisting").addEventListener("click", () => {
    STATE.searchState.page = 1;
    STATE.searchState.session_id = "";
    loadSearchResults();
  });

  apiGet("/api/settings").then((st) => {
    const cb = document.getElementById("fltBranded");
    if (cb && st.scrape_only_branded) {
      cb.checked = true;
      loadSearchResults();
    }
  }).catch(() => {});
  ["fltPdn", "fltImport", "fltVerified", "fltBranded"].forEach((id) => {
    document.getElementById(id).addEventListener("change", () => {
      STATE.searchState.page = 1;
      loadSearchResults();
    });
  });

  document.getElementById("btnResetSearch").addEventListener("click", () => {
    ["fltPdn", "fltImport", "fltVerified", "fltBranded"].forEach((id) => (document.getElementById(id).checked = false));
    STATE.searchState.qAll = "";
    ["srchKeyword", "fltMinPrice", "fltMaxPrice", "fltBrand", "fltProvider", "fltProvince", "fltTkdn", "tblQuickSearch"]
      .forEach((id) => (document.getElementById(id).value = ""));
    document.getElementById("fltSpecStatus").value = "";
    STATE.searchState.session_id = "";
    STATE.searchState.page = 1;
    loadSearchResults();
  });

  document.getElementById("tblQuickSearch").addEventListener("input", () => {
    STATE.searchState.page = 1;
    loadSearchResults();
  });
  document.getElementById("tblSortBy").addEventListener("change", () => {
    STATE.searchState.sort_by = document.getElementById("tblSortBy").value;
    STATE.searchState.sort_dir = STATE.searchState.sort_by === "price" ? "asc" : "desc";
    loadSearchResults();
  });

  document.getElementById("btnTenderMatch").addEventListener("click", runTenderMatch);

  // pengecualian global (disimpan di pengaturan aplikasi)
  apiGet("/api/settings").then((st) => {
    const el = document.getElementById("globalExclude");
    if (el) el.value = st.exclude_keywords || "";
  }).catch(() => {});
  document.getElementById("btnSaveExclude").addEventListener("click", async () => {
    const val = document.getElementById("globalExclude").value.trim();
    try {
      await apiPut("/api/settings", { exclude_keywords: val });
      showToast(val ? "Pengecualian global disimpan" : "Pengecualian global dimatikan", "success");
      STATE.searchState.page = 1;
      if (STATE.searchState.mode !== "tender") loadSearchResults();
      else showToast("Jalankan ulang Tender Spec Matcher untuk memakai pengecualian ini", "success");
    } catch (e) {
      showToast(e.message, "error");
    }
  });

  // kategori Tender Spec Matcher <-> Category Search saling mengikuti
  const tmSel = document.getElementById("tmProfile");
  const csSel = document.getElementById("srchProfileId");
  const setCsByName = (name) => {
    const opt = [...csSel.options].find((o) => o.dataset.name === name);
    if (opt) csSel.value = opt.value;
  };
  tmSel.addEventListener("change", () => {
    if (!tmSel.value) return;                       // "Semua Kategori" tidak punya padanan di Category Search
    setCsByName(tmSel.value);
    STATE.searchState.profileName = tmSel.value;
    STATE.searchState.profileDirty = true;
    clearCacheNotice();
  });
  csSel.addEventListener("change", () => {
    const name = csSel.selectedOptions[0]?.dataset.name || "";
    if (!name) return;
    tmSel.value = name;
    STATE.searchState.profileName = name;
  });
  if (STATE.searchState.profileName) {              // pertahankan pilihan terakhir saat pindah halaman
    tmSel.value = STATE.searchState.profileName;
    setCsByName(STATE.searchState.profileName);
  }
  const pc = STATE.searchState.pendingCache;
  if (pc) {
    STATE.searchState.pendingCache = null;
    switchSearchMode("category");
    document.getElementById("srchProfileId").value = String(pc.profileId);
    STATE.searchState.session_id = "";
    STATE.searchState.page = 1;
    STATE.searchState.lastBody = pc.body;
    showCacheNotice(pc.task);
  }
  await loadSearchResults();
}

function highlightTerms(text, terms) {
  let out = esc(text || "");
  for (const t of terms || []) {
    if (!t) continue;
    const safe = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(${safe})`, "gi"), '<mark style="background:#FEF08A;padding:0 2px;border-radius:3px;">$1</mark>');
  }
  return out;
}

async function runTenderMatch() {
  const wrap = document.getElementById("searchResultsWrap");
  const prof = document.getElementById("tmProfile").value;
  const notes = document.getElementById("tmSpecNotes").value.trim();
  const targetPrice = parseDots(document.getElementById("tmTargetPrice").value);
  if (!notes && targetPrice === null) {
    return showToast("Isi Catatan Spesifikasi Kunci atau Target Harga terlebih dahulu", "error");
  }
  const internalOffer = parseDots(document.getElementById("tmInternalOffer").value);
  const tmTkdnRaw = document.getElementById("tmMinTkdn").value.trim();
  const tmMinTkdn = tmTkdnRaw !== "" && !isNaN(Number(tmTkdnRaw)) ? Number(tmTkdnRaw) : null;
  document.getElementById("resultsTitle").textContent = "Hasil Pencocokan Spesifikasi Tender";
  wrap.innerHTML = `<div class="muted">Mencocokkan produk...</div>`;
  try {
    const tmPayload = {
      profile_name: prof,
      spec_notes: notes,
      target_price: targetPrice,
      internal_offer: internalOffer,
      label_pdn: document.getElementById("tmPdn").checked,
      label_import: document.getElementById("tmImport").checked,
      label_verified: document.getElementById("tmVerified").checked,
      only_brand: document.getElementById("tmBranded").checked,
      min_tkdn: tmMinTkdn,
    };
    STATE.lastTenderPayload = tmPayload;
    const res = await apiPost("/api/products/match-tender", tmPayload);
    const items = res.items || [];
    if (!items.length) {
      wrap.innerHTML = `<div class="empty-state">Tidak ada produk yang cocok dengan kategori dan filter ini.</div>`;
      return;
    }
    const fl = res.filters || {};
    const flAktif = [fl.pdn && "PDN", fl.import && "Import", fl.verified && "Verified", fl.only_brand && "Bermerek + NIE/SKP-IP", fl.min_tkdn != null && `TKDN ≥ ${fl.min_tkdn}%`].filter(Boolean);
    const os_ = res.offer_summary || {};
    const infoOffer = res.internal_offer
      ? `<div style="margin:0 0 8px;">Penawaran internal <b>${fmtIDR(res.internal_offer)}</b>: <span class="badge badge-green">Menang ${os_.menang || 0}</span> <span class="badge badge-red">Kalah ${os_.kalah || 0}</span>${os_.seri ? ` <span class="badge badge-gray">Seri ${os_.seri}</span>` : ""} <span class="muted">(dari semua produk yang lolos filter)</span></div>`
      : "";
    const infoFilter = infoOffer + `<div class="muted" style="margin:0 0 8px;">Filter aktif: <b>${flAktif.length ? esc(flAktif.join(", ")) : "tidak ada"}</b>${(res.exclude_terms || []).length ? ` · Dikecualikan: <b>${esc(res.exclude_terms.join(", "))}</b>` : ""} · ${res.total_after_filter ?? items.length} produk lolos filter, lalu diurutkan berdasarkan kecocokan spesifikasi.
      <span style="margin-left:10px;display:inline-flex;gap:6px;vertical-align:middle;">
        <button type="button" class="btn btn-outline btn-sm" onclick="downloadTenderExport('xlsx')">Export Excel (Rincian)</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="downloadTenderExport('xlsx_matriks')" title="Format Matriks Kajian E-Purchasing: satu kolom per produk (penyedia, merk, stok, deskripsi, AKD, harga inc PPN)">Export Excel (Matriks Kajian)</button>
        <span class="muted" title="Jumlah produk teratas (kolom) pada Matriks Kajian">Top <input type="number" id="tmMatrixTop" value="10" min="1" max="30" style="width:56px;" /></span>
        <button type="button" class="btn btn-outline btn-sm" onclick="downloadTenderExport('pdf')">Export PDF</button>
      </span></div>`;
    wrap.innerHTML = infoFilter + `<div class="table-wrap"><table>
      <thead><tr><th>Skor Cocok</th><th>Produk & Rincian Spesifikasi</th><th>Penyedia</th><th>Harga</th><th>Kata Kunci Cocok</th><th>Aksi</th></tr></thead>
      <tbody>
        ${items.slice(0, 50).map((r) => `<tr>
          <td><span class="badge ${r.match_pct >= 70 ? "badge-green" : r.match_pct > 0 ? "badge-yellow" : "badge-gray"}">${r.match_count}/${r.total_terms} (${r.match_pct}%)</span></td>
          <td><b>${highlightTerms(r.name, r.matched_terms)}</b><div class="muted" style="margin-top:4px;max-width:440px;">${highlightTerms((r.spec_preview || "-").slice(0, 220), r.matched_terms)}</div></td>
          <td>${esc(r.seller_name)}<div class="muted">${esc(r.brand || "-")}${r.tkdn != null ? ` · TKDN ${esc(r.tkdn)}%` : ""}<br>NIE/SKP-IP: ${esc(r.nie || "-")} / ${esc(r.skp_ip || "-")}</div></td>
          <td style="white-space:nowrap;"><b>${fmtIDR(r.price)}</b>${r.price_diff_abs != null ? `<div class="muted">Selisih ke SPH: ${fmtIDR(r.price_diff_abs)}</div>` : ""}${
            r.offer_status === "MENANG" ? `<div style="margin-top:4px;padding:3px 6px;border-radius:6px;background:#DCFCE7;color:#166534;font-weight:600;font-size:12px;">Menang · lebih murah ${fmtIDR(Math.abs(r.offer_diff))}</div>`
            : r.offer_status === "KALAH" ? `<div style="margin-top:4px;padding:3px 6px;border-radius:6px;background:#FEE2E2;color:#991B1B;font-weight:600;font-size:12px;">Kalah · kompetitor lebih murah ${fmtIDR(Math.abs(r.offer_diff))}</div>`
            : r.offer_status === "SERI" ? `<div style="margin-top:4px;padding:3px 6px;border-radius:6px;background:#F1F5F9;color:#334155;font-weight:600;font-size:12px;">Seri · harga sama</div>` : ""}</td>
          <td>${(r.matched_terms || []).map((t) => `<span class="badge badge-green" style="margin:2px;">${esc(t)}</span>`).join("") || `<span class="muted">-</span>`}</td>
          <td style="white-space:nowrap;"><button class="btn btn-outline btn-sm" onclick='openProductModal("${esc(r.product_id)}", ${JSON.stringify(r.matched_terms || [])})'>Details</button></td>
        </tr>`).join("")}
      </tbody>
    </table></div>`;
  } catch (e) {
    wrap.innerHTML = `<div class="badge badge-red">${esc(e.message)}</div>`;
  }
}

async function downloadTenderExport(fmt) {
  const payload = STATE.lastTenderPayload;
  if (!payload) return showToast("Jalankan pencarian Tender Spec Matcher dulu", "error");
  try {
    showToast(`Menyiapkan ${fmt.toUpperCase()}...`, "success");
    const resp = await fetch("/api/products/match-tender/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload, format: fmt,
        top: fmt === "xlsx_matriks" ? Math.max(1, Math.min(30, parseInt(document.getElementById("tmMatrixTop")?.value) || 10)) : 100,
      }),
    });
    if (!resp.ok) {
      let msg = `Export gagal (${resp.status})`;
      try { msg = (await resp.json()).detail || msg; } catch (_) {}
      throw new Error(msg);
    }
    const blob = await resp.blob();
    const cd = resp.headers.get("Content-Disposition") || "";
    const m = cd.match(/filename="?([^";]+)"?/);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = m ? m[1] : `tender_spec_matcher.${fmt === "pdf" ? "pdf" : "xlsx"}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) {
    showToast(e.message, "error");
  }
}

function getSelectedSearchProfileName() {
  if (STATE.searchState.mode !== "category") return "";
  const sel = document.getElementById("srchProfileId");
  if (!sel || !sel.selectedOptions.length) return "";
  return sel.selectedOptions[0].dataset.name || "";
}

function switchSearchMode(mode) {
  STATE.searchState.mode = mode;
  document.getElementById("tabModeCat").classList.toggle("active", mode === "category");
  document.getElementById("tabModeFree").classList.toggle("active", mode === "free");
  document.getElementById("tabModeTender").classList.toggle("active", mode === "tender");
  document.getElementById("searchCatBox").classList.toggle("hidden", mode !== "category");
  document.getElementById("searchFreeBox").classList.toggle("hidden", mode !== "free");
  document.getElementById("searchTenderBox").classList.toggle("hidden", mode !== "tender");
  document.getElementById("searchScrapeFilters").classList.toggle("hidden", mode === "tender");
  document.getElementById("resultsToolbar").classList.toggle("hidden", mode === "tender");
  if (mode === "category" && STATE.searchState.profileDirty) {
    // kategori diganti di Tender Spec Matcher: tampilkan produk kategori yang sama
    STATE.searchState.profileDirty = false;
    if (!STATE.searchState.session_id) {
      STATE.searchState.page = 1;
      loadSearchResults().catch(() => {});
    }
  }
}

async function loadSearchResults() {
  const qs = new URLSearchParams({
    page: STATE.searchState.page,
    page_size: STATE.searchState.page_size,
    sort_by: STATE.searchState.sort_by,
    sort_dir: STATE.searchState.sort_dir,
  });
  const q = document.getElementById("tblQuickSearch")?.value.trim() || "";
  if (q) qs.set("q", q);
  if (STATE.searchState.session_id) qs.set("session_id", STATE.searchState.session_id);
  const profName = getSelectedSearchProfileName();
  if (profName && !STATE.searchState.session_id && STATE.searchState.mode === "category") {
    qs.set("profile_name", profName);
  }
  const specSt = document.getElementById("fltSpecStatus")?.value || "";
  if (specSt) qs.set("spec_status", specSt);
  const minP = parseDots(document.getElementById("fltMinPrice")?.value);
  if (minP !== null) qs.set("min_price", minP);
  const maxP = parseDots(document.getElementById("fltMaxPrice")?.value);
  if (maxP !== null) qs.set("max_price", maxP);
  const br = document.getElementById("fltBrand")?.value.trim();
  if (br) qs.set("brand", br);
  const prv = document.getElementById("fltProvider")?.value.trim();
  if (prv) qs.set("provider", prv);
  if (document.getElementById("fltBranded")?.checked) qs.set("only_brand", "true");
  if (STATE.searchState.qAll && STATE.searchState.mode === "free") qs.set("q_all", STATE.searchState.qAll);
  if (document.getElementById("fltPdn")?.checked) qs.set("label_pdn", "true");
  if (document.getElementById("fltImport")?.checked) qs.set("label_import", "true");
  if (document.getElementById("fltVerified")?.checked) qs.set("label_verified", "true");
  const prov = document.getElementById("fltProvince")?.value.trim();
  if (prov) qs.set("province", prov);
  const minT = document.getElementById("fltTkdn")?.value;
  if (minT) qs.set("min_tkdn", minT);

  const data = await apiGet(`/api/products?${qs.toString()}`);
  const wrap = document.getElementById("searchResultsWrap");
  document.getElementById("resultsTitle").textContent = `Hasil Produk Kompetitor (${data.total})`;

  if (!data.items.length) {
    wrap.innerHTML = `<div class="empty-state"><h4>Belum ada produk ditemukan</h4><p>Klik <b>SEARCH COMPETITORS</b> untuk mengambil data terbaru dari INAPROC atau ubah filter.</p></div>`;
    return;
  }

  const totalPages = Math.max(1, Math.ceil(data.total / data.page_size));
  wrap.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Product Name</th>
            <th>Brand</th>
            <th>Provider</th>
            <th>Location</th>
            <th>Price</th>
            <th>TKDN</th>
            <th>Status</th>
            <th>Spec Match</th>
            <th>Updated</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          ${data.items.map((r) => `
            <tr>
              <td><strong>${esc(r.name)}</strong><div class="muted">${esc(r.profile_name)}</div></td>
              <td>${esc(r.brand || "-")}</td>
              <td>${esc(r.seller_name || "-")} ${r.is_elitech ? '<span class="badge badge-blue">Internal</span>' : ""}</td>
              <td>${esc([r.city, r.province].filter(Boolean).join(", ") || "-")}</td>
              <td style="white-space:nowrap;font-weight:600;">${fmtIDR(r.price)}</td>
              <td>${r.tkdn != null ? r.tkdn + "%" : "-"}</td>
              <td><span class="badge ${r.status === "ACTIVE" ? "badge-green" : "badge-gray"}">${esc(r.status || "-")}</span></td>
              <td>${specBadge(r)}</td>
              <td style="white-space:nowrap;">${fmtDate(r.last_updated_at)}</td>
              <td style="white-space:nowrap;">
                <button class="btn btn-outline btn-sm" onclick="openProductModal('${esc(r.product_id)}')">Details</button>
                ${r.product_url ? `<a class="btn btn-outline btn-sm" href="${esc(r.product_url)}" target="_blank">INAPROC</a>` : ""}
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;">
      <span class="muted">Halaman ${data.page} dari ${totalPages} (Total ${data.total} produk)</span>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-outline btn-sm" ${data.page <= 1 ? "disabled" : ""} onclick="changeSearchPage(${data.page - 1})">Prev</button>
        <button class="btn btn-outline btn-sm" ${data.page >= totalPages ? "disabled" : ""} onclick="changeSearchPage(${data.page + 1})">Next</button>
      </div>
    </div>
  `;
}

function changeSearchPage(p) {
  STATE.searchState.page = p;
  loadSearchResults();
}

// ------------------------------------------------------------------ Product Detail Modal
// Ringkasan riwayat harga: satu baris saat harga tetap, tanda naik/turun, dan "Lihat riwayat" untuk perubahan.
function priceHistoryHtml(h, snaps) {
  if (!h || (!h.current_price && !(snaps || []).length)) return `<div class="muted">Belum ada riwayat harga.</div>`;
  const cur = h.current_price != null ? h.current_price : (snaps[0] && snaps[0].price);
  const ch = h.changes || [];
  const arrow = (a, b) => {
    const diff = b - a, pct = a ? (diff / a) * 100 : 0;
    const up = diff > 0;
    return `<span style="color:${up ? "#DC2626" : "#16A34A"};font-weight:600;">${up ? "▲" : "▼"} ${up ? "+" : "-"}${fmtIDR(Math.abs(diff))} (${up ? "+" : "-"}${Math.abs(pct).toFixed(1).replace(".", ",")}%)</span>`;
  };
  const last = ch[0];
  const status = h.status ? ` <span class="muted">· ${esc(h.status)}</span>` : "";
  let line;
  if (last) {
    line = `<b>${fmtIDR(cur)}</b> ${arrow(last.old_price, last.new_price)} <span class="muted">sejak ${esc(last.change_date)} (sebelumnya ${fmtIDR(last.old_price)})</span>${status}`;
  } else {
    line = `<b>${fmtIDR(cur)}</b> <span style="color:#64748B;font-weight:600;">＝ Harga tetap</span> <span class="muted">sejak ${esc(h.first_date || "-")}${h.last_date && h.last_date !== h.first_date ? ` · terakhir dicek ${esc(h.last_date)}` : ""}</span>${status}`;
  }
  const rows = ch.map((x) => `<tr><td>${esc(x.change_date)}</td><td>${fmtIDR(x.old_price)} → ${fmtIDR(x.new_price)}</td><td>${arrow(x.old_price, x.new_price)}</td></tr>`).join("");
  const more = ch.length
    ? `<details style="margin-top:6px;"><summary style="cursor:pointer;color:var(--primary,#2563EB);">Lihat riwayat perubahan (${ch.length})</summary>
        <table style="margin-top:6px;"><thead><tr><th>Tanggal berubah</th><th>Harga</th><th>Selisih</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="muted" style="margin-top:4px;">Pertama tercatat: ${esc(h.first_date || "-")} (${fmtIDR(h.first_price)}). Hanya perubahan harga yang dicatat.</div>
      </details>`
    : `<div class="muted" style="margin-top:4px;">Belum pernah berubah sejak pertama tercatat.</div>`;
  return `<div class="card" style="padding:10px;background:#F8FAFC;">${line}${more}</div>`;
}

async function openProductModal(productId, highlightList = []) {
  try {
    const res = await apiGet(`/api/products/${encodeURIComponent(productId)}`);
    const p = res.product;
    const ip = res.internal_product;
    const snaps = res.snapshots || [];

    const html = `
      <div class="grid-2" style="margin-bottom:14px;">
        <div>
          <h4 style="margin-bottom:8px;">${esc(p.name)}</h4>
          <p class="muted">ID: ${esc(p.product_id)} | Profil: ${esc(p.profile_name)}</p>
          <table style="margin-top:10px;">
            <tr><td class="muted">Brand</td><td><b>${esc(p.brand || "-")}</b></td></tr>
            <tr><td class="muted">Provider</td><td>${esc(p.seller_name || "-")}</td></tr>
            <tr><td class="muted">Location</td><td>${esc([p.city, p.province].filter(Boolean).join(", ") || "-")}</td></tr>
            <tr><td class="muted">Price (Excl. Tax)</td><td><b>${fmtIDR(p.price)}</b></td></tr>
            <tr><td class="muted">Price (Incl. Tax)</td><td>${fmtIDR(p.price_with_tax)}</td></tr>
            <tr><td class="muted">TKDN / BMP</td><td>${p.tkdn != null ? p.tkdn + "%" : "-"} / ${p.bmp != null ? p.bmp + "%" : "-"}</td></tr>
            <tr><td class="muted">NIE / SKP-IP</td><td>${esc(p.nie || "-")} / ${esc(p.skp_ip || "-")}</td></tr>
            <tr><td class="muted">Stock / Sold</td><td>${esc(p.stock_available || "-")} / ${p.unit_sold || 0}</td></tr>
            <tr><td class="muted">Rating</td><td>${p.rating_avg != null ? p.rating_avg + " (" + p.rating_count + ")" : "-"}</td></tr>
          </table>
          ${p.product_url ? `<div style="margin-top:12px;"><a class="btn btn-primary btn-sm" href="${esc(p.product_url)}" target="_blank">Open INAPROC Page</a></div>` : ""}
        </div>
        <div>
          <h4 style="margin-bottom:8px;">Specification Analysis</h4>
          <p class="muted" style="margin-bottom:8px;">Status otomatis bukan verifikasi teknis final. Anda dapat memverifikasi manual:</p>
          <div style="display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap;">
            <button class="btn btn-success btn-sm" onclick="verifyProductSpec('${esc(p.product_id)}', 'MATCH')">Set MATCH</button>
            <button class="btn btn-outline btn-sm" onclick="verifyProductSpec('${esc(p.product_id)}', 'NEEDS_VERIFICATION')">Needs Verification</button>
            <button class="btn btn-danger btn-sm" onclick="verifyProductSpec('${esc(p.product_id)}', 'NOT_MATCH')">Set NOT MATCH</button>
          </div>
          <div class="card" style="padding:12px;background:#F8FAFC;">
            <div><b>Status:</b> ${specBadge(p)}</div>
            <div style="margin-top:6px;"><b>Rincian:</b> ${esc(p.spec_details || "Tidak ada aturan spesifikasi")}</div>
            <div style="margin-top:6px;"><b>Bukti Teks:</b> <span class="muted">${esc(p.spec_evidence || "-")}</span></div>
            ${ip ? `<div style="margin-top:8px;border-top:1px solid var(--border);padding-top:8px;"><b>Internal Baseline:</b> ${esc(ip.name)} (${fmtIDR(ip.price)})</div>` : ""}
          </div>
          <h4 style="margin:12px 0 6px;">Riwayat Harga</h4>
          ${priceHistoryHtml(res.price_history, snaps)}
        </div>
      </div>
      ${(p.clean_detail_text || p.detail_text) ? `<details class="advanced-box" open><summary>Spesifikasi & Deskripsi Produk INAPROC</summary><div style="white-space:pre-wrap;font-family:inherit;font-size:12.5px;margin-top:8px;max-height:420px;overflow:auto;">${highlightTerms((p.clean_detail_text || p.detail_text).slice(0, 12000), highlightList)}</div></details>` : ""}
    `;
    openModal("Product Detail", html);
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function verifyProductSpec(productId, status) {
  try {
    await apiPut(`/api/products/${encodeURIComponent(productId)}/verify`, { manual_spec_status: status });
    showToast(`Status verifikasi diperbarui menjadi ${status}`, "success");
    closeModal();
    if (STATE.page === "search") loadSearchResults();
    else if (STATE.page === "spec-analysis") renderSpecAnalysisPage();
  } catch (e) {
    showToast(e.message, "error");
  }
}

// ------------------------------------------------------------------ 3. Product Categories
async function renderCategoriesPage() {
  await refreshProfiles();
  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="grid-3">
      ${STATE.profiles.map((p) => `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:start;">
            <div>
              <div class="card-title">${esc(p.name)}</div>
              <div class="muted">${esc(p.category || "Medical Equipment")}</div>
            </div>
            <span class="badge ${p.enabled ? "badge-green" : "badge-gray"}">${p.enabled ? "Aktif" : "Nonaktif"}</span>
          </div>
          <div style="margin:12px 0;font-size:12.5px;">
            <div><b>Produk Terpantau:</b> ${p.product_count || 0}</div>
            <div><b>Kata Kunci:</b> ${(p.keywords || []).slice(0, 3).map(esc).join(", ") || "-"}</div>
            <div><b>Harga Min:</b> ${fmtIDR(p.min_price)}</div>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-primary btn-sm" onclick="quickSearchProfile(${p.id})">Search Competitors</button>
            <button class="btn btn-outline btn-sm" onclick="navigateTo('product-config')">Configure</button>
          </div>
        </div>
      `).join("")}
    </div>
  `;
}

async function quickSearchProfile(profileId) {
  const body = { mode: "category", profile_id: profileId, filters: {} };
  try {
    const task = await apiPost("/api/search", body);
    if (task.cached) {
      STATE.searchState.pendingCache = { task, body, profileId };
      showToast("Memakai data tersimpan (" + describeAge(task) + ")", "success");
      navigateTo("search");
      return;
    }
    showToast("Pencarian kategori dimulai...", "success");
    attachLiveSession(task.id);
    navigateTo("search");
  } catch (e) {
    showToast(e.message, "error");
  }
}

// Cari kompetitor: pakai data tersimpan kalau masih baru, selain itu ambil dari INAPROC.
function describeAge(task) {
  return task.age_days < 1 ? "diperbarui hari ini" : `diperbarui ${Math.floor(task.age_days)} hari lalu`;
}

function clearCacheNotice() {
  const el = document.getElementById("cacheNotice");
  if (el) el.innerHTML = "";
}

function showCacheNotice(task) {
  const el = document.getElementById("cacheNotice");
  if (!el) return;
  const what = task.profile_name ? `profil <b>${esc(task.profile_name)}</b>`
    : task.q_all ? `<b>${esc(task.q_all)}</b> (dicari di nama, merek, NIE, dan spesifikasi)` : "kata kunci ini";
  const when = String(task.last_updated || "").replace("T", " ").slice(0, 16);
  el.innerHTML = `<div class="card" style="padding:10px 14px;background:#EFF6FF;border-color:#BFDBFE;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;">
    <div>Menampilkan <b>data tersimpan</b> untuk ${what}: ${esc(when)} (${describeAge(task)}), ${task.total} produk.
      <span class="muted">Data yang lebih baru dari ${task.max_age_days} hari tidak diambil ulang dari INAPROC.</span></div>
    <button class="btn btn-primary btn-sm" id="btnForceSearch">Ambil terbaru dari INAPROC</button></div>`;
  document.getElementById("btnForceSearch").onclick = () => startCompetitorSearch(STATE.searchState.lastBody, { force: true });
}

async function startCompetitorSearch(body, opts = {}) {
  try {
    const task = await apiPost("/api/search", opts.force ? { ...body, force: true } : body);
    if (task.cached) {
      STATE.searchState.page = 1;
      STATE.searchState.session_id = task.session_id || "";
      STATE.searchState.qAll = task.q_all || "";
      STATE.searchState.lastBody = body;
      showCacheNotice(task);
      showToast("Memakai data tersimpan (" + describeAge(task) + ")", "success");
      await loadSearchResults();
      return;
    }
    clearCacheNotice();
    showToast("Pencarian INAPROC dimulai...", "success");
    attachLiveSession(task.id);
  } catch (e) {
    showToast(e.message, "error");
  }
}

// ------------------------------------------------------------------ 4. Competitor Database + Spy
// Target spy  = penyedia yang punya produk dengan NIE/AKD DAN merek terisi, serta bersaing dengan produk Elitech.
//               Target     : "NIE / SKP-IP: AKD10903420641 / -" + "Merek: ENDO"
//               Bukan target: "NIE / SKP-IP: - / -" dan "Merek: -" (atau hanya salah satu yang terisi)
// Log manuver = aktivitas yang tercatat otomatis (produk baru, harga, status).
// Catatan     = tulisan manual Anda: berdiri sendiri, atau ditempel ke satu entri log.
STATE.spy = { kelas: "all", flaggedOnly: false, onlyNew: false, sort: "default", openId: null, notif: null, notifFlagged: false, reload: null, dash: null, rab: null, rabBlind: false };

const SPY_IDR = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? "-" : fmtIDR(Number(v)));
const spyPct = (o, n) => { o = Number(o); n = Number(n); return o ? ((n - o) / o) * 100 : null; };
const spyToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const spyPill = (cls, text, title = "") => `<span class="spy-pill ${cls}"${title ? ` title="${esc(title)}"` : ""}>${esc(text)}</span>`;
const spyHue = (s) => [...String(s || "")].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
const spyAvatar = (name, extra = "") => {
  const ini = (String(name || "?").replace(/^(PT|CV|UD|TOKO)\.?\s+/i, "").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") || "?").toUpperCase();
  const h = spyHue(name);
  return `<span class="spy-avatar${extra}" style="background:hsl(${h} 60% 93%);color:hsl(${h} 45% 30%)">${esc(ini)}</span>`;
};
const spyDayLabel = (d) => {
  if (!d) return "Tanpa tanggal";
  const t = spyToday();
  if (d === t) return "Hari ini";
  const y = new Date(Date.now() - new Date().getTimezoneOffset() * 60000 - 864e5).toISOString().slice(0, 10);
  return d === y ? "Kemarin" : fmtDate(d);
};

const SPY_NIE_HINT = "NIE/AKD terisi pada produk yang bersaing dengan produk Elitech";
const SPY_MEREK_HINT = "Merek terisi pada produk yang sama";
function spyDasarPills(c) {
  if (c.kelas !== "SPY") return `<span class="muted">&mdash;</span>`;
  return spyPill("spy-p-nie", "NIE/AKD", SPY_NIE_HINT) + " " + spyPill("spy-p-brand", "Merek", SPY_MEREK_HINT);
}
const spyKelasPill = (c) =>
  c.kelas === "SPY" ? spyPill("spy-p-spy", "Target spy", "NIE/AKD dan merek terisi pada produk yang bersaing dengan produk Elitech") : spyPill("spy-p-biasa", "Biasa", "Tidak ada produk bersaing dengan NIE/AKD dan merek terisi");

function initSpyUI() {
  if (document.getElementById("spyBell")) return;
  const st = document.createElement("style");
  st.textContent = `
    :root{--sp-ink:var(--text,#111827);--sp-mute:#6B7280;--sp-line:#E5E7EB;--sp-soft:#F8FAFC;--sp-card:#fff;
      --sp-accent:var(--primary,#4F46E5);--sp-accent-soft:#EEF2FF;
      --sp-nie:#6D28D9;--sp-nie-bg:#EDE9FE;--sp-brand:#0F766E;--sp-brand-bg:#CCFBF1;
      --sp-new:#15803D;--sp-new-bg:#DCFCE7;--sp-down:#C2410C;--sp-down-bg:#FFEDD5;--sp-up:#0369A1;--sp-up-bg:#E0F2FE;
      --sp-warn:#B45309;--sp-warn-bg:#FEF3C7;--sp-note:#7C3AED;--sp-note-bg:#F5F3FF;--sp-alert:#EF4444}
    .spy-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--sp-alert);flex:none;margin-right:6px;vertical-align:middle}
    .spy-dot-off{background:#D1D5DB}
    .spy-nav-dot{margin-left:auto;margin-right:0}
    .spy-pill{display:inline-flex;align-items:center;gap:4px;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap;line-height:18px}
    .spy-p-spy{background:var(--sp-accent);color:#fff}
    .spy-p-nie{background:var(--sp-nie-bg);color:var(--sp-nie)}
    .spy-p-brand{background:var(--sp-brand-bg);color:var(--sp-brand)}
    .spy-p-off{background:#F3F4F6;color:#6B7280}
    .spy-p-biasa{background:#F3F4F6;color:#4B5563}
    .spy-p-new{background:var(--sp-new-bg);color:var(--sp-new)}
    .spy-p-down{background:var(--sp-down-bg);color:var(--sp-down)}
    .spy-p-up{background:var(--sp-up-bg);color:var(--sp-up)}
    .spy-p-warn{background:var(--sp-warn-bg);color:var(--sp-warn)}
    .spy-p-sim{background:#DBEAFE;color:#1D4ED8}
    .spy-p-note{background:var(--sp-note-bg);color:var(--sp-note)}
    .spy-p-alert{background:var(--sp-alert);color:#fff}
    .spy-avatar{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:10px;font-size:12px;font-weight:700;flex:none}
    .spy-avatar-lg{width:48px;height:48px;border-radius:14px;font-size:16px}
    .spy-new-row{background:#FFFBEB;box-shadow:inset 3px 0 0 #F59E0B}
    .spy-seg-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:0 0 14px}
    .spy-seg{border:1px solid var(--sp-line);background:var(--sp-card);border-radius:999px;padding:6px 14px;font-size:13px;cursor:pointer;color:var(--sp-ink);transition:background .12s,border-color .12s}
    .spy-seg:hover{border-color:#C7CBD3;background:var(--sp-soft)}
    .spy-seg.active{background:var(--sp-accent);border-color:var(--sp-accent);color:#fff}
    .spy-seg-n{opacity:.7;font-size:11px;margin-left:4px;font-variant-numeric:tabular-nums}
    .spy-sep{width:1px;height:20px;background:var(--sp-line);margin:0 6px}
    .spy-chk{display:inline-flex;gap:6px;align-items:center;font-size:13px;cursor:pointer;color:var(--sp-ink)}
    .spy-toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
    .spy-hero{display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:12px;background:var(--sp-accent-soft);color:var(--sp-ink);font-size:13px;margin:0 0 14px;line-height:1.5}
    .spy-hero b{font-weight:700}
    .spy-table td,.spy-table th{vertical-align:middle}
    .spy-co{display:flex;gap:10px;align-items:center;min-width:220px}
    .spy-co a{font-weight:600}
    .spy-num{font-variant-numeric:tabular-nums;white-space:nowrap}
    .spy-star{border:0;background:none;font-size:18px;cursor:pointer;color:#9CA3AF;line-height:1;padding:4px;border-radius:6px}
    .spy-star:hover{background:#FEF3C7;color:#F59E0B}
    .spy-star.on{color:#F59E0B}
    .spy-more:not(.spy-open) .spy-extra{display:none}
    .spy-more-btn{margin-top:8px}
    .spy-back{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--sp-mute);cursor:pointer;border:0;background:none;padding:0;margin-bottom:10px}
    .spy-back:hover{color:var(--sp-ink)}
    .spy-head{display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;align-items:flex-start}
    .spy-head-main{display:flex;gap:14px;align-items:center;min-width:0}
    .spy-head h3{margin:0 0 4px;font-size:20px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
    .spy-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:16px 0 0}
    .spy-kpi{border:1px solid var(--sp-line);border-radius:12px;padding:10px 14px;background:var(--sp-soft)}
    .spy-kpi span{font-size:12px;color:var(--sp-mute)}
    .spy-kpi b{display:block;font-size:20px;margin-top:2px;font-variant-numeric:tabular-nums}
    .spy-kpi small{display:block;font-size:11px;color:var(--sp-mute);margin-top:1px}
    .spy-grid{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:14px;align-items:start;margin-top:14px}
    .spy-col{display:flex;flex-direction:column;gap:14px;min-width:0}
    .spy-sec-head{display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:4px}
    .spy-sec-title{font-weight:700;font-size:15px;display:flex;gap:8px;align-items:center}
    .spy-sub{font-size:12px;color:var(--sp-mute);line-height:1.5;margin:2px 0 10px}
    .spy-compose{border:1px solid var(--sp-line);border-radius:12px;padding:10px;background:var(--sp-soft);margin:10px 0 12px}
    .spy-compose textarea,.spy-inline textarea{width:100%;box-sizing:border-box;resize:vertical}
    .spy-compose-row,.spy-inline-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:8px}
    .spy-grow{flex:1}
    .spy-filter{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}
    .spy-chip{border:1px solid var(--sp-line);background:var(--sp-card);border-radius:999px;padding:4px 12px;font-size:12px;cursor:pointer;color:var(--sp-ink)}
    .spy-chip:hover{background:var(--sp-soft)}
    .spy-chip.active{background:var(--sp-ink);border-color:var(--sp-ink);color:#fff}
    .spy-chip i{font-style:normal;opacity:.65;margin-left:4px;font-variant-numeric:tabular-nums}
    .spy-day{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--sp-mute);margin:14px 0 6px;display:flex;gap:10px;align-items:center}
    .spy-day:after{content:"";flex:1;height:1px;background:var(--sp-line)}
    .spy-day:first-child{margin-top:4px}
    .spy-log{position:relative}
    .spy-entry{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:10px;padding:8px 6px 8px 0;position:relative;border-radius:10px}
    .spy-entry:hover{background:var(--sp-soft)}
    .spy-entry.is-new{background:#FFFBEB}
    .spy-mark{width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;margin-left:1px;z-index:1}
    .spy-entry:not(:last-child):before{content:"";position:absolute;left:14px;top:36px;bottom:-8px;width:2px;background:var(--sp-line)}
    .spy-day + .spy-entry:last-child:before{display:none}
    .spy-mk-new{background:var(--sp-new-bg);color:var(--sp-new)}
    .spy-mk-down{background:var(--sp-down-bg);color:var(--sp-down)}
    .spy-mk-up{background:var(--sp-up-bg);color:var(--sp-up)}
    .spy-mk-status{background:var(--sp-warn-bg);color:var(--sp-warn)}
    .spy-mk-comp{background:#DBEAFE;color:#1D4ED8}
    .spy-mk-note{background:var(--sp-note-bg);color:var(--sp-note)}
    .spy-e-top{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--sp-mute)}
    .spy-e-title{font-size:14px;font-weight:600;line-height:1.35;margin-top:1px;word-break:break-word}
    .spy-e-detail{font-size:13px;color:var(--sp-ink);margin-top:2px;display:flex;gap:6px;align-items:center;flex-wrap:wrap}
    .spy-e-side{display:flex;gap:6px;align-items:flex-start}
    .spy-ghost{border:1px solid var(--sp-line);background:var(--sp-card);border-radius:8px;padding:3px 10px;font-size:12px;cursor:pointer;color:var(--sp-ink);white-space:nowrap}
    .spy-ghost:hover{background:var(--sp-note-bg);border-color:#DDD6FE;color:var(--sp-note)}
    .spy-ghost.danger:hover{background:#FEF2F2;border-color:#FECACA;color:#B91C1C}
    .spy-note{border-left:3px solid var(--sp-note);background:var(--sp-note-bg);border-radius:0 10px 10px 0;padding:8px 10px;margin-top:8px;font-size:13px;max-width:640px}
    .spy-note.imp{border-left-color:#F59E0B;background:#FFFBEB}
    .spy-note-meta{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--sp-mute);margin-bottom:3px}
    .spy-note-text{white-space:pre-wrap;line-height:1.5;word-break:break-word}
    .spy-note-x{margin-left:auto;border:0;background:none;color:var(--sp-mute);cursor:pointer;font-size:12px;padding:0 2px}
    .spy-note-x:hover{color:#B91C1C}
    .spy-inline{margin-top:8px;border:1px dashed #C4B5FD;background:#fff;border-radius:10px;padding:8px;max-width:640px}
    .spy-empty{padding:18px 8px;text-align:center;color:var(--sp-mute);font-size:13px}
    .spy-tabs{display:flex;gap:2px;border-bottom:1px solid var(--sp-line);margin:8px 0 10px;overflow-x:auto}
    .spy-tab{border:0;background:none;padding:8px 12px;font-size:13px;cursor:pointer;color:var(--sp-mute);border-bottom:2px solid transparent;white-space:nowrap}
    .spy-tab:hover{color:var(--sp-ink)}
    .spy-tab.active{color:var(--sp-accent);border-bottom-color:var(--sp-accent);font-weight:600}
    .spy-tab i{font-style:normal;opacity:.7;margin-left:4px;font-size:11px}
    .spy-prod-sub{font-size:12px;color:var(--sp-mute);margin-top:2px;line-height:1.5}
    .spy-proof{border:1px solid var(--sp-line);border-radius:10px;padding:9px 10px;margin-top:8px;background:var(--sp-card)}
    .spy-proof.off{background:var(--sp-soft)}
    .spy-proof-name{font-size:13px;font-weight:600;line-height:1.35;display:flex;gap:6px;flex-wrap:wrap;align-items:center}
    .spy-kv{display:grid;grid-template-columns:92px minmax(0,1fr);gap:3px 8px;margin:6px 0 0;font-size:12px}
    .spy-kv dt{color:var(--sp-mute)}
    .spy-kv dd{margin:0;word-break:break-all;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px}
    .spy-kv dd.sans{font-family:inherit;word-break:normal}
    .spy-bell-wrap{display:inline-block;position:relative;margin-right:10px;vertical-align:middle}
    .spy-bell{position:relative;border:1px solid var(--sp-line);background:#fff;border-radius:10px;padding:6px 10px;cursor:pointer;font-size:16px;line-height:1}
    .spy-bell:hover{background:var(--sp-soft)}
    .spy-badge{position:absolute;top:-7px;right:-7px;background:var(--sp-alert);color:#fff;border-radius:999px;font-size:10px;font-weight:700;min-width:18px;height:18px;line-height:18px;text-align:center;padding:0 4px}
    .spy-panel{position:fixed;width:400px;max-width:calc(100vw - 16px);max-height:70vh;overflow:auto;background:#fff;border:1px solid var(--sp-line);border-radius:14px;box-shadow:0 12px 36px rgba(0,0,0,.16);z-index:3000}
    .spy-panel-head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--sp-line);position:sticky;top:0;background:#fff}
    .spy-notif-item{display:flex;gap:10px;align-items:flex-start;padding:10px 14px;border-bottom:1px solid #F3F4F6;cursor:pointer;font-size:13px}
    .spy-notif-item:hover{background:var(--sp-soft)}
    .spy-notif-main{flex:1;min-width:0}
    .spy-notif-date{white-space:nowrap;font-size:12px}
    .spy-ev{display:flex;gap:8px;align-items:center;padding:6px 0;font-size:13px;flex-wrap:wrap}
    .spy-grid.spy-noside{grid-template-columns:minmax(0,1fr)}
    .spy-mtabs{display:flex;gap:4px;border-bottom:1px solid var(--sp-line);margin:-4px -4px 14px;overflow-x:auto}
    .spy-mtab{border:0;background:none;padding:10px 14px;font-size:14px;cursor:pointer;color:var(--sp-mute);border-bottom:3px solid transparent;white-space:nowrap;display:inline-flex;align-items:center}
    .spy-mtab:hover{color:var(--sp-ink)}
    .spy-mtab.active{color:var(--sp-accent);border-bottom-color:var(--sp-accent);font-weight:600}
    .spy-mtab i{font-style:normal;font-size:11px;margin-left:6px;padding:0 7px;border-radius:999px;background:#F3F4F6;color:#4B5563;line-height:18px}
    .spy-mtab.active i{background:var(--sp-accent-soft);color:var(--sp-accent)}
    .spy-kpi-link{transition:border-color .12s,background .12s}
    .spy-kpi-link:hover{border-color:var(--sp-accent);background:var(--sp-accent-soft)}
    .spy-prodcard{border:1px solid var(--sp-line);border-radius:12px;margin-bottom:10px;background:var(--sp-card);overflow:hidden}
    .spy-prodcard.open{border-color:#C7D2FE;box-shadow:0 2px 10px rgba(79,70,229,.08)}
    .spy-prodcard-head{display:flex;gap:10px;align-items:center;padding:10px 12px;cursor:pointer}
    .spy-prodcard-head:hover{background:var(--sp-soft)}
    .spy-caret{color:var(--sp-mute);width:14px;flex:none}
    .spy-cmp{padding:4px 12px 12px;border-top:1px solid var(--sp-line);background:var(--sp-soft)}
    .spy-cmp-pick{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0}
    .spy-cmp-pick select{max-width:100%}
    .spy-cmp-table{background:#fff}
    .spy-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;word-break:break-all}
    .spy-verdict{display:inline-flex;gap:5px;align-items:center;font-size:12px;font-weight:600;white-space:nowrap}
    .spy-verdict b{display:inline-flex;width:16px;height:16px;border-radius:50%;align-items:center;justify-content:center;font-size:10px}
    .spy-v-win{color:#15803D}.spy-v-win b{background:#DCFCE7}
    .spy-v-lose{color:#C2410C}.spy-v-lose b{background:#FFEDD5}
    .spy-v-same{color:#4B5563}.spy-v-same b{background:#F3F4F6}
    .spy-v-info{color:#6B7280;font-weight:500}.spy-v-info b{background:#F3F4F6}
    @media (max-width:1000px){.spy-grid{grid-template-columns:minmax(0,1fr)}}
    @media (max-width:600px){.spy-entry{grid-template-columns:28px minmax(0,1fr)}.spy-e-side{grid-column:2;opacity:1}.spy-head-main{flex-wrap:wrap}}
  `;
  document.head.appendChild(st);

  const anchor = document.getElementById("btnRunAutoNow");
  if (anchor && anchor.parentElement) {
    const wrap = document.createElement("div");
    wrap.className = "spy-bell-wrap";
    wrap.innerHTML = `<button id="spyBell" class="spy-bell" title="Aktivitas target spy (NIE/AKD dan merek)" onclick="spyToggleNotif(event)">&#128276;<span id="spyBellCount" class="spy-badge" style="display:none">0</span></button><div id="spyNotifPanel" class="spy-panel" style="display:none"></div>`;
    anchor.parentElement.insertBefore(wrap, anchor);
    document.addEventListener("click", (ev) => {
      const p = document.getElementById("spyNotifPanel");
      if (p && p.style.display === "block" && !wrap.contains(ev.target)) p.style.display = "none";
    });
  }
  spyRefreshBell();
  setInterval(spyRefreshBell, 60000);
}

// ---- Notifikasi (lonceng)
async function spyRefreshBell() {
  try {
    const n = await apiGet(`/api/spy/notifications?limit=30&flagged_only=${STATE.spy.notifFlagged}`);
    STATE.spy.notif = n;
    const b = document.getElementById("spyBellCount");
    if (b) {
      b.textContent = n.unread > 99 ? "99+" : String(n.unread);
      b.style.display = n.unread ? "inline-block" : "none";
    }
    const nav = document.querySelector('.nav-item[data-page="competitors"]');
    if (nav) {
      const dot = nav.querySelector(".spy-nav-dot");
      if (n.unread && !dot) {
        const d = document.createElement("span");
        d.className = "spy-dot spy-nav-dot";
        d.title = "Ada aktivitas baru dari target spy";
        nav.appendChild(d);
      } else if (!n.unread && dot) dot.remove();
    }
    const p = document.getElementById("spyNotifPanel");
    if (p && p.style.display === "block") spyRenderNotifPanel();
  } catch (_) {}
}

function spyToggleNotif(ev) {
  ev.stopPropagation();
  const p = document.getElementById("spyNotifPanel");
  if (!p) return;
  if (p.style.display === "block") { p.style.display = "none"; return; }
  spyRenderNotifPanel();
  const r = document.getElementById("spyBell").getBoundingClientRect();
  p.style.top = `${r.bottom + 8}px`;
  p.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
  p.style.display = "block";
  spyRefreshBell();
}

function spyRenderNotifPanel() {
  const p = document.getElementById("spyNotifPanel");
  if (!p) return;
  const n = STATE.spy.notif || { groups: [], items: [], unread: 0 };
  const groups = (n.groups || []).map((g) => {
    const parts = [];
    if (g.new_products) parts.push(`${g.new_products} produk baru`);
    if (g.price_changes) parts.push(`${g.price_changes} harga berubah`);
    if (g.status_changes) parts.push(`${g.status_changes} status berubah`);
    if (g.new_competitor) parts.push("kompetitor baru");
    return `<div class="spy-notif-item" onclick="spyOpenCompetitor(${g.competitor_id})">
      <span class="spy-dot" style="margin-top:5px"></span>
      <div class="spy-notif-main"><div><b>${g.flagged ? "&#9733; " : ""}${esc(g.name)}</b></div><div class="muted">${esc(parts.join(" · "))}</div></div>
      <div class="muted spy-notif-date">${fmtDate(g.last_date)}</div></div>`;
  }).join("");
  let body = groups;
  if (!groups) {
    const recent = (n.items || []).filter((i) => !i.is_new).slice(0, 5).map((i) => `<div class="spy-notif-item" onclick="spyOpenCompetitor(${i.competitor_id})">
      <span class="spy-dot spy-dot-off" style="margin-top:5px"></span><div class="spy-notif-main"><b>${esc(i.competitor_name)}</b><div>${spyEventLine(i)}</div></div></div>`).join("");
    body = `<div class="spy-empty">Tidak ada aktivitas baru.</div>` + (recent ? `<div class="muted" style="padding:0 14px 6px;font-size:12px">Aktivitas terakhir</div>${recent}` : "");
  }
  p.innerHTML = `<div class="spy-panel-head">
      <b>Aktivitas target spy</b>
      <button class="btn btn-outline btn-sm" onclick="spyMarkAllSeen()"${n.unread ? "" : " disabled"}>Tandai dibaca</button>
    </div>
    <label class="spy-chk" style="padding:8px 14px;border-bottom:1px solid #F3F4F6;width:100%;box-sizing:border-box"><input type="checkbox" ${STATE.spy.notifFlagged ? "checked" : ""} onchange="spySetNotifFlagged(this.checked)" /> Hanya yang saya tandai (&#9733;)</label>
    ${body}`;
}

async function spySetNotifFlagged(v) { STATE.spy.notifFlagged = !!v; await spyRefreshBell(); }
async function spyMarkAllSeen() {
  try { await apiPost("/api/spy/notifications/seen", {}); } catch (e) { showToast(e.message, "error"); }
  await spyRefreshBell();
  if (STATE.spy.reload && STATE.page === "competitors") STATE.spy.reload();
}

function spyOpenCompetitor(id) {
  const p = document.getElementById("spyNotifPanel");
  if (p) p.style.display = "none";
  STATE.spy.openId = id;
  navigateTo("competitors");
}
function openCompetitorModal(id) { spyOpenCompetitor(id); } // kompatibilitas: dashboard menggantikan modal lama

// ---- Tampilan bantu
// Satu tempat untuk makna visual tiap jenis aktivitas (dipakai log, lonceng, dan filter).
function spyEventMeta(e) {
  if (e.event_type === "NEW_PRODUCT") return { key: "new", group: "new", label: "Produk baru", icon: "+", pill: "spy-p-new" };
  if (e.event_type === "PRICE_CHANGE") {
    const turun = Number(e.new_value) < Number(e.old_value);
    return turun ? { key: "down", group: "price", label: "Harga turun", icon: "&#9660;", pill: "spy-p-down" }
      : { key: "up", group: "price", label: "Harga naik", icon: "&#9650;", pill: "spy-p-up" };
  }
  if (e.event_type === "STATUS_CHANGE") return { key: "status", group: "status", label: "Status berubah", icon: "!", pill: "spy-p-warn" };
  return { key: "comp", group: "new", label: "Kompetitor baru", icon: "&#9679;", pill: "spy-p-sim" };
}

function spyEventDetail(e) {
  if (e.event_type === "NEW_PRODUCT") return `<span class="spy-num">${SPY_IDR(e.new_value)}</span><span class="muted">saat pertama terlihat</span>${e.detail ? spyPill("spy-p-biasa", e.detail) : ""}`;
  if (e.event_type === "PRICE_CHANGE") {
    const pct = spyPct(e.old_value, e.new_value);
    const m = spyEventMeta(e);
    return `<span class="spy-num muted" style="text-decoration:line-through">${SPY_IDR(e.old_value)}</span>&rarr;<b class="spy-num">${SPY_IDR(e.new_value)}</b>${pct === null ? "" : spyPill(m.pill, `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`)}${e.detail ? spyPill("spy-p-biasa", e.detail) : ""}`;
  }
  if (e.event_type === "STATUS_CHANGE") return `${spyPill("spy-p-biasa", e.old_value || "-")}&rarr;${spyPill(e.new_value === "ACTIVE" ? "spy-p-new" : "spy-p-warn", e.new_value || "-")}`;
  return `<span class="muted">Pertama kali terdeteksi di katalog</span>`;
}

// satu baris ringkas (lonceng)
function spyEventLine(e) {
  const m = spyEventMeta(e);
  const nm = `<b>${esc(e.product_name || "-")}</b>`;
  let body = nm;
  if (e.event_type === "NEW_PRODUCT") body = `${nm} · ${SPY_IDR(e.new_value)}`;
  else if (e.event_type === "PRICE_CHANGE") {
    const pct = spyPct(e.old_value, e.new_value);
    body = `${nm} · ${SPY_IDR(e.old_value)} &rarr; ${SPY_IDR(e.new_value)}${pct === null ? "" : ` (${pct > 0 ? "+" : ""}${pct.toFixed(1)}%)`}`;
  } else if (e.event_type === "STATUS_CHANGE") body = `${nm} · ${esc(e.old_value || "-")} &rarr; ${esc(e.new_value || "-")}`;
  else body = `${nm} terdeteksi`;
  return `${spyPill(m.pill, m.label)} <span>${body}</span>`;
}

function spyMoreBtn(n, limit) {
  return n > limit ? `<button class="btn btn-outline btn-sm spy-more-btn" data-n="${n}" onclick="spyToggleMore(this)">Tampilkan semua (${n})</button>` : "";
}
function spyToggleMore(btn) {
  const wrap = btn.closest(".spy-more");
  const open = wrap.classList.toggle("spy-open");
  btn.textContent = open ? "Tampilkan lebih sedikit" : `Tampilkan semua (${btn.dataset.n})`;
}

// rows: [{cls, cells}]
function spyTable(head, rows, limit = 5, empty = "Belum ada data.") {
  if (!rows.length) return `<div class="spy-empty">${empty}</div>`;
  const tr = rows.map((r, i) => `<tr class="${r.cls || ""}${i >= limit ? " spy-extra" : ""}">${r.cells}</tr>`).join("");
  return `<div class="spy-more"><div class="table-wrap"><table class="spy-table"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${tr}</tbody></table></div>${spyMoreBtn(rows.length, limit)}</div>`;
}

function spyProductLink(p) {
  if (!p.product_id) return esc(p.name || p.product_name || "-");
  return `<a href="#" onclick="openProductModal('${esc(p.product_id)}');return false;">${esc(p.name || p.product_name || "-")}</a>`;
}

// bukti NIE/AKD + merek pada satu produk (format sama dengan tampilan "NIE / SKP-IP" dan "Merek" di halaman produk)
function spyProofPills(p) {
  const off = !p.spy_relevan;
  const hint = off ? "Di luar produk yang kita jual" : "Bersaing dengan produk Elitech";
  return [
    p.has_nie ? spyPill(off ? "spy-p-off" : "spy-p-nie", "NIE/AKD", hint) : "",
    p.has_brand ? spyPill(off ? "spy-p-off" : "spy-p-brand", "Merek", hint) : "",
  ].filter(Boolean).join(" ");
}

function spyProductRow(p) {
  const lc = p.last_change;
  const turun = lc && Number(lc.new) < Number(lc.old);
  const ch = lc ? `<div class="spy-prod-sub">${spyPill(turun ? "spy-p-down" : "spy-p-up", turun ? "Turun" : "Naik")} ${SPY_IDR(lc.old)} &rarr; ${SPY_IDR(lc.new)} · ${fmtDate(lc.date)}</div>` : "";
  const verified = (p.labels_json || "").includes("Verified") ? " " + spyPill("spy-p-sim", "Verified") : "";
  const baru = p.new_since ? " " + spyPill("spy-p-new", "BARU", `Pertama terlihat ${p.new_since}`) : "";
  const spec = typeof specBadge === "function" ? specBadge(p) : esc(p.spec_status || "-");
  const sub = [p.brand && p.has_brand ? `Merek: ${p.brand}` : "", p.has_nie ? `NIE / SKP-IP: ${p.nie || "-"} / ${p.skp_ip || "-"}` : ""].filter(Boolean).join(" · ");
  return {
    cls: p.has_new ? "spy-new-row" : "",
    cells: `<td>${p.has_new ? '<span class="spy-dot" title="Ada aktivitas baru"></span>' : ""}${spyProductLink(p)}${baru}${verified}
        <div style="margin-top:3px">${spyProofPills(p)}</div>${sub ? `<div class="spy-prod-sub">${esc(sub)}</div>` : ""}</td>
      <td class="spy-num">${SPY_IDR(p.price)}${ch}</td><td>${spec}</td>
      <td>${p.is_active ? "Aktif" : `<span class="muted">${esc(p.status || "Nonaktif")}</span>`}</td>`,
  };
}

// ---- Daftar kompetitor
async function renderCompetitorsPage() {
  if (STATE.spy.openId) {
    const id = STATE.spy.openId;
    STATE.spy.openId = null;
    return renderCompetitorDashboard(id);
  }
  const S = STATE.spy;
  S.rab = null;   // dibaca ulang dari data lokal tiap halaman dibuka
  const main = document.getElementById("mainContent");
  const sortOpts = [["default", "Prioritas (ditandai & baru)"], ["new", "Aktivitas baru terbanyak"], ["product_count", "Produk terbanyak"], ["avg_price", "Rata-rata harga"], ["name", "Nama A-Z"], ["last_activity_at", "Aktivitas terakhir"], ["rab", "Paling banyak diacu RS (RAB)"]];
  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">Daftar Penyedia / Kompetitor</div>
        <div class="spy-toolbar">
          <input type="text" id="compSearchQ" placeholder="Cari nama atau username..." style="width:220px;" />
          <input type="text" id="compProvQ" placeholder="Filter provinsi..." style="width:160px;" />
          <select id="compSort" style="width:220px;">${sortOpts.map(([v, l]) => `<option value="${v}"${S.sort === v ? " selected" : ""}>${l}</option>`).join("")}</select>
        </div>
      </div>
      <div class="spy-hero"><span style="font-size:20px">&#128373;</span>
        <div><b>Target spy</b> = penyedia yang punya produk dengan <b>NIE/AKD</b> dan <b>merek</b> terisi, serta bersaing dengan produk Elitech.
        Aktivitasnya (produk baru, harga, status) tercatat otomatis sebagai log, dan Anda menambahkan catatan manual di dashboard-nya.</div></div>
      <div class="spy-seg-bar" id="spyFilters"></div>
      <div id="compTableWrap"></div>
    </div>`;
  const renderFilters = (sm, blind) => {
    const rabOn = !!(S.rab && S.rab.total > 0);
    const seg = (k, label, n) => `<button class="spy-seg${S.kelas === k ? " active" : ""}" onclick="spySetKelas('${k}')">${label}<span class="spy-seg-n">${n}</span></button>`;
    document.getElementById("spyFilters").innerHTML = `
      ${seg("all", "Semua", (sm.spy || 0) + (sm.biasa || 0))}
      ${seg("spy", "Target spy", sm.spy || 0)}
      <span class="spy-sep"></span>
      <label class="spy-chk"><input type="checkbox" ${S.flaggedOnly ? "checked" : ""} onchange="spySetFilter('flaggedOnly',this.checked)" /> Ditandai (&#9733; ${sm.flagged || 0})</label>
      <label class="spy-chk" style="margin-left:6px"><input type="checkbox" ${S.onlyNew ? "checked" : ""} onchange="spySetFilter('onlyNew',this.checked)" /> Ada yang baru</label>
      <span class="spy-sep"></span>
      ${rabOn ? `<label class="spy-chk"><input type="checkbox" ${S.rabBlind ? "checked" : ""} onchange="spySetFilter('rabBlind',this.checked)" /> Diacu RS, belum ditandai (${blind || 0})</label>` : ""}
      <button class="btn btn-outline btn-sm" onclick="spyRabRefresh()" title="Ambil ulang tab DIACU_RAB dari Sheet kompetitor">${rabOn ? "Muat ulang data RAB" : "Ambil data RAB"}</button>
      <span class="muted" style="font-size:12px">${rabOn ? `RAB dihitung ${esc(S.rab.tanggal_dihitung || "-")}, diambil ${esc(String(S.rab.fetched_at || "").replace("T", " "))}` : "Data RAB belum diambil"}</span>`;
  };
  const load = async () => {
    const qs = new URLSearchParams({
      q: document.getElementById("compSearchQ").value.trim(),
      province: document.getElementById("compProvQ").value.trim(),
      kelas: S.kelas, flagged_only: S.flaggedOnly, only_new: S.onlyNew, sort_by: S.sort === "rab" ? "default" : S.sort,
    });
    const res = await apiGet(`/api/spy/competitors?${qs}`);
    if (S.rab === null) { try { S.rab = await apiGet("/api/spy/rab"); } catch (e) { S.rab = { items: {}, total: 0 }; } }
    const rab = (S.rab && S.rab.items) || {};
    const rabOf = (c) => rab[String(c.username || "").toLowerCase()];
    const showRab = !!(S.rab && S.rab.total > 0);
    renderFilters(res.summary || {}, res.items.filter((c) => rabOf(c) && !c.flagged).length);
    let items = res.items;
    if (S.rabBlind) items = items.filter((c) => rabOf(c) && !c.flagged);
    if (S.sort === "rab") items = items.slice().sort((a, b) => ((rabOf(b) || {}).usulan || 0) - ((rabOf(a) || {}).usulan || 0));
    const wrap = document.getElementById("compTableWrap");
    if (!items.length) {
      wrap.innerHTML = `<div class="spy-empty">Tidak ada kompetitor yang cocok dengan filter ini.</div>`;
      return;
    }
    wrap.innerHTML = `<div class="table-wrap"><table class="spy-table">
      <thead><tr><th style="width:34px"></th><th>Penyedia</th><th title="Alasan penyedia dipantau, hanya dari produk yang bersaing dengan produk Elitech">Dasar pantau</th><th>Lokasi</th><th title="Produk bersaing dengan NIE/AKD dan merek terisi / total produk">Produk</th>${showRab ? '<th title="Berapa usulan RS di RAB 2027 yang mengacu ke penyedia ini">Diacu RS (RAB)</th>' : ""}<th>Aktivitas</th><th>Harga</th><th>Terakhir aktif</th><th></th></tr></thead>
      <tbody>${items.map((c) => `<tr class="${c.new_count > 0 ? "spy-new-row" : ""}">
        <td><button class="spy-star${c.flagged ? " on" : ""}" title="${c.flagged ? "Lepas tanda pantauan" : "Tandai untuk dipantau"}" onclick="spyToggleFlagList(${c.id},${c.flagged ? 0 : 1})">${c.flagged ? "&#9733;" : "&#9734;"}</button></td>
        <td><div class="spy-co">${spyAvatar(c.name)}<div style="min-width:0">${c.new_count > 0 ? '<span class="spy-dot" title="Ada aktivitas belum dibaca"></span>' : ""}<a href="#" onclick="spyOpenCompetitor(${c.id});return false;">${esc(c.name)}</a><div class="muted" style="font-size:12px">${esc(c.username)}</div></div></div></td>
        <td>${spyDasarPills(c)}</td>
        <td>${esc([c.city, c.province].filter(Boolean).join(", ") || "-")}</td>
        <td class="spy-num"><b>${c.spy_rel_count || 0}</b><span class="muted"> / ${c.product_count}</span></td>
        ${showRab ? spyRabCell(rabOf(c)) : ""}
        <td>${c.new_count > 0 ? spyPill("spy-p-alert", `${c.new_count} baru`) : ""}<div class="muted" style="font-size:12px;margin-top:2px">30 hari: ${c.new_30 || 0} produk · ${c.chg_30 || 0} harga</div></td>
        <td class="spy-num">${fmtIDR(c.min_price)} &ndash; ${fmtIDR(c.max_price)}<div class="muted" style="font-size:12px">rata-rata ${fmtIDR(c.avg_price)}</div></td>
        <td class="spy-num">${fmtDate(c.last_activity_at)}</td>
        <td><button class="btn btn-outline btn-sm" onclick="spyOpenCompetitor(${c.id})">Buka</button></td>
      </tr>`).join("")}</tbody></table></div>${spyRabBelum(S.rab)}`;
  };
  S.reload = load;
  let t = null;
  ["compSearchQ", "compProvQ"].forEach((id) => document.getElementById(id).addEventListener("input", () => { clearTimeout(t); t = setTimeout(load, 250); }));
  document.getElementById("compSort").addEventListener("change", (e) => { S.sort = e.target.value; load(); });
  await load();
}

function spyRabCell(r) {
  if (!r) return `<td class="spy-num muted">-</td>`;
  return `<td class="spy-num"><b>${r.usulan}</b> usulan<div class="muted" style="font-size:12px">${r.rs} RS &middot; ${r.provinsi} prov</div></td>`;
}
// penyedia yang diacu RS di RAB tetapi belum pernah ditemukan spy (titik buta pemantauan)
function spyRabBelum(rab) {
  if (!rab || !rab.belum_di_spy || !rab.belum_di_spy.length) return "";
  const rows = rab.belum_di_spy.slice(0, 15).map((r) => `<tr>
      <td><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.nama || r.username)}</a><div class="muted" style="font-size:12px">${esc(r.username)}</div></td>
      <td class="spy-num"><b>${r.usulan}</b></td><td class="spy-num">${r.rs}</td><td class="spy-num">${fmtIDR(r.harga_tengah)}</td><td>${esc(r.produk_teratas || "")}</td></tr>`).join("");
  return `<div style="margin-top:18px"><div class="card-title">Diacu RS di RAB, belum ada di daftar spy (${rab.jumlah_belum_di_spy || rab.belum_di_spy.length})</div>
    <div class="muted" style="margin:4px 0 8px">Penyedia ini belum pernah muncul di hasil pencarian profil, jadi aktivitasnya belum terpantau. Buka halamannya di e-katalog, lalu pertimbangkan menambah profil atau kata kunci produknya.</div>
    <div class="table-wrap"><table class="spy-table"><thead><tr><th>Penyedia</th><th>Usulan</th><th>RS</th><th>Harga tengah</th><th>Produk yang diacu</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}
async function spyRabRefresh() {
  try {
    const r = await apiPost("/api/spy/rab/refresh", {});
    STATE.spy.rab = r;
    showToast(`Data RAB diperbarui: ${r.jumlah} penyedia`, "success");
  } catch (e) { return showToast(e.message, "error"); }
  if (STATE.spy.reload) STATE.spy.reload();
}

function spySetKelas(k) { STATE.spy.kelas = k; if (STATE.spy.reload) STATE.spy.reload(); }
function spySetFilter(key, v) { STATE.spy[key] = !!v; if (STATE.spy.reload) STATE.spy.reload(); }
async function spyToggleFlagList(id, want) {
  try { await apiPost(`/api/spy/competitors/${id}/watch`, { flagged: !!want }); } catch (e) { return showToast(e.message, "error"); }
  if (STATE.spy.reload) STATE.spy.reload();
  spyRefreshBell();
}

// ---- Dashboard satu kompetitor
function spyFlagBtn(id, flagged) {
  return `<button id="spyFlagBtn" class="btn ${flagged ? "btn-primary" : "btn-outline"} btn-sm" onclick="spyToggleFlagDash(${id},${flagged ? 0 : 1})">${flagged ? "&#9733; Dipantau" : "&#9734; Tandai pantau"}</button>`;
}
async function spyToggleFlagDash(id, want) {
  try { await apiPost(`/api/spy/competitors/${id}/watch`, { flagged: !!want }); } catch (e) { return showToast(e.message, "error"); }
  if (STATE.spy.dash) STATE.spy.dash.flagged = !!want;
  document.getElementById("spyFlagBtn").outerHTML = spyFlagBtn(id, want);
  spyRefreshBell();
}
async function spySaveMemo(id) {
  try {
    await apiPost(`/api/spy/competitors/${id}/watch`, { flagged: !!(STATE.spy.dash && STATE.spy.dash.flagged), memo: document.getElementById("spyMemo").value });
    showToast("Memo tersimpan", "success");
  } catch (e) { showToast(e.message, "error"); }
}

// ---- Log otomatis + catatan manual (catatan selalu menempel pada satu entri log)
function spyNoteHtml(n, id, bare = false) {
  return `<div class="spy-note${n.important ? " imp" : ""}"${bare ? ' style="margin-top:0"' : ""}>
      <div class="spy-note-meta">${n.important ? "&#9733;" : "&#9998;"} <b style="color:var(--sp-ink)">Catatan</b>${n.tag ? spyPill("spy-p-note", n.tag) : ""}<span>${fmtDate(n.note_date)}</span>
        <button class="spy-note-x" title="Hapus catatan" onclick="spyDeleteNote(${id},${n.id})">Hapus</button></div>
      <div class="spy-note-text">${esc(n.note)}</div></div>`;
}

function spyInlineHtml(id, eventId) {
  const D = STATE.spy.dash;
  return `<div class="spy-inline">
      <textarea id="spyInlineText" rows="2" placeholder="Catatan untuk entri ini (mis. turun harga jelang tender, ikut tender RS X)..."></textarea>
      <div class="spy-inline-row">
        <select id="spyInlineTag"><option value="">Jenis manuver...</option>${(D.tags || []).map((t) => `<option>${esc(t)}</option>`).join("")}</select>
        <label class="spy-chk"><input type="checkbox" id="spyInlineImp" /> Penting</label>
        <span class="spy-grow"></span>
        <button class="btn btn-outline btn-sm" onclick="spyCloseInline()">Batal</button>
        <button class="btn btn-primary btn-sm" onclick="spySaveNote(${id},${eventId})">Simpan</button>
      </div></div>`;
}

// harga Elitech terendah pada profil yang sama -> pembanding harga kompetitor
function spyOurMin(profile) {
  const o = ((STATE.spy.dash && STATE.spy.dash.ours) || {})[profile] || [];
  const v = o.map((x) => Number(x.price)).filter((x) => x > 0);
  return v.length ? Math.min(...v) : null;
}
function spyVsPill(price, profile) {
  const m = spyOurMin(profile), pr = Number(price);
  if (!m || !pr) return "";
  const pct = ((pr - m) / m) * 100;
  if (Math.abs(pct) < 0.05) return spyPill("spy-p-biasa", "sama dengan Elitech");
  return pct < 0 ? spyPill("spy-p-down", `${Math.abs(pct).toFixed(1)}% di bawah Elitech`, `Elitech terendah ${SPY_IDR(m)}`)
    : spyPill("spy-p-new", `${pct.toFixed(1)}% di atas Elitech`, `Elitech terendah ${SPY_IDR(m)}`);
}

function spyLogEntryHtml(it, id) {
  const D = STATE.spy.dash;
  if (it.kind === "note") {
    return `<div class="spy-entry">
        <span class="spy-mark spy-mk-note">&#9998;</span>
        <div style="min-width:0">${spyNoteHtml(it.n, id, true)}</div><div></div></div>`;
  }
  const e = it.e, m = spyEventMeta(e);
  const attached = it.notes.map((n) => spyNoteHtml(n, id)).join("");
  const open = D.inline === e.id;
  const vs = e.event_type === "PRICE_CHANGE" ? spyVsPill(e.new_value, e.detail) : "";
  return `<div class="spy-entry${e.is_new ? " is-new" : ""}">
      <span class="spy-mark spy-mk-${m.key}">${m.icon}</span>
      <div style="min-width:0">
        <div class="spy-e-top">${spyPill(m.pill, m.label)}${e.is_new ? spyPill("spy-p-alert", "Baru") : ""}</div>
        <div class="spy-e-title">${spyProductLink({ product_id: e.product_id, name: e.product_name })}</div>
        <div class="spy-e-detail">${spyEventDetail(e)}${vs}</div>
        ${attached}${open ? spyInlineHtml(id, e.id) : ""}
      </div>
      <div class="spy-e-side">${open ? "" : `<button class="spy-ghost" onclick="spyOpenInline(${e.id})">&#9998; ${it.notes.length ? "Tambah catatan" : "Beri catatan"}</button>`}</div></div>`;
}

// Daftar log (dipakai tab Aktivitas, Perubahan produk, Perubahan harga). pred: saring jenis entri.
function spyLogView(pred, chips, emptyMsg) {
  const D = STATE.spy.dash;
  const attachedTo = {}, free = [];
  (D.notes || []).forEach((n) => (n.event_id ? (attachedTo[n.event_id] = attachedTo[n.event_id] || []).push(n) : free.push(n)));
  let items = (D.events || []).filter(pred).map((e) => ({ kind: "event", e, date: e.event_date || "", notes: attachedTo[e.id] || [], group: spyEventMeta(e).group, ord: 0, seq: e.id }));
  if (chips) items = items.concat(free.map((n) => ({ kind: "note", n, date: n.note_date || "", group: "note", ord: 1, seq: n.id })));
  let head = "";
  if (chips) {
    const count = (g) => (g === "all" ? items.length : items.filter((i) => i.group === g).length);
    const noteCount = (D.notes || []).length;
    head = `<div class="spy-filter">${SPY_LOG_FILTERS.map(([k, l]) => `<button class="spy-chip${D.filter === k ? " active" : ""}" onclick="spySetLogFilter('${k}')">${l}<i>${k === "note" ? noteCount : count(k)}</i></button>`).join("")}</div>`;
    if (D.filter === "note") items = items.filter((i) => i.kind === "note" || i.notes.length);
    else if (D.filter !== "all") items = items.filter((i) => i.group === D.filter);
  }
  items.sort((a, b) => b.date.localeCompare(a.date) || a.ord - b.ord || b.seq - a.seq);
  const shown = items.slice(0, D.limit);
  let html = "", lastDay = null;
  shown.forEach((it) => {
    if (it.date !== lastDay) { html += `<div class="spy-day">${esc(spyDayLabel(it.date))}</div>`; lastDay = it.date; }
    html += spyLogEntryHtml(it, D.id);
  });
  if (!shown.length) html = `<div class="spy-empty">${emptyMsg}</div>`;
  const more = items.length > shown.length ? `<div style="text-align:center;margin-top:10px"><button class="btn btn-outline btn-sm" onclick="spyMoreLog()">Tampilkan lebih banyak (${items.length - shown.length} lagi)</button></div>` : "";
  return `${head}<div class="spy-log">${html}</div>${more}`;
}

function spyCoverageHint() {
  const c = STATE.spy.dash.coverage || {};
  if (!c.snapshots) return "Belum ada snapshot tersimpan untuk penyedia ini.";
  return `Data tersedia dari ${c.snapshots} snapshot (${fmtDate(c.first)} &ndash; ${fmtDate(c.last)}). Perubahan baru terdeteksi bila ada minimal 2 snapshot yang berbeda; jalankan pengambilan data lagi untuk memperbarui.`;
}

const SPY_LOG_FILTERS = [["all", "Semua"], ["new", "Produk baru"], ["price", "Harga"], ["status", "Status"], ["note", "Catatan saya"]];
const SPY_MAIN_TABS = [
  ["log", "Aktivitas", "Semua kejadian yang tercatat otomatis, ditambah catatan Anda."],
  ["produk", "Perubahan produk", "Produk yang baru muncul di katalog dan produk yang berubah status (aktif / nonaktif)."],
  ["harga", "Perubahan harga", "Harga naik atau turun antar snapshot, dibandingkan dengan harga Elitech pada kategori yang sama."],
  ["saing", "Produk bersaing", "Produk yang spesifikasinya sesuai dengan produk Elitech. Klik satu produk untuk melihat apa yang berbeda, mana yang unggul, dan mana yang kalah."],
  ["semua", "Semua produk", "Seluruh produk penyedia ini, dikelompokkan menurut kemiripan dengan produk Elitech."],
];
const SPY_GRUP = [
  ["SAINGAN", "Saingan Elitech", "Di kategori yang kita jual dan spesifikasinya sesuai"],
  ["PERLU_CEK", "Perlu dicek", "Di kategori yang kita jual, kecocokan spesifikasi belum pasti"],
  ["TIDAK_SESUAI", "Spek tidak sesuai", "Di kategori yang kita jual tetapi spesifikasi tidak sesuai"],
  ["LAINNYA", "Lainnya", "Di luar kategori produk kita"],
];

function spyTabCounts() {
  const D = STATE.spy.dash, ev = D.events || [];
  const t = (types) => ev.filter((e) => types.includes(e.event_type));
  const unread = (arr) => arr.filter((e) => e.is_new).length;
  const prod = t(["NEW_PRODUCT", "STATUS_CHANGE"]), harga = t(["PRICE_CHANGE"]);
  return {
    log: { n: ev.length + (D.notes || []).filter((x) => !x.event_id).length, u: unread(ev) },
    produk: { n: prod.length, u: unread(prod) },
    harga: { n: harga.length, u: unread(harga) },
    saing: { n: (D.products || []).filter((p) => p.kemiripan === "SAINGAN").length, u: 0 },
    semua: { n: (D.products || []).length, u: 0 },
  };
}

function spyRenderTabs() {
  const D = STATE.spy.dash, cnt = spyTabCounts();
  document.getElementById("spyMainTabs").innerHTML = SPY_MAIN_TABS.map(([k, l]) =>
    `<button class="spy-mtab${D.tab === k ? " active" : ""}" onclick="spySetMainTab('${k}')">${l}<i>${cnt[k].n}</i>${cnt[k].u ? '<span class="spy-dot" style="margin:0 0 0 6px" title="Ada yang baru"></span>' : ""}</button>`).join("");
}

function spySetMainTab(k) {
  const D = STATE.spy.dash;
  D.tab = k; D.limit = 30; D.inline = null;
  spyRenderTabs(); spyRenderBody();
}

function spyRenderLog() { spyRenderTabs(); spyRenderBody(); } // nama lama: dipakai setelah catatan disimpan/dihapus

function spyRenderBody() {
  const D = STATE.spy.dash, el = document.getElementById("spyBody");
  if (!el || !D) return;
  const tab = SPY_MAIN_TABS.find((x) => x[0] === D.tab) || SPY_MAIN_TABS[0];
  const grid = document.getElementById("spyGrid");
  if (grid) grid.classList.toggle("spy-noside", D.tab !== "log");
  const side = document.getElementById("spySide");
  if (side) side.style.display = D.tab === "log" ? "" : "none";
  let body = "";
  if (D.tab === "log") body = spyLogView(() => true, true, D.filter === "note" ? "Belum ada catatan. Klik &ldquo;Beri catatan&rdquo; pada entri log mana pun." : `Belum ada aktivitas tercatat. <div class="spy-sub" style="margin-top:6px">${spyCoverageHint()}</div>`);
  else if (D.tab === "produk") body = spyProdukSummary() + spyLogView((e) => e.event_type === "NEW_PRODUCT" || e.event_type === "STATUS_CHANGE", false, `Belum ada produk baru atau perubahan status.<div class="spy-sub" style="margin-top:6px">${spyCoverageHint()}</div>`);
  else if (D.tab === "harga") body = spyHargaSummary() + spyLogView((e) => e.event_type === "PRICE_CHANGE", false, `Belum ada perubahan harga tercatat.<div class="spy-sub" style="margin-top:6px">${spyCoverageHint()}</div>`);
  else if (D.tab === "saing") body = spySaingView();
  else body = spySemuaView();
  el.innerHTML = `<div class="spy-sub" style="margin-top:0">${tab[2]}</div>${body}`;
}

function spySetLogFilter(k) { STATE.spy.dash.filter = k; STATE.spy.dash.limit = 30; spyRenderBody(); }
function spyMoreLog() { STATE.spy.dash.limit += 30; spyRenderBody(); }
function spyOpenInline(eventId) { STATE.spy.dash.inline = eventId; spyRenderBody(); const t = document.getElementById("spyInlineText"); if (t) t.focus(); }
function spyCloseInline() { STATE.spy.dash.inline = null; spyRenderBody(); }

// ---- Ringkasan kecil di atas tab Perubahan produk / harga
function spyStat(label, val, sub = "") {
  return `<div class="spy-kpi"><span>${label}</span><b>${val}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
}
function spyProdukSummary() {
  const ev = STATE.spy.dash.events || [];
  const d30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const baru = ev.filter((e) => e.event_type === "NEW_PRODUCT");
  const st = ev.filter((e) => e.event_type === "STATUS_CHANGE");
  return `<div class="spy-kpis" style="margin:0 0 6px">${spyStat("Produk baru (total)", baru.length)}${spyStat("Produk baru (30 hari)", baru.filter((e) => e.event_date >= d30).length)}${spyStat("Jadi nonaktif", st.filter((e) => e.old_value === "ACTIVE").length)}${spyStat("Aktif kembali", st.filter((e) => e.new_value === "ACTIVE").length)}</div>`;
}
function spyHargaSummary() {
  const ev = (STATE.spy.dash.events || []).filter((e) => e.event_type === "PRICE_CHANGE");
  if (!ev.length) return "";
  const turun = ev.filter((e) => Number(e.new_value) < Number(e.old_value));
  const pcts = ev.map((e) => spyPct(e.old_value, e.new_value)).filter((x) => x !== null);
  const big = turun.map((e) => ({ e, p: spyPct(e.old_value, e.new_value) })).sort((a, b) => a.p - b.p)[0];
  const latest = {};
  ev.forEach((e) => { if (!latest[e.product_id] || e.event_date > latest[e.product_id].event_date) latest[e.product_id] = e; });
  const murah = Object.values(latest).filter((e) => { const m = spyOurMin(e.detail); return m && Number(e.new_value) < m; }).length;
  return `<div class="spy-kpis" style="margin:0 0 6px">${spyStat("Turun harga", turun.length, "ancaman bagi kita")}${spyStat("Naik harga", ev.length - turun.length)}${spyStat("Rata-rata perubahan", `${(pcts.reduce((a, b) => a + b, 0) / (pcts.length || 1)).toFixed(1)}%`)}${spyStat("Penurunan terbesar", big ? `${big.p.toFixed(1)}%` : "-", big ? esc((big.e.product_name || "").slice(0, 38)) : "")}${spyStat("Di bawah harga Elitech", murah, "produk, harga terbaru")}</div>`;
}

// ---- Tab Produk bersaing: klik produk -> perbandingan dengan produk Elitech
function spyPickOurs(profile, price) {
  const o = ((STATE.spy.dash.ours || {})[profile] || []).filter((x) => Number(x.price) > 0);
  if (!o.length) return o[0] || null;
  return o.reduce((a, b) => (Math.abs(b.price - price) < Math.abs(a.price - price) ? b : a));
}
function spyToggleProd(pid) {
  const D = STATE.spy.dash;
  D.open[pid] = !D.open[pid];
  spyRenderBody();
}
function spySelectOurs(pid, oid) { STATE.spy.dash.cmp[pid] = Number(oid); spyRenderBody(); }

const spyNum = (v) => { const m = String(v ?? "").replace(",", ".").match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
function spyVerdict(kind, text) {
  const cls = { win: "spy-v-win", lose: "spy-v-lose", same: "spy-v-same", info: "spy-v-info" }[kind];
  const ico = { win: "&#10003;", lose: "&#10007;", same: "=", info: "i" }[kind];
  return `<span class="spy-verdict ${cls}"><b>${ico}</b> ${text}</span>`;
}

function spyCompareRows(p, o) {
  const rows = []; // {aspek, ours, theirs, v:{kind,text}}
  const add = (aspek, ours, theirs, v) => rows.push({ aspek, ours, theirs, v });
  const op = Number(o.price), pp = Number(p.price);
  if (op > 0 && pp > 0) {
    const pct = ((pp - op) / op) * 100;
    add("Harga (sebelum pajak)", SPY_IDR(op), SPY_IDR(pp),
      Math.abs(pct) < 0.05 ? { kind: "same", text: "sama" }
        : pct > 0 ? { kind: "win", text: `Elitech lebih murah ${pct.toFixed(1)}%` } : { kind: "lose", text: `Elitech lebih mahal ${Math.abs(pct).toFixed(1)}%` });
  }
  const ot = spyNum(o.tkdn), pt = spyNum(p.tkdn);
  if (ot !== null || pt !== null) {
    add("TKDN", ot === null ? "-" : `${ot}%`, pt === null ? "-" : `${pt}%`,
      ot === null || pt === null ? { kind: "info", text: "data tidak lengkap" } : ot > pt ? { kind: "win", text: "Elitech lebih tinggi" } : ot < pt ? { kind: "lose", text: "Elitech lebih rendah" } : { kind: "same", text: "sama" });
  }
  add("NIE / SKP-IP", `<span class="muted">tidak tercatat</span>`, p.has_nie ? `<span class="spy-mono">${esc(p.nie || "-")} / ${esc(p.skp_ip || "-")}</span>` : "-", { kind: p.has_nie ? "info" : "win", text: p.has_nie ? "kompetitor punya NIE/AKD" : "kompetitor tanpa NIE/AKD" });
  add("Merek", esc(o.brand || "-"), esc(p.has_brand ? p.brand : "-"), { kind: "info", text: p.brand_milik ? "merek = nama penyedia" : "" });
  const ver = (p.labels_json || "").includes("Verified");
  add("Terverifikasi", "-", ver ? "Ya" : "Tidak", { kind: "info", text: "" });
  add("Terjual", "-", String(p.unit_sold ?? 0), { kind: "info", text: "" });
  // spesifikasi: label dari penilaian profil ("Label: STATUS [nilai]") dicocokkan dengan spek Elitech
  const ours = {};
  (o.specs || []).forEach((s) => { ours[String(s.label).toLowerCase()] = s.value; });
  String(p.spec_details || "").split(" | ").forEach((part) => {
    const m = part.match(/^(.*?): ([A-Z_]+)(?: \[(.*)\])?$/);
    if (!m) return;
    const [, label, st, val] = m;
    const ov = ours[label.toLowerCase()];
    const a = spyNum(ov), b = spyNum(val);
    let v;
    if (st === "TIDAK_DITEMUKAN") v = { kind: "info", text: "tidak tertulis di halaman kompetitor" };
    else if (a !== null && b !== null) v = a > b ? { kind: "win", text: "Elitech lebih besar" } : a < b ? { kind: "lose", text: "Elitech lebih kecil" } : { kind: "same", text: "sama" };
    else v = { kind: st === "SESUAI" ? "same" : "info", text: st === "SESUAI" ? "memenuhi syarat" : st.toLowerCase() };
    add(`Spek: ${esc(label)}`, ov ? esc(ov) : `<span class="muted">-</span>`, val ? esc(val) : "-", v);
  });
  return rows;
}

function spySaingView() {
  const D = STATE.spy.dash;
  const list = (D.products || []).filter((p) => p.kemiripan === "SAINGAN")
    .sort((a, b) => Number(b.spy_relevan) - Number(a.spy_relevan) || Number(a.price) - Number(b.price));
  if (!list.length) return `<div class="spy-empty">Belum ada produk yang spesifikasinya sesuai dengan produk Elitech.</div>`;
  return list.map((p) => {
    const ourList = (D.ours || {})[p.profile_name] || [];
    const sel = D.cmp[p.product_id] ? ourList.find((x) => x.id === D.cmp[p.product_id]) : spyPickOurs(p.profile_name, Number(p.price));
    const open = !!D.open[p.product_id];
    let verdictSum = "", body = "";
    if (sel) {
      const rows = spyCompareRows(p, sel);
      const w = rows.filter((r) => r.v.kind === "win").length, l = rows.filter((r) => r.v.kind === "lose").length;
      verdictSum = `${spyPill("spy-p-new", `Elitech unggul ${w}`)} ${spyPill("spy-p-down", `kalah ${l}`)}`;
      if (open) {
        body = `<div class="spy-cmp">
          <div class="spy-cmp-pick"><span class="muted">Dibandingkan dengan</span>
            <select onchange="spySelectOurs('${esc(p.product_id)}', this.value)">${ourList.map((x) => `<option value="${x.id}"${x.id === sel.id ? " selected" : ""}>${esc(x.name)} · ${SPY_IDR(x.price)}</option>`).join("")}</select>
            <a href="${esc(p.product_url || "#")}" target="_blank" rel="noopener" class="spy-ghost" style="text-decoration:none">Buka di katalog &#8599;</a></div>
          <div class="table-wrap"><table class="spy-table spy-cmp-table"><thead><tr><th>Aspek</th><th>Elitech</th><th>Kompetitor</th><th>Hasil</th></tr></thead><tbody>
          ${rows.map((r) => `<tr><td>${r.aspek}</td><td>${r.ours}</td><td>${r.theirs}</td><td>${r.v.text ? spyVerdict(r.v.kind, r.v.text) : ""}</td></tr>`).join("")}
          </tbody></table></div></div>`;
      }
    } else if (open) body = `<div class="spy-empty">Belum ada produk Elitech di kategori ini pada Product Mapping.</div>`;
    return `<div class="spy-prodcard${open ? " open" : ""}">
      <div class="spy-prodcard-head" onclick="spyToggleProd('${esc(p.product_id)}')">
        <span class="spy-caret">${open ? "&#9662;" : "&#9656;"}</span>
        <div style="min-width:0;flex:1">
          <div class="spy-e-title">${esc(p.name)}</div>
          <div class="spy-e-detail"><b class="spy-num">${SPY_IDR(p.price)}</b>${sel ? spyVsPill(p.price, p.profile_name) : ""}${spyProofPills(p)}${p.spy_relevan ? spyPill("spy-p-spy", "Target spy") : ""}</div>
        </div>
        <div>${verdictSum}</div>
      </div>${body}</div>`;
  }).join("");
}

// ---- Tab Semua produk
function spySemuaView() {
  const D = STATE.spy.dash, prods = D.products || [];
  const chips = SPY_GRUP.map(([k, l]) => `<button class="spy-chip${D.tabProd === k ? " active" : ""}" onclick="spySetProdGroup('${k}')">${l}<i>${prods.filter((p) => p.kemiripan === k).length}</i></button>`).join("");
  const g = SPY_GRUP.find((x) => x[0] === D.tabProd) || SPY_GRUP[0];
  const items = prods.filter((p) => p.kemiripan === g[0]);
  return `<div class="spy-filter">${chips}</div><div class="spy-sub">${g[2]}.</div>${spyTable(["Produk &amp; bukti NIE/AKD / merek", "Harga", "Spek", "Status"], items.map(spyProductRow), 15, "Tidak ada produk di kelompok ini.")}`;
}
function spySetProdGroup(k) { STATE.spy.dash.tabProd = k; spyRenderBody(); }

async function spyReloadDash(id) {
  const d = await apiGet(`/api/spy/competitors/${id}`);
  const D = STATE.spy.dash;
  if (!D || D.id !== id) return;
  // status "baru" hanya berlaku pada kunjungan ini: pertahankan dari data awal
  const baru = new Set((D.events || []).filter((e) => e.is_new).map((e) => e.id));
  D.events = (d.events || []).map((e) => ({ ...e, is_new: baru.has(e.id) }));
  D.notes = d.notes || [];
  spyRenderLog();
}

async function spySaveNote(id, eventId) {
  const text = document.getElementById("spyInlineText").value.trim();
  if (!text) return showToast("Isi catatan terlebih dahulu", "error");
  try {
    await apiPost(`/api/spy/competitors/${id}/notes`, {
      note: text, tag: document.getElementById("spyInlineTag").value, note_date: spyToday(),
      important: document.getElementById("spyInlineImp").checked, event_id: eventId,
    });
    STATE.spy.dash.inline = null;
    await spyReloadDash(id);
    showToast("Catatan tersimpan", "success");
  } catch (e) { showToast(e.message, "error"); }
}
async function spyDeleteNote(id, noteId) {
  if (!confirm("Hapus catatan ini?")) return;
  try {
    await apiDelete(`/api/spy/notes/${noteId}`);
    await spyReloadDash(id);
  } catch (e) { showToast(e.message, "error"); }
}

// ---- Panel "Dasar pemantauan": menampilkan persis nilai NIE / SKP-IP dan Merek yang membuat penyedia jadi target
function spyProofHtml(d) {
  const c = d.competitor;
  const withProof = (d.products || []).filter((p) => p.has_nie || p.has_brand)
    .sort((a, b) => Number(b.spy_relevan) - Number(a.spy_relevan) || Number(a.price) - Number(b.price));
  if (!withProof.length) return `<div class="spy-empty">Tidak ada produk dengan NIE/AKD dan merek.<br>Penyedia ini dianggap kompetitor biasa.</div>`;
  const cards = withProof.map((p, i) => {
    const kv = [];
    kv.push(`<dt>NIE / SKP-IP</dt><dd>${esc(p.nie || "-")} / ${esc(p.skp_ip || "-")}</dd>`);
    kv.push(`<dt>Merek</dt><dd class="sans"><b>${esc(p.has_brand ? p.brand : "-")}</b>${p.brand_milik ? " " + spyPill("spy-p-brand", "= nama penyedia", "Merek tampak sama dengan nama penyedia: indikasi pemilik merek") : ""}</dd>`);
    return `<div class="spy-proof${p.spy_relevan ? "" : " off"}${i >= 3 ? " spy-extra" : ""}">
      <div class="spy-proof-name">${spyProductLink(p)}</div>
      <div style="margin-top:4px">${p.spy_relevan ? spyPill("spy-p-sim", "Memenuhi syarat spy") : spyPill("spy-p-off", p.has_nie && p.has_brand ? "Di luar produk kita" : (p.has_nie ? "Merek kosong" : "NIE kosong"), "Tidak dihitung sebagai dasar pemantauan")}</div>
      <dl class="spy-kv">${kv.join("")}</dl></div>`;
  }).join("");
  const rel = withProof.filter((p) => p.spy_relevan).length;
  return `<div class="spy-sub" style="margin:0">${rel} dari ${withProof.length} produk ini memenuhi syarat (NIE/AKD dan merek terisi, bersaing dengan Elitech); hanya itu yang membuat ${esc(c.name)} menjadi target spy.</div>
    <div class="spy-more">${cards}${spyMoreBtn(withProof.length, 3)}</div>`;
}

async function renderCompetitorDashboard(id) {
  const main = document.getElementById("mainContent");
  const d = await apiGet(`/api/spy/competitors/${id}`);
  const c = d.competitor;
  const sc = d.similar_counts || {};
  const firstGrup = SPY_GRUP.find(([k]) => sc[k])?.[0] || "SAINGAN";
  STATE.spy.dash = { id: c.id, flagged: !!c.flagged, events: d.events || [], notes: d.notes || [], tags: d.tags || [], products: d.products || [],
    ours: d.ours || {}, coverage: d.coverage || {}, tab: "log", filter: "all", limit: 30, inline: null, tabProd: firstGrup, open: {}, cmp: {} };
  const dasarTxt = c.kelas === "SPY" ? spyDasarPills(c) : "";
  const go = (t) => `onclick="spySetMainTab('${t}')" style="cursor:pointer" title="Buka tab"`;

  main.innerHTML = `
    <div class="card">
      <button class="spy-back" onclick="navigateTo('competitors')">&larr; Kembali ke daftar</button>
      <div class="spy-head">
        <div class="spy-head-main">
          ${spyAvatar(c.name, " spy-avatar-lg")}
          <div style="min-width:0">
            <h3>${esc(c.name)} ${spyKelasPill(c)} ${dasarTxt}</h3>
            <div class="muted">${esc(c.username)} · ${esc([c.city, c.province].filter(Boolean).join(", ") || "-")} · Kategori: ${esc((c.categories || "-").slice(0, 120))}</div>
          </div>
        </div>
        <div>${spyFlagBtn(c.id, c.flagged)}</div>
      </div>
      <div class="spy-kpis">
        <div class="spy-kpi spy-kpi-link" ${go("semua")}><span>Total produk</span><b>${c.product_count}</b></div>
        <div class="spy-kpi spy-kpi-link" ${go("saing")}><span>Produk bersaing</span><b>${sc.SAINGAN || 0}</b><small>spek sesuai produk Elitech</small></div>
        <div class="spy-kpi spy-kpi-link" ${go("produk")}><span>Produk baru (30 hari)</span><b>${c.new_30 || 0}</b></div>
        <div class="spy-kpi spy-kpi-link" ${go("harga")}><span>Harga berubah (30 hari)</span><b>${c.chg_30 || 0}</b></div>
        <div class="spy-kpi"><span>Rentang harga</span><b style="font-size:15px;line-height:1.5">${SPY_IDR(c.min_price)} &ndash; ${SPY_IDR(c.max_price)}</b></div>
      </div>
    </div>

    <div class="spy-grid" id="spyGrid">
      <div class="card spy-main">
        <div class="spy-mtabs" id="spyMainTabs"></div>
        <div id="spyBody"></div>
      </div>
      <div class="spy-col" id="spySide">
        <div class="card">
          <div class="spy-sec-head"><div class="spy-sec-title">Dasar pemantauan</div></div>
          ${spyProofHtml(d)}
        </div>
        <div class="card">
          <div class="spy-sec-head"><div class="spy-sec-title">Memo</div></div>
          <textarea id="spyMemo" rows="4" style="width:100%;box-sizing:border-box;resize:vertical" placeholder="Memo umum tentang kompetitor ini...">${esc(c.memo || "")}</textarea>
          <div style="margin-top:8px;text-align:right"><button class="btn btn-outline btn-sm" onclick="spySaveMemo(${c.id})">Simpan memo</button></div>
        </div>
      </div>
    </div>`;
  spyRenderTabs();
  spyRenderBody();

  if ((d.events || []).some((e) => e.is_new)) { // sudah ditampilkan: tandai dibaca supaya titik/notifikasi hilang di kunjungan berikutnya
    try { await apiPost("/api/spy/notifications/seen", { competitor_id: c.id }); } catch (_) {}
    spyRefreshBell();
  }
}

// ------------------------------------------------------------------ 5. Product Mapping
async function renderMappingPage() {
  await refreshProfiles();
  const res = await apiGet("/api/internal-products");
  const items = res.items || [];
  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Internal Product Mapping (Produk Perusahaan Anda)</div>
          <div class="muted">Langkah opsional: daftarkan produk & harga internal Anda di sini agar halaman Price Analysis otomatis menghitung selisih harga vs kompetitor.</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" onclick="checkInternalDuplicates()" title="Cari produk kembar (ID varian sheet sama atau nama sama) lalu pilih mana yang dihapus">Cek Duplikat</button>
          <button class="btn btn-outline btn-sm" onclick="importInternalFromGSheet()" title="Tarik daftar produk & link spesifikasi langsung dari Google Sheet Spesifikasi">↓ Import dari Google Sheet</button>
          <button class="btn btn-primary btn-sm" onclick="openInternalProductForm()">+ Tambah Produk Internal</button>
        </div>
      </div>
      ${items.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Produk Internal</th><th>SKU</th><th>Profil Kompetitor</th><th>Harga Internal</th><th>TKDN</th><th>Status</th><th>Aksi</th></tr></thead>
        <tbody>
          ${items.map((x) => `<tr>
            <td><b>${esc(x.name)}</b><div class="muted">${esc(x.brand)}</div></td>
            <td>${esc(x.sku || "-")}</td>
            <td><span class="badge badge-blue">${esc(x.profile_name || "Belum dipetakan")}</span></td>
            <td><b>${fmtIDR(x.price)}</b></td>
            <td>${x.tkdn != null ? x.tkdn + "%" : "-"}</td>
            <td><span class="badge ${x.enabled ? "badge-green" : "badge-gray"}">${x.enabled ? "Aktif" : "Nonaktif"}</span></td>
            <td>
              <button class="btn btn-outline btn-sm" onclick='openInternalProductForm(${JSON.stringify(x).replace(/'/g, "&#39;")})'>Edit</button>
              <button class="btn btn-danger btn-sm" onclick="deleteInternalProduct(${x.id})">Hapus</button>
            </td>
          </tr>`).join("")}
        </tbody>
      </table></div>` : `<div class="empty-state"><h4>Belum ada produk internal</h4><p>Tambahkan produk internal (mis. ELITECH PM PRO-3) agar Price Analysis dapat menghitung posisi harga otomatis.</p></div>`}
    </div>
  `;
}

// ---- Cek duplikat Product Mapping
let DUP_GROUPS = [];

async function checkInternalDuplicates() {
  try {
    const res = await apiGet("/api/internal-products/duplicates");
    DUP_GROUPS = res.groups || [];
    if (!DUP_GROUPS.length) return showToast("Tidak ada duplikat ditemukan", "success");
    renderDuplicateModal(res);
  } catch (e) {
    showToast(e.message, "error");
  }
}

function renderDuplicateModal(res) {
  const diffStyle = "background:#FEF9C3;";
  const groupHtml = DUP_GROUPS.map((g, gi) => {
    const differ = (f) => new Set(g.items.map((x) => String(x[f] ?? ""))).size > 1;
    const dSku = differ("sku"), dPrice = differ("price"), dProf = differ("profile_name"), dTkdn = differ("tkdn");
    return `<div class="card" style="margin-bottom:12px;padding:10px 12px;">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px;">
        <b>${esc(g.items[0].name)}</b>
        <span class="badge badge-blue">${esc(g.reason)}</span>
        <span class="muted">${g.items.length} baris</span>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Hapus?</th><th>Produk</th><th>SKU</th><th>Profil</th><th>Harga</th><th>TKDN</th><th>Sumber</th><th>Catatan</th><th>Diperbarui</th></tr></thead>
        <tbody>${g.items.map((x) => `<tr>
          <td style="text-align:center;"><input type="checkbox" class="dup-chk" data-g="${gi}" data-id="${x.id}" ${x.recommended ? "" : "checked"} onchange="dupOnChange(this)" style="width:auto;" /></td>
          <td><b>${esc(x.name)}</b>${x.recommended ? ` <span class="badge badge-green">Disarankan dipertahankan</span>` : ""}<div class="muted">#${x.id} · ${esc(x.brand)}${x.enabled ? "" : " · nonaktif"}</div></td>
          <td style="${dSku ? diffStyle : ""}">${esc(x.sku || "-")}</td>
          <td style="${dProf ? diffStyle : ""}">${esc(x.profile_name || "-")}</td>
          <td style="${dPrice ? diffStyle : ""}">${fmtIDR(x.price)}</td>
          <td style="${dTkdn ? diffStyle : ""}">${x.tkdn != null ? x.tkdn + "%" : "-"}</td>
          <td>${x.source_key ? "Google Sheet" : "Manual"}</td>
          <td>${x.notes_len ? x.notes_len + " karakter" : "-"}</td>
          <td class="muted">${esc((x.updated_at || "").replace("T", " "))}</td>
        </tr>`).join("")}</tbody>
      </table></div>
    </div>`;
  }).join("");
  const html = `
    <div class="muted" style="margin-bottom:8px;">Ditemukan <b>${res.total_groups}</b> kelompok duplikat (${res.total_extra} baris berlebih). Centang baris yang ingin <b>dihapus</b>; sisakan minimal satu per kelompok. Kolom berwarna kuning = nilainya berbeda antar baris. Database dibackup otomatis sebelum menghapus.</div>
    <div style="max-height:58vh;overflow:auto;padding-right:4px;">${groupHtml}</div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:10px;flex-wrap:wrap;">
      <button class="btn btn-outline" onclick="dupResetSuggestion()">Atur ulang ke saran</button>
      <div style="display:flex;gap:8px;align-items:center;">
        <span class="muted" id="dupCount"></span>
        <button class="btn btn-outline" onclick="closeModal()">Tutup</button>
        <button class="btn btn-danger" id="btnDupDelete" onclick="deleteSelectedDuplicates()">Hapus yang dicentang</button>
      </div>
    </div>`;
  openModal("Cek Duplikat Product Mapping", html);
  dupUpdateCount();
}

function dupUpdateCount() {
  const n = document.querySelectorAll(".dup-chk:checked").length;
  const el = document.getElementById("dupCount");
  if (el) el.textContent = `${n} baris akan dihapus`;
  const b = document.getElementById("btnDupDelete");
  if (b) b.disabled = n === 0;
}

function dupOnChange(el) {
  const all = [...document.querySelectorAll(`.dup-chk[data-g="${el.dataset.g}"]`)];
  if (all.every((c) => c.checked)) {
    el.checked = false;
    showToast("Minimal satu produk per kelompok harus dipertahankan", "error");
  }
  dupUpdateCount();
}

function dupResetSuggestion() {
  DUP_GROUPS.forEach((g, gi) => g.items.forEach((x) => {
    const c = document.querySelector(`.dup-chk[data-g="${gi}"][data-id="${x.id}"]`);
    if (c) c.checked = !x.recommended;
  }));
  dupUpdateCount();
}

async function deleteSelectedDuplicates() {
  const ids = [...document.querySelectorAll(".dup-chk:checked")].map((c) => Number(c.dataset.id));
  if (!ids.length) return;
  if (!confirm(`Hapus ${ids.length} produk internal yang dicentang? Database akan dibackup otomatis dulu.`)) return;
  try {
    const res = await apiPost("/api/internal-products/delete-duplicates", { ids });
    closeModal();
    showToast(`${res.deleted} duplikat dihapus. Backup: ${res.backup}`, "success");
    renderMappingPage();
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function importInternalFromGSheet() {
  const defaultUrl = "https://docs.google.com/spreadsheets/d/11-9VbXcrTBz2NH0uwJKnA1hDLRef_T6kQv17OCnWROg/edit?gid=1527588431#gid=1527588431";
  const url = prompt("Masukkan URL Google Sheet daftar produk/spesifikasi:", defaultUrl);
  if (!url) return;
  try {
    showToast("Mengimpor data dari Google Sheet...", "info");
    const res = await apiPost("/api/internal-products/import-gsheet", { sheet_url: url });
    showToast(`Berhasil! ${res.imported} produk baru ditambahkan, ${res.updated} diperbarui.`, "success");
    renderMappingPage();
  } catch (e) {
    showToast(e.message, "error");
  }
}

function openInternalProductForm(item = null) {
  const html = `
    <div class="form-grid">
      <div class="form-group"><label>Nama Produk Internal</label><input type="text" id="ipName" value="${esc(item?.name || "")}" placeholder="Contoh: ELITECH PM PRO-3" /></div>
      <div class="form-group"><label>SKU / Kode</label><input type="text" id="ipSku" value="${esc(item?.sku || "")}" /></div>
      <div class="form-group"><label>Merek</label><input type="text" id="ipBrand" value="${esc(item?.brand || "ELITECH")}" /></div>
      <div class="form-group"><label>Petakan ke Profil Pencarian</label>
        <select id="ipProfileId">
          <option value="">-- Pilih Profil --</option>
          ${STATE.profiles.map((p) => `<option value="${p.id}" ${item?.profile_id === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
        </select>
      </div>
      <div class="form-group"><label>Harga Internal (Rp)</label><input type="text" inputmode="numeric" class="idr-input" id="ipPrice" value="${formatDots(item?.price)}" placeholder="Contoh: 34.000.000" /></div>
      <div class="form-group"><label>TKDN (%)</label><input type="number" id="ipTkdn" value="${item?.tkdn ?? ""}" /></div>
    </div>
    <div class="form-group"><label>URL INAPROC (Opsional)</label><input type="text" id="ipUrl" value="${esc(item?.inaproc_url || "")}" /></div>
    <div class="form-group"><label>Catatan</label><textarea id="ipNotes" rows="2">${esc(item?.notes || "")}</textarea></div>
    <div style="display:flex;justify-content:flex-end;gap:8px;">
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button class="btn btn-primary" onclick="saveInternalProduct(${item?.id || "null"})">Simpan</button>
    </div>
  `;
  openModal(item ? "Edit Produk Internal" : "Tambah Produk Internal", html);
}

async function saveInternalProduct(id) {
  const payload = {
    name: document.getElementById("ipName").value.trim(),
    sku: document.getElementById("ipSku").value.trim(),
    brand: document.getElementById("ipBrand").value.trim() || "ELITECH",
    profile_id: document.getElementById("ipProfileId").value ? Number(document.getElementById("ipProfileId").value) : null,
    price: parseDots(document.getElementById("ipPrice").value),
    tkdn: document.getElementById("ipTkdn").value ? Number(document.getElementById("ipTkdn").value) : null,
    inaproc_url: document.getElementById("ipUrl").value.trim(),
    notes: document.getElementById("ipNotes").value.trim(),
    enabled: true,
  };
  if (!payload.name) return showToast("Nama produk wajib diisi", "error");
  if (id) await apiPut(`/api/internal-products/${id}`, payload);
  else await apiPost("/api/internal-products", payload);
  closeModal();
  showToast("Produk internal disimpan", "success");
  renderMappingPage();
}

async function deleteInternalProduct(id) {
  if (!confirm("Hapus produk internal ini?")) return;
  await apiDelete(`/api/internal-products/${id}`);
  showToast("Produk internal dihapus", "success");
  renderMappingPage();
}

// ------------------------------------------------------------------ 6. Price Analysis
async function renderPriceAnalysisPage() {
  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Simulasi Harga SPH & Pagu Tender</div>
          <div class="muted">Pilih kategori alat, lalu masukkan Harga SPH Anda dan Pagu Tender (exc PPN) untuk melihat kompetitor mana saja yang masuk pagu.</div>
        </div>
      </div>
      <div class="form-grid" style="align-items:end;">
        <div class="form-group" style="margin-bottom:0;"><label>Kategori / Profil Alat</label><select id="paProfile" title="Pilih kategori produk untuk dianalisis">${profileOptionsHtml()}</select></div>
        <div class="form-group" style="margin-bottom:0;"><label>Filter Kecocokan Spek</label><select id="paSpecFilter" title="Tentukan apakah analisis hanya menghitung produk yang spesifikasinya cocok">
          <option value="all">Semua Produk Kompetitor</option>
          <option value="matching">Hanya Spec Matching (Green)</option>
          <option value="candidates">Kandidat (Green + Yellow)</option>
        </select></div>
        <div class="form-group" style="margin-bottom:0;"><label>Harga Internal / SPH (Rp)</label><input type="text" inputmode="numeric" class="idr-input" id="paInternalOverride" placeholder="Contoh: 34.000.000" title="Masukkan harga produk internal / SPH per unit (sebelum PPN)" /></div>
        <div class="form-group" style="margin-bottom:0;"><label>Pagu per Unit exc PPN (Rp)</label><input type="text" inputmode="numeric" class="idr-input" id="paPaguPrice" placeholder="Contoh: 67.000.000" title="Masukkan Pagu per unit (sebelum PPN) dari paket tender" /></div>
        <div><button class="btn btn-primary" id="btnPaApply" title="Hitung ulang posisi harga dan status pagu">Hitung & Analisis</button></div>
      </div>
    </div>
    <div class="kpi-grid" id="paKpis"></div>
    <div class="grid-2">
      <div class="card"><div class="card-header"><div class="card-title">Distribusi Harga</div></div><div class="chart-box"><canvas id="chartPaDist"></canvas></div></div>
      <div class="card"><div class="card-header"><div class="card-title">Tren Harga Historis</div></div><div class="chart-box"><canvas id="chartPaTrend"></canvas></div></div>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">Peringkat Harga Kompetitor</div></div>
      <div id="paTable"></div>
    </div>
  `;
  const savedSph = localStorage.getItem("ci_pa_sph");
  const savedPagu = localStorage.getItem("ci_pa_pagu");
  if (savedSph) document.getElementById("paInternalOverride").value = formatDots(savedSph);
  if (savedPagu) document.getElementById("paPaguPrice").value = formatDots(savedPagu);

  const load = async () => {
    const profEl = document.getElementById("paProfile");
    if (!profEl) return;
    const prof = profEl.value;
    const sf = document.getElementById("paSpecFilter").value;
    const ov = parseDots(document.getElementById("paInternalOverride").value);
    const pagu = parseDots(document.getElementById("paPaguPrice").value);
    if (ov !== null) localStorage.setItem("ci_pa_sph", String(ov));
    else localStorage.removeItem("ci_pa_sph");
    if (pagu !== null) localStorage.setItem("ci_pa_pagu", String(pagu));
    else localStorage.removeItem("ci_pa_pagu");

    const qs = new URLSearchParams({ profile_name: prof, spec_filter: sf });
    if (ov !== null) qs.set("internal_price", ov);
    if (pagu !== null) qs.set("pagu_price", pagu);
    const d = await apiGet(`/api/analysis/prices?${qs.toString()}`);
    const kpisEl = document.getElementById("paKpis");
    const tblEl = document.getElementById("paTable");
    if (!kpisEl || !tblEl) return;
    const s = d.summary;
    kpisEl.innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Internal Price (SPH)</div><div class="kpi-value">${fmtIDR(s.internal_price)}</div><div class="kpi-sub">${esc(s.internal_source || "Belum ada baseline")}</div></div>
      <div class="kpi-card"><div class="kpi-label">Competitor Lowest</div><div class="kpi-value" style="color:var(--success)">${fmtIDR(s.min_price)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Competitor Median</div><div class="kpi-value">${fmtIDR(s.median_price)}</div><div class="kpi-sub">Avg: ${fmtIDR(s.avg_price)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Competitor Highest</div><div class="kpi-value" style="color:var(--danger)">${fmtIDR(s.max_price)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Vs Median</div><div class="kpi-value">${s.percentage_difference != null ? (s.percentage_difference > 0 ? "+" : "") + s.percentage_difference + "%" : "-"}</div><div class="kpi-sub">${esc(s.market_position)}</div></div>
      ${s.pagu_price != null ? `<div class="kpi-card"><div class="kpi-label">Pagu Unit (${fmtIDR(s.pagu_price)})</div><div class="kpi-value" style="color:${s.internal_masuk_pagu ? "var(--success)" : "var(--danger)"}">${s.internal_masuk_pagu === true ? "MASUK PAGU" : s.internal_masuk_pagu === false ? "DI ATAS PAGU" : "-"}</div><div class="kpi-sub">${s.competitors_masuk_pagu} dari ${s.count} kompetitor masuk pagu</div></div>` : ""}
    `;
    renderBarChart("chartPaDist", d.distribution.map((b) => b.label), [{ label: "Produk", data: d.distribution.map((b) => b.count), backgroundColor: "#2563EB", borderRadius: 6 }]);
    renderLineChart("chartPaTrend", d.trends.map((t) => t.date), [
      { label: "Median", data: d.trends.map((t) => t.median), borderColor: "#2563EB", tension: 0.2 },
      { label: "Minimum", data: d.trends.map((t) => t.min), borderColor: "#16A34A", tension: 0.2 },
    ]);
    const rows = d.ranking || [];
    const hasPagu = s.pagu_price != null;
    tblEl.innerHTML = rows.length
      ? `<div class="table-wrap"><table><thead><tr><th>#</th><th>Produk</th><th>Penyedia</th><th>Harga</th><th>Selisih vs Internal</th>${hasPagu ? "<th>Status Pagu</th>" : ""}<th>Spec</th></tr></thead><tbody>
          ${rows.slice(0, 100).map((r, i) => {
            const diff = s.internal_price != null ? r.price - s.internal_price : null;
            const paguBadge = hasPagu ? `<td><span class="badge ${r.pagu_status === "MASUK PAGU" ? "badge-green" : "badge-red"}">${esc(r.pagu_status)}</span></td>` : "";
            return `<tr><td>${i + 1}</td><td><a href="#" onclick="openProductModal('${esc(r.product_id)}');return false;">${esc(r.name)}</a></td>
              <td>${esc(r.seller_name)}</td><td><b>${fmtIDR(r.price)}</b></td>
              <td>${diff != null ? `<span class="badge ${diff < 0 ? "badge-red" : "badge-green"}">${fmtIDR(diff)}</span>` : "-"}</td>
              ${paguBadge}
              <td>${specBadge(r)}</td></tr>`;
          }).join("")}
        </tbody></table></div>`
      : `<div class="empty-state">Tidak ada data harga untuk filter ini.</div>`;
  };
  document.getElementById("btnPaApply").addEventListener("click", load);
  document.getElementById("paProfile").addEventListener("change", load);
  document.getElementById("paSpecFilter").addEventListener("change", load);
  await load();
}

// ------------------------------------------------------------------ 7. Specification Analysis
async function renderSpecAnalysisPage() {
  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="card" style="padding:14px 20px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <select id="saProfile" style="width:260px;">${profileOptionsHtml()}</select>
        <span class="muted">Klik nama produk untuk melihat spesifikasi lengkap INAPROC, lalu klik <b>Match</b> atau <b>Not Match</b> untuk verifikasi manual.</span>
      </div>
    </div>
    <div class="kpi-grid" id="saKpis"></div>
    <div class="card">
      <div class="card-header"><div class="card-title">Matriks Perbandingan & Verifikasi Spesifikasi</div></div>
      <div id="saTable"></div>
    </div>
  `;
  const load = async () => {
    const profEl = document.getElementById("saProfile");
    if (!profEl) return;
    const prof = profEl.value;
    const d = await apiGet(`/api/analysis/specifications?profile_name=${encodeURIComponent(prof)}`);
    const kpisEl = document.getElementById("saKpis");
    const tblEl = document.getElementById("saTable");
    if (!kpisEl || !tblEl) return;
    const c = d.counts || { MATCH: 0, NEEDS_VERIFICATION: 0, NOT_MATCH: 0, UNFILTERED: 0 };
    kpisEl.innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Matching</div><div class="kpi-value" style="color:var(--success)">${c.MATCH}</div></div>
      <div class="kpi-card"><div class="kpi-label">Needs Verification</div><div class="kpi-value" style="color:var(--warning)">${c.NEEDS_VERIFICATION}</div></div>
      <div class="kpi-card"><div class="kpi-label">Not Matching</div><div class="kpi-value" style="color:var(--danger)">${c.NOT_MATCH}</div></div>
      <div class="kpi-card"><div class="kpi-label">Unfiltered</div><div class="kpi-value">${c.UNFILTERED}</div></div>
    `;
    tblEl.innerHTML = (d.items || []).length
      ? `<div class="table-wrap"><table><thead><tr><th>Produk</th><th>Penyedia</th><th>Status</th><th>Rincian Spek</th><th>Bukti</th><th>Verifikasi Manual</th></tr></thead><tbody>
          ${d.items.slice(0, 100).map((r) => `<tr>
            <td><a href="#" onclick="openProductModal('${esc(r.product_id)}');return false;"><b>${esc(r.name)}</b></a><div class="muted">${esc(r.profile_name)}</div></td>
            <td>${esc(r.seller_name)}</td>
            <td>${specBadge(r)}</td>
            <td>${esc(r.spec_details || "-")}</td>
            <td class="muted">${esc((r.spec_evidence || "-").slice(0, 100))}</td>
            <td style="white-space:nowrap;">
              <button class="btn btn-outline btn-sm" onclick="verifyProductSpec('${esc(r.product_id)}','MATCH')">Match</button>
              <button class="btn btn-outline btn-sm" onclick="verifyProductSpec('${esc(r.product_id)}','NOT_MATCH')">Not Match</button>
            </td>
          </tr>`).join("")}
        </tbody></table></div>`
      : `<div class="empty-state">Belum ada data spesifikasi.</div>`;
  };
  document.getElementById("saProfile").addEventListener("change", load);
  await load();
}

// ------------------------------------------------------------------ 8. Market Overview
async function renderMarketOverviewPage() {
  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="card" style="padding:14px 20px;">
      <select id="moProfile" style="width:260px;">${profileOptionsHtml()}</select>
    </div>
    <div class="grid-2">
      <div class="card"><div class="card-header"><div class="card-title">Produk & Kompetitor per Kategori</div></div><div class="chart-box"><canvas id="chartMoCat"></canvas></div></div>
      <div class="card"><div class="card-header"><div class="card-title">Distribusi Wilayah (Provinsi)</div></div><div class="chart-box"><canvas id="chartMoReg"></canvas></div></div>
    </div>
    <div class="grid-2">
      <div class="card"><div class="card-header"><div class="card-title">Merek Paling Banyak Terdaftar</div></div><div class="chart-box"><canvas id="chartMoBrand"></canvas></div></div>
      <div class="card"><div class="card-header"><div class="card-title">Penyedia Baru Ditemukan</div></div><div id="moNewProv"></div></div>
    </div>
  `;
  const load = async () => {
    const prof = document.getElementById("moProfile").value;
    const d = await apiGet(`/api/analysis/market?profile_name=${encodeURIComponent(prof)}`);
    renderBarChart("chartMoCat", d.by_category.slice(0, 10).map((x) => x.category), [
      { label: "Produk", data: d.by_category.slice(0, 10).map((x) => x.product_count), backgroundColor: "#2563EB", borderRadius: 6 },
      { label: "Kompetitor", data: d.by_category.slice(0, 10).map((x) => x.competitor_count), backgroundColor: "#F59E0B", borderRadius: 6 },
    ]);
    renderBarChart("chartMoReg", d.by_region.slice(0, 10).map((x) => x.province), [{ label: "Produk", data: d.by_region.slice(0, 10).map((x) => x.product_count), backgroundColor: "#16A34A", borderRadius: 6 }], true);
    renderBarChart("chartMoBrand", d.by_brand.slice(0, 10).map((x) => x.brand), [{ label: "Listing", data: d.by_brand.slice(0, 10).map((x) => x.product_count), backgroundColor: "#6366F1", borderRadius: 6 }], true);
    document.getElementById("moNewProv").innerHTML = d.new_providers.length
      ? `<table><thead><tr><th>Penyedia</th><th>Provinsi</th><th>Ditemukan</th></tr></thead><tbody>
          ${d.new_providers.map((p) => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.province || "-")}</td><td>${fmtDate(p.first_discovered_at)}</td></tr>`).join("")}
        </tbody></table>`
      : `<div class="empty-state">Belum ada penyedia baru.</div>`;
  };
  document.getElementById("moProfile").addEventListener("change", load);
  await load();
}

// ------------------------------------------------------------------ 9. Search History
async function renderSearchHistoryPage() {
  const res = await apiGet("/api/search-history");
  const items = res.items || [];
  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">Riwayat Sesi Pencarian</div></div>
      ${items.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Tanggal</th><th>Mode</th><th>Profil / Keyword</th><th>Halaman</th><th>Produk</th><th>Durasi</th><th>Status</th><th>Aksi</th></tr></thead>
        <tbody>
          ${items.map((s) => {
            const dur = s.status === "running" && s.started_at
              ? Math.max(0, Math.round((Date.now() - new Date(s.started_at).getTime()) / 1000)) + "s (berjalan)"
              : (s.duration_seconds || 0) + "s";
            const canCancel = s.status === "running" || s.status === "queued";
            return `<tr>
            <td>${fmtDate(s.started_at)}</td>
            <td>${esc(s.mode)}</td>
            <td><b>${esc(s.profile_name)}</b>${s.stage && canCancel ? `<div class="muted">${esc(s.stage)}</div>` : ""}${s.error_message ? `<div class="muted" style="color:var(--danger)">${esc(s.error_message)}</div>` : ""}</td>
            <td>${s.pages_processed}</td>
            <td>${s.products_collected}</td>
            <td>${dur}</td>
            <td><span class="badge ${s.status === "completed" ? "badge-green" : s.status === "failed" ? "badge-red" : "badge-blue"}">${esc(s.status)}</span></td>
            <td style="white-space:nowrap;">
              ${canCancel ? `<button class="btn btn-danger btn-sm" onclick="cancelHistorySession('${esc(s.id)}')">Batalkan</button>` : ""}
              <button class="btn btn-outline btn-sm" onclick="reopenSession('${esc(s.id)}')">Buka Hasil</button>
              <button class="btn btn-outline btn-sm" onclick="downloadExport('xlsx', null, '${esc(s.id)}')">Excel</button>
              <button class="btn btn-danger btn-sm" onclick="deleteSession('${esc(s.id)}')">Hapus</button>
            </td>
          </tr>`;
          }).join("")}
        </tbody>
      </table></div>` : `<div class="empty-state">Belum ada riwayat pencarian.</div>`}
    </div>
  `;
}

function reopenSession(sessionId) {
  STATE.searchState.session_id = sessionId;
  STATE.searchState.page = 1;
  navigateTo("search");
}

async function cancelHistorySession(id) {
  if (!confirm("Batalkan proses pencarian yang sedang berjalan? Data profil yang sudah selesai tetap tersimpan.")) return;
  try {
    await apiPost(`/api/search/${id}/cancel`);
    showToast("Permintaan pembatalan dikirim", "info");
    setTimeout(renderSearchHistoryPage, 1000);
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function deleteSession(id) {
  if (!confirm("Hapus riwayat sesi ini?")) return;
  await apiDelete(`/api/search-history/${id}`);
  showToast("Sesi dihapus", "success");
  renderSearchHistoryPage();
}

// ------------------------------------------------------------------ 10. Data Snapshots
async function renderSnapshotsPage() {
  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="card" style="padding:14px 20px;">
      <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
        <select id="snProfile" style="width:240px;">${profileOptionsHtml()}</select>
        <select id="snOld" style="width:160px;"></select>
        <span>vs</span>
        <select id="snNew" style="width:160px;"></select>
        <button class="btn btn-primary btn-sm" id="btnSnCompare">Bandingkan</button>
      </div>
    </div>
    <div class="grid-2">
      <div class="card"><div class="card-header"><div class="card-title">Perubahan Harga</div></div><div id="snPriceChanges"></div></div>
      <div class="card"><div class="card-header"><div class="card-title">Produk Baru Ditemukan</div></div><div id="snNewProds"></div></div>
    </div>
    <div class="card"><div class="card-header"><div class="card-title">Produk Tidak Terlihat di Snapshot Terbaru</div><div class="muted">Catatan: Produk yang tidak muncul belum tentu dihapus permanen oleh penjual.</div></div><div id="snMissing"></div></div>
  `;

  const load = async (dOld = "", dNew = "") => {
    const prof = document.getElementById("snProfile").value;
    const qs = new URLSearchParams({ profile_name: prof });
    if (dOld) qs.set("date_old", dOld);
    if (dNew) qs.set("date_new", dNew);
    const d = await apiGet(`/api/snapshots?${qs.toString()}`);

    const dates = d.available_dates || [];
    const optHtml = dates.map((dt) => `<option value="${dt}">${dt}</option>`).join("");
    const selOld = document.getElementById("snOld");
    const selNew = document.getElementById("snNew");
    if (!selOld.innerHTML || dOld === "") {
      selOld.innerHTML = optHtml;
      selNew.innerHTML = optHtml;
      if (d.date_old) selOld.value = d.date_old;
      if (d.date_new) selNew.value = d.date_new;
    }

    document.getElementById("snPriceChanges").innerHTML = d.price_changes.length
      ? `<table><thead><tr><th>Produk</th><th>Lama</th><th>Baru</th><th>Perubahan</th></tr></thead><tbody>
          ${d.price_changes.map((x) => `<tr><td>${esc(x.product_name)}</td><td>${fmtIDR(x.price_old)}</td><td>${fmtIDR(x.price_new)}</td>
          <td><span class="badge ${x.diff > 0 ? "badge-red" : "badge-green"}">${x.pct_change > 0 ? "+" : ""}${x.pct_change}%</span></td></tr>`).join("")}
        </tbody></table>`
      : `<div class="empty-state">Tidak ada perubahan harga antar snapshot yang dipilih.</div>`;

    document.getElementById("snNewProds").innerHTML = d.new_products.length
      ? `<table><thead><tr><th>Produk</th><th>Penyedia</th><th>Harga</th></tr></thead><tbody>
          ${d.new_products.slice(0, 30).map((x) => `<tr><td>${esc(x.product_name)}</td><td>${esc(x.seller_name)}</td><td>${fmtIDR(x.price)}</td></tr>`).join("")}
        </tbody></table>`
      : `<div class="empty-state">Tidak ada produk baru.</div>`;

    document.getElementById("snMissing").innerHTML = d.missing_products.length
      ? `<table><thead><tr><th>Produk</th><th>Penyedia</th><th>Harga Terakhir</th></tr></thead><tbody>
          ${d.missing_products.slice(0, 30).map((x) => `<tr><td>${esc(x.product_name)}</td><td>${esc(x.seller_name)}</td><td>${fmtIDR(x.price)}</td></tr>`).join("")}
        </tbody></table>`
      : `<div class="empty-state">Tidak ada produk hilang.</div>`;
  };

  document.getElementById("btnSnCompare").addEventListener("click", () => {
    load(document.getElementById("snOld").value, document.getElementById("snNew").value);
  });
  document.getElementById("snProfile").addEventListener("change", () => load("", ""));
  await load();
}

// ------------------------------------------------------------------ 11. Product Configuration Editor
let _CFG_SELECTED_ID = null;

async function renderProductConfigPage() {
  await refreshProfiles();
  if (!_CFG_SELECTED_ID && STATE.profiles.length) _CFG_SELECTED_ID = STATE.profiles[0].id;
  const current = STATE.profiles.find((p) => p.id === _CFG_SELECTED_ID) || null;

  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="grid-2" style="grid-template-columns: 280px 1fr;">
      <div class="card">
        <div class="card-header">
          <div class="card-title">Profil Produk</div>
          <button class="btn btn-primary btn-sm" onclick="createNewProfilePrompt()">+ Baru</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:4px;max-height:600px;overflow-y:auto;">
          ${STATE.profiles.map((p) => `
            <a class="nav-item ${p.id === _CFG_SELECTED_ID ? "active" : ""}" onclick="selectConfigProfile(${p.id})">
              ${esc(p.name)} ${!p.enabled ? '<span class="badge badge-gray">Off</span>' : ""}
            </a>
          `).join("")}
        </div>
      </div>

      <div class="card" id="cfgEditorCard">
        ${current ? renderConfigEditorHtml(current) : `<div class="empty-state">Pilih atau buat profil baru.</div>`}
      </div>
    </div>
  `;
}

function renderConfigEditorHtml(p) {
  const specs = p.specs || [];
  return `
    <div class="card-header">
      <div><div class="card-title">${esc(p.name)}</div><div class="muted">Slug: ${esc(p.slug)}</div></div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-outline btn-sm" onclick="duplicateConfigProfile(${p.id})">Duplikat</button>
        <button class="btn btn-danger btn-sm" onclick="deleteConfigProfile(${p.id})">Hapus</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn active" onclick="switchCfgTab('basic', this)">Basic Settings</button>
      <button class="tab-btn" onclick="switchCfgTab('inter', this)">Intermediate Settings</button>
      <button class="tab-btn" onclick="switchCfgTab('specs', this)">Specification Builder</button>
    </div>

    <div id="cfgTabBasic">
      <div class="form-grid">
        <div class="form-group"><label>Nama Produk / Profil</label><input type="text" id="cfgName" value="${esc(p.name)}" /></div>
        <div class="form-group"><label>Kategori</label><input type="text" id="cfgCategory" value="${esc(p.category || "Medical Equipment")}" /></div>
        <div class="form-group"><label>Harga Minimum (Rp)</label><input type="text" inputmode="numeric" class="idr-input" id="cfgMinPrice" value="${formatDots(p.min_price)}" /></div>
        <div class="form-group"><label>Harga Maksimum (Rp)</label><input type="text" inputmode="numeric" class="idr-input" id="cfgMaxPrice" value="${formatDots(p.max_price)}" /></div>
      </div>
      <div class="form-group"><label>Kata Kunci Pencarian (pisahkan dengan koma)</label>
        <textarea id="cfgKeywords" rows="2">${esc((p.keywords || []).join(", "))}</textarea>
      </div>
      <div class="form-group">
        <label><input type="checkbox" id="cfgEnabled" ${p.enabled ? "checked" : ""} style="width:auto;margin-right:6px;" /> Aktifkan Profil Ini</label>
      </div>
    </div>

    <div id="cfgTabInter" class="hidden">
      <div class="form-group"><label>Kata Wajib di Nama Produk (Include Any — pisahkan koma)</label>
        <textarea id="cfgInclude" rows="2">${esc((p.name_include_any || []).join(", "))}</textarea>
      </div>
      <div class="form-group"><label>Kata Pengecualian (Exclude — pisahkan koma)</label>
        <textarea id="cfgExclude" rows="3">${esc((p.name_exclude || []).join(", "))}</textarea>
      </div>
    </div>

    <div id="cfgTabSpecs" class="hidden">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <span class="muted">Tambahkan aturan spesifikasi untuk menyaring produk secara otomatis.</span>
        <button class="btn btn-outline btn-sm" onclick="addSpecRow()">+ Tambah Spesifikasi</button>
      </div>
      <div id="specBuilderRows">
        ${specs.map((s, idx) => renderSpecRowHtml(s, idx)).join("")}
      </div>
    </div>

    <details class="advanced-box" style="margin-top:16px;">
      <summary>Advanced Settings & JSON Preview</summary>
      <div class="form-group" style="margin-top:10px;">
        <label>Struktur JSON (Otomatis dibuat dari form)</label>
        <textarea rows="8" readonly style="font-family:monospace;font-size:12px;">${esc(JSON.stringify(p, null, 2))}</textarea>
      </div>
    </details>

    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px;">
      <button class="btn btn-primary" onclick="saveConfigProfile(${p.id})">Simpan Konfigurasi</button>
    </div>
  `;
}

function renderSpecRowHtml(s = {}, idx = 0) {
  const op = s.op || s.operator || ">=";
  const dt = s.data_type || s.type || "number";
  const val = s.value ?? s.target_value ?? "";
  return `
    <div class="card spec-row" style="padding:12px;margin-bottom:10px;background:#F8FAFC;">
      <div class="form-grid">
        <div class="form-group"><label>Nama Spesifikasi</label><input type="text" class="sp-label" value="${esc(s.label || s.name || "")}" placeholder="Display >=15 inch" /></div>
        <div class="form-group"><label>Tipe Data</label>
          <select class="sp-type">
            <option value="number" ${dt === "number" ? "selected" : ""}>Number</option>
            <option value="text" ${dt === "text" ? "selected" : ""}>Text</option>
            <option value="boolean" ${dt === "boolean" ? "selected" : ""}>Boolean</option>
            <option value="select" ${dt === "select" ? "selected" : ""}>Select</option>
          </select>
        </div>
        <div class="form-group"><label>Unit</label><input type="text" class="sp-unit" value="${esc(s.unit || "")}" placeholder="inch, channel, liter" /></div>
        <div class="form-group"><label>Operator</label>
          <select class="sp-op">
            <option value=">=" ${op === ">=" ? "selected" : ""}>Greater than or equal (>=)</option>
            <option value=">" ${op === ">" ? "selected" : ""}>Greater than (>)</option>
            <option value="==" ${op === "==" ? "selected" : ""}>Equals (==)</option>
            <option value="!=" ${op === "!=" ? "selected" : ""}>Not equals (!=)</option>
            <option value="<=" ${op === "<=" ? "selected" : ""}>Less than or equal (<=)</option>
            <option value="<" ${op === "<" ? "selected" : ""}>Less than (<)</option>
            <option value="contains" ${op === "contains" ? "selected" : ""}>Contains</option>
            <option value="not_contains" ${op === "not_contains" ? "selected" : ""}>Does not contain</option>
          </select>
        </div>
        <div class="form-group"><label>Nilai Target</label><input type="text" class="sp-val" value="${esc(val)}" placeholder="15" /></div>
        <div class="form-group"><label>Advanced Keyword Rule (Regex Opsional)</label><input type="text" class="sp-pattern" value="${esc(s.pattern || "")}" placeholder="Otomatis jika kosong" /></div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <label><input type="checkbox" class="sp-req" ${s.wajib || s.required ? "checked" : ""} style="width:auto;margin-right:6px;" /> Wajib Ada</label>
        <button class="btn btn-danger btn-sm" onclick="this.closest('.spec-row').remove()">Hapus Aturan</button>
      </div>
    </div>
  `;
}

function addSpecRow() {
  document.getElementById("specBuilderRows").insertAdjacentHTML("beforeend", renderSpecRowHtml({}, Date.now()));
}

function switchCfgTab(tab, btn) {
  btn.parentElement.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  document.getElementById("cfgTabBasic").classList.toggle("hidden", tab !== "basic");
  document.getElementById("cfgTabInter").classList.toggle("hidden", tab !== "inter");
  document.getElementById("cfgTabSpecs").classList.toggle("hidden", tab !== "specs");
}

function selectConfigProfile(id) {
  _CFG_SELECTED_ID = id;
  renderProductConfigPage();
}

async function createNewProfilePrompt() {
  const name = prompt("Masukkan nama profil produk baru (contoh: Ventilator ICU):");
  if (!name || !name.trim()) return;
  const res = await apiPost("/api/profiles", { name: name.trim(), keywords: [name.trim().toLowerCase()], enabled: true });
  _CFG_SELECTED_ID = res.id;
  showToast("Profil baru dibuat", "success");
  renderProductConfigPage();
}

async function saveConfigProfile(id) {
  const splitCsv = (v) => v.split(",").map((x) => x.trim()).filter(Boolean);
  const specs = Array.from(document.querySelectorAll("#specBuilderRows .spec-row")).map((row) => ({
    label: row.querySelector(".sp-label").value.trim(),
    data_type: row.querySelector(".sp-type").value,
    unit: row.querySelector(".sp-unit").value.trim(),
    operator: row.querySelector(".sp-op").value,
    target_value: row.querySelector(".sp-val").value.trim(),
    pattern: row.querySelector(".sp-pattern").value.trim(),
    required: row.querySelector(".sp-req").checked,
  })).filter((s) => s.label);

  const payload = {
    name: document.getElementById("cfgName").value.trim(),
    category: document.getElementById("cfgCategory").value.trim(),
    enabled: document.getElementById("cfgEnabled").checked,
    min_price: parseDots(document.getElementById("cfgMinPrice").value),
    max_price: parseDots(document.getElementById("cfgMaxPrice").value),
    keywords: splitCsv(document.getElementById("cfgKeywords").value),
    name_include_any: splitCsv(document.getElementById("cfgInclude").value),
    name_exclude: splitCsv(document.getElementById("cfgExclude").value),
    specs,
  };
  await apiPut(`/api/profiles/${id}`, payload);
  showToast("Konfigurasi disimpan & disinkronkan ke config.json", "success");
  renderProductConfigPage();
}

async function duplicateConfigProfile(id) {
  const res = await apiPost(`/api/profiles/${id}/duplicate`);
  _CFG_SELECTED_ID = res.id;
  showToast("Profil diduplikasi", "success");
  renderProductConfigPage();
}

async function deleteConfigProfile(id) {
  if (!confirm("Yakin ingin menghapus profil ini?")) return;
  await apiDelete(`/api/profiles/${id}`);
  _CFG_SELECTED_ID = null;
  showToast("Profil dihapus", "success");
  renderProductConfigPage();
}

// ------------------------------------------------------------------ 12. General Settings
async function renderGeneralSettingsPage() {
  const s = await apiGet("/api/settings");
  const [curH, curM] = (s.scheduler_time || "07:00").split(":");
  const hourOpts = Array.from({ length: 24 }, (_, i) => {
    const hh = String(i).padStart(2, "0");
    return `<option value="${hh}" ${hh === curH ? "selected" : ""}>${hh}</option>`;
  }).join("");
  const minOpts = Array.from({ length: 12 }, (_, i) => {
    const mm = String(i * 5).padStart(2, "0");
    return `<option value="${mm}" ${mm === curM ? "selected" : ""}>${mm}</option>`;
  }).join("");

  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">Jadwal Pengambilan Data Otomatis (Daily Auto-Scrape)</div></div>
      <div class="form-grid">
        <div class="form-group">
          <label title="Jika aktif, aplikasi akan otomatis melakukan scraping sekali sehari pada jam yang ditentukan"><input type="checkbox" id="setSchedEnabled" ${s.scheduler_enabled ? "checked" : ""} style="width:auto;margin-right:6px;" /> Aktifkan Pengambilan Data Otomatis</label>
          <span class="muted">Selama aplikasi berjalan, sistem mengambil data kompetitor sesuai interval hari (slider di bawah) pada jam yang ditentukan. Matikan centang ini untuk menghentikan semua pengambilan otomatis.</span>
        </div>
        <div class="form-group">
          <label title="Jam eksekusi harian dalam format 24 jam (00:00 - 23:55)">Jam Eksekusi Harian (Format 24 Jam)</label>
          <div style="display:flex;gap:8px;align-items:center;">
            <select id="setSchedHour" style="width:90px;" onchange="updateSchedNext()">${hourOpts}</select>
            <span>:</span>
            <select id="setSchedMin" style="width:90px;" onchange="updateSchedNext()">${minOpts}</select>
            <span class="muted">WIB (24h)</span>
          </div>
        </div>
        <div class="form-group"><label>Terakhir Dijalankan</label><input type="text" readonly value="${esc(s.scheduler_last_run || "Belum pernah")}" /></div>
      </div>
      <div class="form-group" style="margin-top:10px;">
        <label title="Seberapa sering data kompetitor diambil otomatis. 1 = setiap hari, 30 = sebulan sekali.">Update Data Setiap: <b id="setSchedIntervalLabel">${schedIntervalLabel(Number(s.scheduler_interval_days) || 1)}</b></label>
        <div style="display:flex;gap:12px;align-items:center;">
          <span class="muted">1</span>
          <input type="range" id="setSchedInterval" min="1" max="30" step="1" value="${Number(s.scheduler_interval_days) || 1}" data-last="${esc(s.scheduler_last_run || "")}" oninput="updateSchedNext()" style="flex:1;max-width:420px;padding:0;" />
          <span class="muted">30 hari</span>
        </div>
        <span class="muted" id="setSchedNext">${schedNextText(Number(s.scheduler_interval_days) || 1, s.scheduler_last_run || "", curH, curM)}</span>
      </div>
      <div class="form-group" style="margin-top:6px;">
        <label title="Setelah sync harian selesai, hasil snapshot otomatis dikirim ke Google Sheets Anda"><input type="checkbox" id="setSchedAutoSheets" ${s.scheduler_auto_sheets ? "checked" : ""} style="width:auto;margin-right:6px;" /> Otomatis Kirim ke Google Sheets setelah Sync Otomatis selesai</label>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">Pengaturan Pencarian & Data</div></div>
      <div class="form-grid">
        <div class="form-group"><label>Number of Search Pages (Default)</label><input type="number" id="setMaxPages" value="${s.max_pages ?? 6}" /></div>
        <div class="form-group"><label>Reuse Recently Collected Data (Hari)</label><input type="number" id="setDetailAge" value="${s.detail_max_age_days ?? 7}" /></div>
        <div class="form-group"><label title="Tombol Search Competitors memakai data tersimpan jika datanya lebih baru dari jumlah hari ini. Isi 0 agar selalu mencari di INAPROC.">Pakai Data Tersimpan Jika Lebih Baru Dari (Hari)</label><input type="number" min="0" id="setSearchCacheDays" value="${s.search_cache_days ?? 5}" /></div>
        <div class="form-group"><label title="Penyedia tanpa merek umumnya distributor. Jika aktif, scraping (manual maupun otomatis) melewati produk tanpa merek dan lebih cepat. Produk Elitech tetap diambil.">Ambil Hanya Produk Bermerek</label>
          <select id="setOnlyBranded">
            <option value="false" ${!s.scrape_only_branded ? "selected" : ""}>Tidak (ambil semua produk)</option>
            <option value="true" ${s.scrape_only_branded ? "selected" : ""}>Ya (lewati produk tanpa merek)</option>
          </select>
        </div>
        <div class="form-group"><label>Username Internal (Elitech)</label><input type="text" id="setElitechUser" value="${esc(s.elitech_username || "")}" /></div>
        <div class="form-group"><label>Ambil Halaman Detail Produk</label>
          <select id="setFetchDetail">
            <option value="true" ${s.fetch_detail ? "selected" : ""}>Ya (Direkomendasikan)</option>
            <option value="false" ${!s.fetch_detail ? "selected" : ""}>Tidak (Lebih Cepat)</option>
          </select>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">Google Sheets Integration & Backup</div></div>
      <div class="form-grid">
        <div class="form-group"><label>Google Apps Script Web App URL</label><input type="text" id="setWebappUrl" value="${esc(s.webapp_url || "")}" /></div>
        <div class="form-group">
          <label>Token Sinkronisasi (KOMPETITOR_TOKEN) ${s.has_sheets_token ? '<span class="badge badge-green">✓ Token Tersimpan</span>' : '<span class="badge badge-yellow">Belum Diisi</span>'}</label>
          <input type="password" id="gsTokenInput" placeholder="${s.has_sheets_token ? "Token sudah tersimpan (kosongkan jika tidak ingin mengubah)" : "Masukkan TOKEN dari Apps Script"}" />
        </div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px;">
        <button class="btn btn-outline btn-sm" onclick="syncGoogleSheetsNow()" title="Kirim hasil snapshot terbaru ke Google Spreadsheet sekarang">Kirim Snapshot ke Google Sheets</button>
        <a class="btn btn-outline btn-sm" href="/api/backup" download title="Unduh salinan file database SQLite sebagai cadangan">Download Backup Database (.db)</a>
      </div>
    </div>

    <div style="display:flex;justify-content:flex-end;">
      <button class="btn btn-primary" onclick="saveGeneralSettings()">Simpan General Settings</button>
    </div>
  `;
}

function schedIntervalLabel(n) {
  return n <= 1 ? "setiap hari" : `setiap ${n} hari`;
}

function schedNextText(n, last, hh, mm) {
  const hm = `${hh}:${mm}`;
  if (!last) return `Belum pernah berjalan. Akan jalan pada ${hm}, atau begitu aplikasi menyala setelah jam itu.`;
  const d = new Date(String(last).slice(0, 10) + "T00:00:00");
  d.setDate(d.getDate() + n);
  const f = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  if (f(d) <= f(new Date())) return `Jadwal berikutnya: hari ini pukul ${hm} (atau segera setelah aplikasi menyala jika jamnya sudah lewat).`;
  return `Jadwal berikutnya: ${f(d)} pukul ${hm}. Aplikasi harus sedang berjalan pada waktu itu.`;
}

function updateSchedNext() {
  const el = document.getElementById("setSchedInterval");
  if (!el) return;
  const n = Number(el.value) || 1;
  document.getElementById("setSchedIntervalLabel").textContent = schedIntervalLabel(n);
  document.getElementById("setSchedNext").textContent = schedNextText(
    n, el.dataset.last || "", document.getElementById("setSchedHour").value, document.getElementById("setSchedMin").value);
}

async function saveGeneralSettings() {
  const hh = document.getElementById("setSchedHour").value;
  const mm = document.getElementById("setSchedMin").value;
  const payload = {
    scheduler_enabled: document.getElementById("setSchedEnabled").checked,
    scheduler_time: `${hh}:${mm}`,
    scheduler_auto_sheets: document.getElementById("setSchedAutoSheets").checked,
    scheduler_interval_days: Math.max(1, Math.min(30, Number(document.getElementById("setSchedInterval").value) || 1)),
    max_pages: Number(document.getElementById("setMaxPages").value || 6),
    detail_max_age_days: Number(document.getElementById("setDetailAge").value || 7),
    search_cache_days: Math.max(0, Number(document.getElementById("setSearchCacheDays").value || 0)),
    scrape_only_branded: document.getElementById("setOnlyBranded").value === "true",
    elitech_username: document.getElementById("setElitechUser").value.trim(),
    fetch_detail: document.getElementById("setFetchDetail").value === "true",
    webapp_url: document.getElementById("setWebappUrl").value.trim(),
  };
  const tok = document.getElementById("gsTokenInput").value.trim();
  if (tok) payload.google_sheets_token = tok;
  await apiPut("/api/settings", payload);
  await refreshSchedulerPill();
  showToast("General Settings disimpan", "success");
  renderGeneralSettingsPage();
}

async function syncGoogleSheetsNow() {
  const token = document.getElementById("gsTokenInput").value.trim() || null;
  try {
    await apiPost("/api/export/google-sheets", { token });
    showToast("Data berhasil dikirim ke Google Sheets!", "success");
  } catch (e) {
    showToast(e.message, "error");
  }
}

// ------------------------------------------------------------------ 13. Advanced Settings
async function renderAdvancedSettingsPage() {
  const s = await apiGet("/api/settings");
  const logsRes = await apiGet("/api/logs?limit=40");
  const main = document.getElementById("mainContent");
  main.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">Playwright & Request Configuration</div></div>
      <div class="form-grid">
        <div class="form-group"><label>Browser Channel</label>
          <select id="advChannel">
            <option value="chrome" ${s.browser_channel === "chrome" ? "selected" : ""}>Google Chrome (Terinstal)</option>
            <option value="" ${!s.browser_channel ? "selected" : ""}>Chromium Bawaan Playwright</option>
          </select>
        </div>
        <div class="form-group"><label>Headless Mode</label>
          <select id="advHeadless">
            <option value="false" ${!s.headless ? "selected" : ""}>Tampilkan Browser (Direkomendasikan)</option>
            <option value="true" ${s.headless ? "selected" : ""}>Headless (Tanpa Jendela)</option>
          </select>
        </div>
        <div class="form-group"><label>Request Delay Min (detik)</label><input type="number" step="0.1" id="advDelayMin" value="${s.request_delay_min ?? 0.8}" /></div>
        <div class="form-group"><label>Request Delay Max (detik)</label><input type="number" step="0.1" id="advDelayMax" value="${s.request_delay_max ?? 1.6}" /></div>
        <div class="form-group"><label>Request Timeout (detik)</label><input type="number" id="advTimeout" value="${s.request_timeout ?? 30}" /></div>
        <div class="form-group"><label>Retry Count</label><input type="number" id="advRetry" value="${s.retry_count ?? 3}" /></div>
      </div>
      <div style="display:flex;justify-content:flex-end;">
        <button class="btn btn-primary" onclick="saveAdvancedSettings()">Simpan Advanced Settings</button>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">System & Scraping Logs</div></div>
      <div class="table-wrap" style="max-height:360px;overflow-y:auto;">
        <table><thead><tr><th>Waktu</th><th>Level</th><th>Pesan</th></tr></thead><tbody>
          ${(logsRes.items || []).map((l) => `<tr><td style="white-space:nowrap;">${fmtDate(l.created_at)}</td>
          <td><span class="badge ${l.level === "ERROR" ? "badge-red" : l.level === "WARNING" ? "badge-yellow" : "badge-gray"}">${esc(l.level)}</span></td>
          <td>${esc(l.message)}</td></tr>`).join("")}
        </tbody></table>
      </div>
    </div>
  `;
}

async function saveAdvancedSettings() {
  await apiPut("/api/settings", {
    browser_channel: document.getElementById("advChannel").value,
    headless: document.getElementById("advHeadless").value === "true",
    request_delay_min: Number(document.getElementById("advDelayMin").value || 0.8),
    request_delay_max: Number(document.getElementById("advDelayMax").value || 1.6),
    request_timeout: Number(document.getElementById("advTimeout").value || 30),
    retry_count: Number(document.getElementById("advRetry").value || 3),
  });
  showToast("Advanced Settings disimpan", "success");
}
