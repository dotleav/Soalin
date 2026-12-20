// Bank soal online (repo soalin-bank). Paket diambil lewat fetch lalu di-cache
// di IndexedDB (pakai helper idb() dari state.js). Kalau offline, pakai cache.
// Jika repo soalin-bank di-private, Worker Cloudflare mem-proxy lewat /bank/.
const BANK_PROXY_BASE = "https://soalin.whyutakethisusername.workers.dev/bank/";
const BANK_DIRECT_BASE = "https://raw.githubusercontent.com/dotleav/soalin-bank/main/";
let activeBankBase = BANK_PROXY_BASE;
const BANK_TIMEOUT_MS = 8000;

// Tier yang boleh dimuat: reguler saja, atau reguler + premium saat Admin mode aktif.
const BANK_TIERS_REGULER = ["reguler"];
const BANK_TIERS_ADMIN = ["reguler", "premium"];

// Password Gate PBKDF2-SHA256 (hash & salt sama dengan Soalin Premium).
const ADMIN_GATE_ITER = 600000;
const ADMIN_GATE_SALT = "651d39d8671defda1c6081c39ad6dd91";
const ADMIN_GATE_HASH = "c15339f6fcb6382dfb80d5798f81387a283c11634e86e418f56587a77aa7bc9c";

const _adminHex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const _adminUnhex = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
async function adminPbkdf2Hex(pw, saltHex, iter) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  return _adminHex(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: _adminUnhex(saltHex), iterations: iter }, key, 256));
}
function adminSafeEq(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const ADMIN_TOKEN_KEY = "soalin_admin_token";
const ADMIN_LOGIN_URL = BANK_PROXY_BASE.replace(/\/bank\/$/, "/admin/login");

function getAdminToken() {
  try { return localStorage.getItem(ADMIN_TOKEN_KEY) || ""; } catch { return ""; }
}
function setAdminToken(tok) {
  try {
    if (tok) localStorage.setItem(ADMIN_TOKEN_KEY, tok);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch { /* noop */ }
}

async function verifyAdminPassword(pw) {
  if (typeof pw !== "string") return false;
  // Coba verifikasi server-side dulu bila ADMIN_PASSWORD sudah aktif di Worker.
  try {
    const res = await fetch(ADMIN_LOGIN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pw }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data && data.ok && data.token) {
        setAdminToken(data.token);
        return true;
      }
    }
    if (res.status === 403) return false;
    // 501 (ADMIN_PASSWORD belum diset) atau status lain -> fallback PBKDF2 lokal sementara.
  } catch { /* offline / Worker belum terjangkau -> fallback PBKDF2 lokal */ }
  return adminSafeEq(await adminPbkdf2Hex(pw, ADMIN_GATE_SALT, ADMIN_GATE_ITER), ADMIN_GATE_HASH);
}

function isAdminMode() {
  try { return localStorage.getItem(ADMIN_MODE_KEY) === "1"; } catch { return false; }
}
function getAllowedBankTiers() {
  return isAdminMode() ? BANK_TIERS_ADMIN : BANK_TIERS_REGULER;
}
async function enableAdminMode() {
  try { localStorage.setItem(ADMIN_MODE_KEY, "1"); } catch { /* noop */ }
  await loadManifest();
}
async function disableAdminMode() {
  setAdminToken("");
  try { localStorage.removeItem(ADMIN_MODE_KEY); } catch { /* noop */ }
  if (activePackage && activePackage.tier && activePackage.tier !== "reguler") {
    activePackage = null;
    allQuestions = [];
    try { localStorage.removeItem(ACTIVE_PKG_KEY); } catch { /* noop */ }
  }
  await loadManifest();
}

async function bankFetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), BANK_TIMEOUT_MS);
  try {
    const sep = url.includes("?") ? "&" : "?";
    const tok = getAdminToken();
    const headers = tok && url.startsWith(BANK_PROXY_BASE) ? { "X-Admin-Token": tok } : undefined;
    const res = await fetch(url + sep + "_=" + Date.now(), { cache: "no-store", signal: ctrl.signal, ...(headers ? { headers } : {}) });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Ambil dari jaringan, simpan ke cache. Kalau gagal, pakai cache terakhir.
async function bankCached(key, url) {
  try {
    const data = await bankFetchJson(url);
    idb("readwrite", (s) => s.put({ data, at: Date.now() }, key)).catch(() => {});
    return data;
  } catch {
    try {
      const hit = await idb("readonly", (s) => s.get(key));
      return hit ? hit.data : null;
    } catch {
      return null;
    }
  }
}

async function fetchBankIndexData() {
  for (const base of [BANK_PROXY_BASE, BANK_DIRECT_BASE]) {
    try {
      const data = await bankFetchJson(base + "index.json");
      if (data && Array.isArray(data.packages)) {
        activeBankBase = base;
        idb("readwrite", (s) => s.put({ data, at: Date.now() }, "bank:index")).catch(() => {});
        return data;
      }
    } catch { /* coba sumber berikutnya */ }
  }
  try {
    const hit = await idb("readonly", (s) => s.get("bank:index"));
    return hit ? hit.data : null;
  } catch {
    return null;
  }
}

async function loadRemoteIndex() {
  const idx = await fetchBankIndexData();
  if (!idx || !Array.isArray(idx.packages)) return [];
  const allowed = getAllowedBankTiers();
  return idx.packages
    .filter((p) => allowed.includes(p.tier || "reguler"))
    .map((p) => ({ ...p, isDevPkg: !!(p.tier && p.tier !== "reguler") }));
}

// Gambar di JSON disimpan relatif ("images/packages/...") seperti di app lokal.
// Di sini diubah jadi URL absolut ke bank.
function bankAbsolutizeImages(v) {
  if (typeof v === "string") {
    if (v.startsWith(BANK_DIRECT_BASE)) return activeBankBase + v.slice(BANK_DIRECT_BASE.length);
    if (v.startsWith("./images/")) return activeBankBase + v.slice(2);
    if (v.startsWith("/images/")) return activeBankBase + v.slice(1);
    if (v.startsWith("images/")) return activeBankBase + v;
    return v;
  }
  if (Array.isArray(v)) return v.map(bankAbsolutizeImages);
  if (v && typeof v === "object") {
    const out = {};
    for (const k in v) out[k] = bankAbsolutizeImages(v[k]);
    return out;
  }
  return v;
}

async function loadRemoteQuestions(pkg) {
  const data = await bankCached("bank:pkg:" + pkg.id, activeBankBase + pkg.file);
  if (!data) throw new Error("Paket belum bisa diunduh dan belum pernah dibuka.");
  return bankAbsolutizeImages(Array.isArray(data.questions) ? data.questions : []);
}
