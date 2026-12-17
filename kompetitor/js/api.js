/* API client, formatters, modal, and toast helpers */

async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try {
      const data = await res.json();
      msg = data.detail || data.message || msg;
    } catch (_) {}
    throw new Error(msg);
  }
  return res.json();
}

const apiGet = (url) => apiRequest(url);
const apiPost = (url, body) => apiRequest(url, { method: "POST", body: JSON.stringify(body || {}) });
const apiPut = (url, body) => apiRequest(url, { method: "PUT", body: JSON.stringify(body || {}) });
const apiDelete = (url) => apiRequest(url, { method: "DELETE" });

function showToast(msg, type = "info") {
  const box = document.getElementById("toastContainer");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function openModal(title, htmlContent) {
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalBody").innerHTML = htmlContent;
  document.getElementById("modalBackdrop").classList.remove("hidden");
}

function closeModal() {
  document.getElementById("modalBackdrop").classList.add("hidden");
}

function fmtIDR(v) {
  if (v === null || v === undefined || v === "") return "-";
  const num = Number(v);
  if (Number.isNaN(num)) return "-";
  return "Rp " + Math.round(num).toLocaleString("id-ID");
}

function formatDots(v) {
  const digits = String(v ?? "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function parseDots(v) {
  const digits = String(v ?? "").replace(/\D/g, "");
  return digits ? Number(digits) : null;
}

document.addEventListener("input", (e) => {
  if (e.target && e.target.classList && e.target.classList.contains("idr-input")) {
    const raw = e.target.value;
    const formatted = formatDots(raw);
    if (raw !== formatted) e.target.value = formatted;
  }
});

function fmtDate(s) {
  if (!s) return "-";
  return String(s).replace("T", " ").slice(0, 16);
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function specBadge(row) {
  const st = (row.manual_spec_status || row.spec_status || "").toUpperCase();
  if (st === "SESUAI" || st === "MATCH") {
    return `<span class="badge badge-green">Matching</span>`;
  }
  if (st === "PERLU_CEK" || st === "NEEDS_VERIFICATION") {
    return `<span class="badge badge-yellow">Needs Verification</span>`;
  }
  if (st === "TIDAK_SESUAI" || st === "NOT_MATCH") {
    return `<span class="badge badge-red">Not Matching</span>`;
  }
  return `<span class="badge badge-gray">Unfiltered</span>`;
}

async function downloadExport(format, profileName = null, sessionId = null) {
  try {
    const res = await fetch("/api/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format, profile_name: profileName || null, session_id: sessionId || null }),
    });
    if (!res.ok) throw new Error("Gagal mengunduh file export");
    const blob = await res.blob();
    const disp = res.headers.get("Content-Disposition") || "";
    const match = disp.match(/filename="([^"]+)"/);
    const filename = match ? match[1] : `export.${format}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Export ${format.toUpperCase()} berhasil diunduh`, "success");
  } catch (e) {
    showToast(e.message, "error");
  }
}
