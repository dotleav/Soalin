// ── LocalStorage — Mode Latihan (persist across refresh & tab close) ──────
// Progres disimpan per-paket (namespaced by activePackage.id) supaya jawaban
// di satu paket soal tidak tercampur dengan paket lain.
function currentLsKey() {
  return activePackage ? `${LS_KEY_PREFIX}__${activePackage.id}` : LS_KEY_PREFIX;
}
function loadBiasa() {
  try {
    const raw = localStorage.getItem(currentLsKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && "answersMap" in parsed) return parsed;
    return null;
  } catch { return null; }
}
function saveBiasa() {
  try {
    let answeredCount = 0;
    let correctCount = 0;
    if (Array.isArray(allQuestions) && allQuestions.length) {
      for (let i = 0; i < allQuestions.length; i++) {
        const q = allQuestions[i];
        if (!q || q.isBroken) continue;
        const a = biasaAnswersMap[q.id];
        if (a !== undefined && a !== null && a !== "") {
          answeredCount++;
          if (q.isIsian) {
            if (typeof isIsianAnswerCorrect !== "function" || isIsianAnswerCorrect(q)) correctCount++;
          } else if (a === q.answer) {
            correctCount++;
          }
        }
      }
    } else {
      answeredCount = Object.values(biasaAnswersMap).filter((v) => v !== null && v !== undefined && v !== "").length;
    }
    localStorage.setItem(currentLsKey(), JSON.stringify({
      shuffleOn: biasaShuffleOn,
      answersMap: biasaAnswersMap,
      answeredCount,
      correctCount,
      typeFilter: biasaTypeFilter,
      statusFilter: biasaStatusFilter,
      bookmarks: biasaBookmarks,
      notes: biasaNotes,
    }));
  } catch { /* quota exceeded — abaikan diam-diam */ }
}
function clearBiasa() {
  try { localStorage.removeItem(currentLsKey()); } catch { /* noop */ }
}

// ── State: paket soal / kategori ──────────────────────────────────────────
let packageManifest = []; // diisi dari bank online (remote-bank.js)
let activePackage = null; // entry paket yang lagi dipakai, atau null
let pickerOpen = false; // true = layar pilih kategori/paket sedang ditampilkan
let themeMenuOpen = false; // true = pilihan "Mode UI" (Terang/Gelap/Persona 5) lagi kebuka
let adminGateOpen = false; // true = modal password Admin mode lagi kebuka
let mixedCbtOpen = false;
let statsModalOpen = false;
let tagModalId = null; // id custom quiz saat modal ubah folder/tag lagi kebuka
let drawerOpen = false; // hamburger slide-out menu
let quizMoreOpen = false; // popover opsi kuis (layar kecil)
let studioOpen = false; // S.Studio editor soal .docx
let settingsOpen = false; // halaman Pengaturan penuh (bukan scroll shortcut)
let busyLabel = ""; // indikator spinner global
const OPEN_TABS_KEY = "soalin_open_tabs";
const MENU_TAB_PREFIX = "menu:";
function isMenuTabId(pkgId) {
  return typeof pkgId === "string" && pkgId.startsWith(MENU_TAB_PREFIX);
}
function loadOpenTabs() {
  try {
    const raw = JSON.parse(localStorage.getItem(OPEN_TABS_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((t) => t && typeof t.pkgId === "string") : [];
  } catch { return []; }
}
let openTabs = loadOpenTabs();
let activeMenuTabId = null;
function saveOpenTabs() {
  try { localStorage.setItem(OPEN_TABS_KEY, JSON.stringify(openTabs)); } catch { /* noop */ }
}
function addMenuTab() {
  const existing = openTabs.find((t) => t.isMenu || isMenuTabId(t.pkgId));
  if (existing) {
    activeMenuTabId = existing.pkgId;
    return existing;
  }
  const id = MENU_TAB_PREFIX + Date.now().toString(36);
  const entry = { pkgId: id, title: "Menu", count: 0, isMenu: true };
  openTabs.push(entry);
  if (openTabs.length > 8) openTabs = openTabs.slice(-8);
  activeMenuTabId = id;
  saveOpenTabs();
  return entry;
}
function addOpenTab(pkg) {
  if (!pkg || !pkg.id) return;
  const entry = { pkgId: pkg.id, title: pkg.title || pkg.id, count: pkg.count || 0, isMenu: false };
  const existingIdx = openTabs.findIndex((t) => t.pkgId === pkg.id);
  const menuIdx = activeMenuTabId
    ? openTabs.findIndex((t) => t.pkgId === activeMenuTabId)
    : openTabs.findIndex((t) => t.isMenu || isMenuTabId(t.pkgId));

  if (existingIdx >= 0) {
    openTabs[existingIdx] = { ...openTabs[existingIdx], ...entry };
    if (menuIdx >= 0 && menuIdx !== existingIdx) openTabs.splice(menuIdx, 1);
  } else if (menuIdx >= 0) {
    openTabs[menuIdx] = entry;
  } else {
    openTabs.push(entry);
  }
  activeMenuTabId = null;
  if (openTabs.length > 8) openTabs = openTabs.slice(-8);
  saveOpenTabs();
}
function updateOpenTabMeta(pkgId, patch) {
  const idx = openTabs.findIndex((t) => t.pkgId === pkgId);
  if (idx < 0) return;
  openTabs[idx] = { ...openTabs[idx], ...patch };
  saveOpenTabs();
}
function findPackageById(pkgId) {
  if (!pkgId || isMenuTabId(pkgId)) return null;
  if (isCustomId(pkgId)) {
    const rec = customRec(pkgId.slice(CUSTOM_PREFIX.length));
    return rec ? customPkg(rec) : null;
  }
  return packageManifest.find((p) => p.id === pkgId) || null;
}
function closeOpenTab(pkgId) {
  const closingMenu = activeMenuTabId === pkgId || isMenuTabId(pkgId);
  openTabs = openTabs.filter((t) => t.pkgId !== pkgId);
  saveOpenTabs();
  if (closingMenu && activeMenuTabId === pkgId) {
    activeMenuTabId = null;
    const nextTab = openTabs[openTabs.length - 1];
    if (nextTab && (nextTab.isMenu || isMenuTabId(nextTab.pkgId))) {
      activeMenuTabId = nextTab.pkgId;
      pickerOpen = true;
    } else if (nextTab) {
      const nextPkg = findPackageById(nextTab.pkgId);
      if (nextPkg) {
        pickerOpen = false;
        selectPackage(nextPkg).then(() => render());
      } else {
        pickerOpen = true;
      }
    } else if (!activePackage || !allQuestions || !allQuestions.length) {
      pickerOpen = true;
    }
    return;
  }
  if (activePackage && activePackage.id === pkgId) {
    const nextTab = openTabs[openTabs.length - 1];
    if (nextTab && (nextTab.isMenu || isMenuTabId(nextTab.pkgId))) {
      activeMenuTabId = nextTab.pkgId;
      pickerOpen = true;
      return;
    }
    const nextPkg = nextTab ? findPackageById(nextTab.pkgId) : null;
    if (nextPkg) {
      selectPackage(nextPkg).then(() => render());
    } else {
      activePackage = null;
      allQuestions = [];
      pickerOpen = true;
    }
  }
}
let mixedCbtSelected = new Set();
let mixedCbtCount = 50;
let mixedCbtMinutes = 90;
let expandedCategories = new Set();

// ── State: Custom Quiz — banyak kuis, diingat di IndexedDB (docx/pdf dikonversi di browser) ──
const CUSTOM_PREFIX = "custom:"; // id paket custom = CUSTOM_PREFIX + id kuis
let customQuizzes = []; // [{ id, title, questions, blobs, savedAt, key }] — semua kuis custom tersimpan
let customUrls = []; // object URL gambar kuis custom (di-revoke saat ganti/hapus)
let dropMsg = ""; // pesan status konversi/hapus di kartu Custom Quiz
let customSelect = null; // id kuis custom yang dipilih (mode pilih banyak); null = mode biasa
let customSuppressClick = false; // klik sisa dari tekan tahan diabaikan

// ── State ──────────────────────────────────────────────────────────────────
let quizMode = "biasa"; // "biasa" | "tentamen"
let headerCollapseState = 0; // 0 = header + tab tampil, 1 = header sembunyi (tab tampil), 2 = header + tab sembunyi
let headerHidden = false;
function setHeaderCollapse(nextState) {
  headerCollapseState = Math.max(0, Math.min(2, Number(nextState) || 0));
  headerHidden = headerCollapseState > 0;
}
function cycleHeaderCollapse() {
  if (headerCollapseState === 0) setHeaderCollapse(1);
  else if (headerCollapseState === 1) setHeaderCollapse(2);
  else setHeaderCollapse(0);
}

// Mode Latihan (biasa) — dipersist ke localStorage
let biasaLoaded = false;
let biasaShuffleOn = false;
let biasaAnswersMap = {}; // id soal -> huruf jawaban
let biasaVisibleCount = LOAD_BATCH;
let biasaTypeFilter = "all"; // "all" | "mcq" | "isian" | "broken"
let biasaStatusFilter = "all"; // "all" | "unanswered" | "wrong" | "bookmarked"
let biasaBookmarks = []; // array of bookmarked q.id
let biasaNotes = {}; // q.id -> string
let openNoteQid = null;
let biasaSearchQuery = "";
let pickerSearchQuery = "";
let pickerFilter = "all"; // "all" | "incomplete" | "custom"
let pickerSort = "default"; // "default" | "progress_asc" | "az"
let shuffleOrderCache = {}; // cache urutan acak, biar stabil selama sesi

// Mode Tentamen — ephemeral, tidak disimpan
let tentamenState = "setup"; // "setup" | "running" | "finished"
let tentamenShuffleOn = false;
let tentamenBookmarkedOnly = false;
let tentamenResultFilter = "all"; // "all" | "wrong"
let tentamenDifficulty = "normal";
let tentamenQuestions = [];
let tentamenAnswers = []; // array sejajar index: huruf | "skipped" | null
let tentamenConfidence = []; // "sure" | "guess" | null
let customTagFilter = "all";
let customMenuId = null;
let currentIdx = 0;
let timeLeft = 0;
let qPhase = "answering"; // "answering" | "answered_manual" | "answered_timeout"
let tentamenTimerHandle = null;
let tentamenAdvanceHandle = null;
// Nge-track kombinasi state+soal yang terakhir kali di-render "baru pertama
// kali", supaya animasi quiz-fade-in cuma main sekali pas soal itu pertama
// muncul — BUKAN tiap kali render() dipanggil ulang gara-gara jawaban
// diklik. Ini akar dari "blink" tiap jawab: seluruh kartu soal fade-in
// ulang padahal soalnya sama, cuma status jawabannya yang berubah.
let tentamenFadeKey = null;
let tentamenStartedAt = 0;
let lastExamElapsedSec = 0;
let tentamenReviewIdx = null;        // soal yang sedang ditinjau (null = soal berjalan)
let tentamenReviewListOpen = false;  // daftar soal sebelumnya terbuka/tidak
// Mode CBT (Other Modes → CBT) — ephemeral, tidak disimpan
let cbtTimeLimitSec = 7200;  // batas waktu satu paket (default 2 jam), diatur di pemilih mode
let cbtSessionSec = 7200;    // batas waktu paket untuk sesi yang sedang berjalan
let cbtDeadline = 0;         // epoch ms: kapan waktu paket habis
let cbtTimeLeft = 0;         // detik tersisa (untuk tampilan)
let cbtExpired = false;
let cbtFlagged = new Set(); // indeks soal yang ditandai ragu-ragu di CBT      // true = waktu paket habis → jawaban dikunci, tinggal Submit

// ── Paket soal / kategori: manifest, load, switch ─────────────────────────
async function loadManifest() {
  // Satu-satunya sumber paket: bank online (repo soalin-bank). Data lokal repo ini tidak dipakai.
  let remote = [];
  try {
    remote = (await loadRemoteIndex()).map((p) => ({ ...p, remote: true }));
  } catch { /* offline & belum ada cache */ }
  packageManifest = remote;
}

// Reset semua state kuis (Latihan & Tentamen) saat ganti paket soal.
function resetQuizStateForNewPackage() {
  quizMode = "biasa";
  tentamenState = "setup";
  tentamenQuestions = [];
  tentamenAnswers = [];
  tentamenConfidence = [];
  shuffleOrderCache = {};
  brokenRevealed.clear();
  brokenIdx = 0;
  stopTentamenTimerLoop();
}

async function selectPackage(pkg) {
  try {
    const mod = pkg.custom
      ? { questions: prepareCustomQs(await loadCustomFull(pkg.recId)) }
      : pkg.remote
        ? { questions: await loadRemoteQuestions(pkg) }
        : { questions: [] };
    allQuestions = Array.isArray(mod.questions) ? mod.questions : [];
  } catch {
    allQuestions = [];
  }
  activePackage = pkg;
  addOpenTab(pkg);
  try { localStorage.setItem(ACTIVE_PKG_KEY, pkg.id); } catch { /* noop */ }
  resetQuizStateForNewPackage();
  initBiasa();
}

// ── Custom Quiz: 1 kuis dari .docx, diingat di IndexedDB ─────────────────
// Kuis TIDAK ditulis ke file/server. Satu slot di IndexedDB browser (gambar
// sebagai Blob apa adanya) — tetap ada sampai user ganti/hapus. Kalau
// IndexedDB gagal/diblokir, kuis tetap jalan di sesi ini, cuma tidak diingat.
let dbPromise;
function idb(mode, run) {
  dbPromise ??= new Promise((ok, no) => {
    const req = indexedDB.open("soalin-custom", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
  return dbPromise.then((db) => new Promise((ok, no) => {
    const tx = db.transaction("kv", mode), rq = run(tx.objectStore("kv"));
    tx.oncomplete = () => ok(rq.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  }));
}

const customPkg = (rec) => rec && { id: CUSTOM_PREFIX + rec.id, title: rec.title, category: "Custom Quiz", custom: true, recId: rec.id };
const customRec = (recId) => customQuizzes.find((r) => r.id === recId) || null;
const isCustomId = (id) => typeof id === "string" && id.startsWith(CUSTOM_PREFIX);

function clearCustomProgress(recId) {
  try { localStorage.removeItem(`${LS_KEY_PREFIX}__${CUSTOM_PREFIX}${recId}`); } catch { /* noop */ }
}

// Rekaman IndexedDB → soal siap main (index gambar diganti object URL).
function prepareCustomQs(rec) {
  if (!rec) return [];
  customUrls.forEach((u) => u && URL.revokeObjectURL(u));
  const urls = rec.blobs.map((b) => b && URL.createObjectURL(b));
  customUrls = urls;
  const pick = (idxs) => (Array.isArray(idxs) ? idxs.map((i) => urls[i]) : []);
  const pickOpt = (o) => (o ? Object.fromEntries(Object.entries(o).map(([L, i]) => [L, urls[i]])) : undefined);
  return rec.questions.map((q) => ({ ...q, questionImages: pick(q.questionImages), explanationImages: pick(q.explanationImages), pdfExplanationImages: pick(q.pdfExplanationImages), optionImages: pickOpt(q.optionImages) }));
}

// Indeks kuis custom: ringan (tanpa soal & gambar), satu kunci. Boot hanya membaca ini;
// isi lengkap satu kuis dibaca saat kuis dibuka (loadCustomFull).
const CUSTOM_INDEX_KEY = "cqindex";
const customMeta = (rec, key) => ({ id: rec.id, title: rec.title, count: rec.questions.length, savedAt: rec.savedAt || 0, tag: rec.tag || "", key });

async function saveCustomIndex() {
  const list = customQuizzes.filter((r) => !r.transient).map(({ transient, ...m }) => m);
  await idb("readwrite", (st) => st.put(list, CUSTOM_INDEX_KEY)).catch(() => {});
}

// Migrasi sekali untuk instal lama: baca semua kuis (format lama) lalu bangun indeksnya.
async function rebuildCustomIndex() {
  const keys = await idb("readonly", (st) => st.getAllKeys());
  const list = [];
  for (const key of keys) {
    if (!(key === "custom" || (typeof key === "string" && key.startsWith("cq:")))) continue;
    const rec = await idb("readonly", (st) => st.get(key));
    if (rec?.questions) list.push(customMeta({ ...rec, id: rec.id || "legacy" }, key));
  }
  return list;
}

// Muat indeks kuis custom saat boot. Kunci "custom" (format lama, 1 kuis) ikut terbaca lewat migrasi.
async function loadCustom() {
  customQuizzes = [];
  try {
    let list = await idb("readonly", (st) => st.get(CUSTOM_INDEX_KEY));
    if (!Array.isArray(list)) {
      list = await rebuildCustomIndex();
      await idb("readwrite", (st) => st.put(list, CUSTOM_INDEX_KEY)).catch(() => {});
    }
    customQuizzes = list.slice().sort((a, b) => b.savedAt - a.savedAt);
  } catch { /* IndexedDB diblokir → daftar kosong */ }
}

// Isi lengkap satu kuis (soal + gambar). Dipanggil saat kuis dimainkan, bukan saat boot.
async function loadCustomFull(recId) {
  const meta = customRec(recId);
  if (!meta) return null;
  return idb("readonly", (st) => st.get(meta.key)).catch(() => null);
}

// Pilih/seret satu atau beberapa file → konversi → simpan sebagai kuis baru (tidak menimpa kuis lain).
const normPdfKey = (s) => String(s || "").replace(/^.*\//, "").replace(/\.pdf$/i, "").toLowerCase().replace(/\s+/g, " ").trim();

async function convertZipBundle(buf, onProgress) {
  const z = await openZipEntries(buf);
  const paths = z.list().filter((p) => p && !p.endsWith("/") && !/(^|\/)__MACOSX\//.test(p) && !/(^|\/)\./.test(p));
  const docxPath = paths.find((p) => /\.docx$/i.test(p));
  const pdfPaths = paths.filter((p) => /\.pdf$/i.test(p));
  const soalPath = docxPath || pdfPaths[0];
  if (!soalPath) throw new Error("File .zip harus berisi minimal satu file soal (.docx atau .pdf).");
  const soalBytes = await z.read(soalPath);
  const result = await convertDocx(soalBytes.buffer.slice(soalBytes.byteOffset, soalBytes.byteOffset + soalBytes.byteLength));
  const pdfMap = new Map(pdfPaths.filter((p) => p !== soalPath).map((p) => [normPdfKey(p), p]));
  if (pdfMap.size && result.questions.some((q) => q.sources && q.sources.length)) {
    const renderers = new Map();
    const blobIdxCache = new Map();
    const getRenderer = async (key) => {
      let path = pdfMap.get(key);
      if (!path) {
        const slug = key.replace(/[^a-z0-9]/g, "");
        for (const [k, p] of pdfMap) {
          const ks = k.replace(/[^a-z0-9]/g, "");
          if (ks === slug || (slug && ks.includes(slug)) || (ks && slug.includes(ks))) { path = p; break; }
        }
      }
      if (!path) return null;
      if (!renderers.has(path)) {
        const raw = await z.read(path);
        renderers.set(path, { path, render: await openPdfRenderer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)) });
      }
      return renderers.get(path);
    };
    let rendered = 0;
    for (const q of result.questions) {
      if (!q.sources || !q.sources.length) continue;
      const pdfNames = new Set(q.pdfSourceNames || []);
      q.pdfExplanationImages = q.pdfExplanationImages || [];
      for (const ref of q.sources) {
        const entry = await getRenderer(normPdfKey(ref.name));
        if (!entry) continue;
        const baseName = entry.path.replace(/^.*\//, "");
        let anyAdded = false;
        for (const p of ref.pages) {
          const ck = `${entry.path}::${p}`;
          let idx = blobIdxCache.get(ck);
          if (idx === undefined) {
            if (onProgress) onProgress(`Merender halaman ${p} (${ref.name})…`);
            const blob = await entry.render(p);
            if (!blob) continue;
            idx = result.blobs.length;
            result.blobs.push(blob);
            blobIdxCache.set(ck, idx);
            rendered++;
          }
          q.pdfExplanationImages.push(idx);
          anyAdded = true;
        }
        if (anyAdded && baseName) pdfNames.add(baseName);
      }
      if (pdfNames.size) q.pdfSourceNames = [...pdfNames];
    }
    result.stats.images += rendered;
  }
  for (const q of result.questions) delete q.sources;
  return result;
}

async function handleDocx(fileList) {
  const files = [...fileList].filter((f) => /\.(docx|pdf|csv|zip|soalin)$/i.test(f.name));
  pickerOpen = true; // pesan (proses/gagal) harus kelihatan walau lagi di tengah kuis
  if (!files.length) { dropMsg = "[warn] Pilih file Word (.docx), PDF (.pdf), CSV (.csv), ZIP (.zip), atau Soalin (.soalin)."; render(); return; }
  const msgs = [];
  let last = null;
  for (const file of files) {
    dropMsg = [...msgs, `[wait] Mengonversi ${file.name}…`].join("\n");
    render();
    try {
      let converted;
      if (/\.soalin$/i.test(file.name)) {
        const buf = await file.arrayBuffer();
        if (isSoalinPasswordProtected(buf)) {
          let pwd = prompt(`File "${file.name}" dikunci password.\nMasukkan password untuk membukanya:`, "");
          if (pwd === null) throw new Error("Dibatalkan (butuh password).");
          while (true) {
            try {
              converted = await decodeSoalinFile(buf, { password: pwd });
              break;
            } catch (err) {
              if (err && err.code === "SOALIN_WRONG_PASSWORD") {
                pwd = prompt(`Password salah untuk "${file.name}". Coba lagi:`, "");
                if (pwd === null) throw new Error("Dibatalkan (password salah).");
                continue;
              }
              throw err;
            }
          }
        } else {
          converted = await decodeSoalinFile(buf);
        }
      } else if (/\.csv$/i.test(file.name)) {
        converted = parseCsvQuestions(await file.text());
      } else if (/\.zip$/i.test(file.name)) {
        converted = await convertZipBundle(await file.arrayBuffer(), (m) => { dropMsg = [...msgs, `[wait] ${m}`].join("\n"); render(); });
      } else {
        converted = await convertDocx(await file.arrayBuffer());
      }
      const { questions, blobs, stats } = converted;
      if (!stats.normal && !stats.rusak && !stats.isian) throw new Error("Tidak ada soal terdeteksi. Format: 1. Soal / A. … E. / Kunci: X / {penjelasan}");
      for (const q of questions) delete q.sources;
      const rec = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        title: converted.title || file.name.replace(/\.(docx|pdf|csv|zip|soalin)$/i, ""),
        tag: converted.tag || "",
        questions,
        blobs,
        savedAt: Date.now(),
      };
      let saved = true;
      await idb("readwrite", (st) => st.put(rec, "cq:" + rec.id)).catch(() => { saved = false; });
      customQuizzes.unshift({ ...customMeta(rec, "cq:" + rec.id), transient: !saved });
      await saveCustomIndex();
      clearCustomProgress(rec.id);
      last = rec;
      const skipped = stats.skippedExt.length ? ` [warn] gambar .${stats.skippedExt.join(", .")} dilewati (browser tidak bisa menampilkan)` : "";
      msgs.push(`[ok] ${file.name}: ${stats.normal} soal${stats.rusak ? ` + ${stats.rusak} soal rusak` : ""}${stats.isian ? ` + ${stats.isian} soal isian` : ""}, ${stats.images} gambar${skipped}${saved ? "" : " [warn] tidak tersimpan (IndexedDB)"}`);
    } catch (e) {
      msgs.push(`[err] ${file.name}: ${e instanceof ReferenceError ? "Browser terlalu lama (butuh DecompressionStream). Pakai Chrome/Edge/Firefox/Safari terbaru." : e.message}`);
    }
  }
  dropMsg = msgs.join("\n");
  // Satu file yang sukses langsung dimainkan; banyak file → tetap di pemilih paket.
  if (files.length === 1 && last) {
    await selectPackage(customPkg(last));
    pickerOpen = msgs[0].includes("[warn]");
  }
  render();
}

// Hapus satu atau banyak kuis custom sekaligus. Konfirmasi diminta pemanggil.
async function deleteCustoms(recIds) {
  const recs = recIds.map((id) => customRec(id)).filter(Boolean);
  if (!recs.length) return;
  const gone = new Set(recs.map((r) => r.id));
  const wasActive = isCustomId(activePackage?.id) && gone.has(activePackage.id.slice(CUSTOM_PREFIX.length));
  customQuizzes = customQuizzes.filter((r) => !gone.has(r.id));
  for (const rec of recs) {
    clearCustomProgress(rec.id);
    await idb("readwrite", (st) => st.delete(rec.key)).catch(() => {});
  }
  await saveCustomIndex();
  if (wasActive) {
    allQuestions = [];
    activePackage = null;
    try { localStorage.removeItem(ACTIVE_PKG_KEY); } catch { /* noop */ }
    resetQuizStateForNewPackage();
  }
  dropMsg = recs.length === 1 ? "[del] Kuis custom dihapus." : `[del] ${recs.length} kuis custom dihapus.`;
  pickerOpen = true;
  render();
}

async function deleteCustom(recId) {
  const rec = customRec(recId);
  if (!rec || !confirm(`Hapus kuis custom "${rec.title}"?\nProgresnya ikut hilang.`)) return;
  await deleteCustoms([recId]);
}

// Seret-lepas di mana saja di halaman (preventDefault supaya browser tidak membuka file-nya).
let dragTimer;
addEventListener("dragover", (e) => {
  e.preventDefault();
  document.body.classList.add("dragging");
  clearTimeout(dragTimer);
  dragTimer = setTimeout(() => document.body.classList.remove("dragging"), 120);
});
addEventListener("drop", (e) => {
  e.preventDefault();
  document.body.classList.remove("dragging");
  if (!e.dataTransfer.files.length) return;
  // Zona Studio → buka di S.Studio; zona AI → AI builder; selain itu → kuis custom biasa.
  if ((typeof studioOpen !== "undefined" && studioOpen || e.target.closest?.("[data-drop=studio]")) && typeof studioHandleDropFiles === "function") {
    studioHandleDropFiles(e.dataTransfer.files);
  } else if (e.target.closest?.("[data-drop=ai]")) {
    handleUpload(e.dataTransfer.files);
  } else {
    handleDocx(e.dataTransfer.files);
  }
});

// ── Init Mode Latihan dari localStorage ──────────────────────────────────
function initBiasa() {
  const saved = loadBiasa();
  // Selalu reset dulu ke default sebelum load — supaya kalau paket baru
  // belum pernah punya progres tersimpan, state paket sebelumnya (yang
  // masih ada di memory) tidak ikut kebawa / "bocor" ke paket baru.
  biasaShuffleOn = false;
  biasaAnswersMap = {};
  if (saved) {
    biasaShuffleOn = !!saved.shuffleOn;
    biasaAnswersMap = saved.answersMap || {};
  }
  biasaTypeFilter = (saved && saved.typeFilter) || "all";
  biasaStatusFilter = (saved && saved.statusFilter) || "all";
  biasaBookmarks = (saved && Array.isArray(saved.bookmarks)) ? saved.bookmarks : [];
  biasaNotes = (saved && saved.notes && typeof saved.notes === "object") ? saved.notes : {};
  openNoteQid = null;
  biasaSearchQuery = "";
  biasaVisibleCount = LOAD_BATCH;
  biasaLoaded = true;
}

// ── Backup / Restore progres + kuis custom (.json) ────────────────────────
function blobToDataUrl(blob) {
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => res(null);
    r.readAsDataURL(blob);
  });
}
function dataUrlToBlob(url) {
  const [head, b64] = String(url || "").split(",");
  const mime = (head.match(/data:([^;]+)/) || [])[1] || "application/octet-stream";
  const bin = atob(b64 || "");
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: mime });
}
async function exportBackupJson() {
  const ls = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("soalin")) ls[k] = localStorage.getItem(k);
  }
  const customs = [];
  for (const meta of customQuizzes) {
    const full = await loadCustomFull(meta.id);
    if (!full) continue;
    const blobs = {};
    for (const [bk, bv] of Object.entries(full.blobs || {})) {
      if (bv instanceof Blob) blobs[bk] = await blobToDataUrl(bv);
    }
    customs.push({ ...full, blobs });
  }
  const payload = { v: 1, exportedAt: new Date().toISOString(), ls, customs };
  const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `soalin-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
async function importBackupJson(file) {
  if (!file) return;
  const data = JSON.parse(await file.text());
  if (!data || typeof data !== "object" || (!data.ls && !data.customs)) {
    throw new Error("Format backup tidak valid.");
  }
  for (const [k, v] of Object.entries(data.ls || {})) {
    if (k.startsWith("soalin") && typeof v === "string") localStorage.setItem(k, v);
  }
  for (const rec of data.customs || []) {
    if (!rec?.id || !Array.isArray(rec.questions)) continue;
    const blobs = {};
    for (const [bk, bv] of Object.entries(rec.blobs || {})) {
      if (typeof bv === "string" && bv.startsWith("data:")) blobs[bk] = dataUrlToBlob(bv);
    }
    await idb("readwrite", (st) => st.put({ ...rec, blobs }, "cq:" + rec.id));
  }
  await loadCustom();
  await saveCustomIndex();
  initBiasa();
  dropMsg = `[ok] Backup dipulihkan (${(data.customs || []).length} kuis custom).`;
  render();
}

// ── Riwayat Skor Mode Ujian / CBT (per paket) ─────────────────────────────
function examHistoryKey() {
  return activePackage ? `soalin_exam_history__${activePackage.id}` : "soalin_exam_history";
}
function getTentamenHistory() {
  try {
    const raw = localStorage.getItem(examHistoryKey());
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}
function recordTentamenScore(pct, correct, total, modeLabel, elapsedSec = 0) {
  try {
    const arr = getTentamenHistory();
    const sec = Math.max(0, Math.round(elapsedSec || 0));
    const avgSec = (total > 0 && sec > 0) ? Math.max(1, Math.round(sec / total)) : 0;
    arr.unshift({ pct, correct, total, mode: modeLabel || "Ujian", elapsedSec: sec, avgSec, at: new Date().toISOString() });
    localStorage.setItem(examHistoryKey(), JSON.stringify(arr.slice(0, 8)));
  } catch {}
}
function clearTentamenHistory() {
  try { localStorage.removeItem(examHistoryKey()); } catch {}
}
function fmtElapsedDur(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}j ${m}m`;
  if (m > 0) return `${m}m ${r}d`;
  return `${r} dtk`;
}

// ── Eliminasi opsi (strike-out distractor per sesi) ───────────────────────
const eliminatedOpts = new Map();
function isOptEliminated(qId, letter) {
  const s = eliminatedOpts.get(qId);
  return !!(s && s.has(letter));
}
function toggleOptEliminated(qId, letter) {
  if (!qId || !letter) return false;
  let s = eliminatedOpts.get(qId);
  if (!s) { s = new Set(); eliminatedOpts.set(qId, s); }
  if (s.has(letter)) { s.delete(letter); return false; }
  s.add(letter);
  return true;
}
function clearOptEliminated(qId) {
  if (qId) eliminatedOpts.delete(qId);
}

// ── Target Harian & Study Streak ──────────────────────────────────────────
const STREAK_KEY = "soalin_streak_v1";
function localDateStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function getStudyStreak() {
  const today = localDateStr();
  const yestD = new Date(); yestD.setDate(yestD.getDate() - 1);
  const yesterday = localDateStr(yestD);
  const def = { target: 20, currentStreak: 0, longestStreak: 0, lastCompletedDate: "", todayDate: today, todayCount: 0 };
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (!raw) return def;
    const p = JSON.parse(raw) || {};
    const target = Math.min(200, Math.max(5, Number(p.target) || 20));
    const todayCount = p.todayDate === today ? Math.max(0, Number(p.todayCount) || 0) : 0;
    const last = String(p.lastCompletedDate || "");
    let currentStreak = Math.max(0, Number(p.currentStreak) || 0);
    if (last !== today && last !== yesterday) currentStreak = 0;
    const longestStreak = Math.max(currentStreak, Number(p.longestStreak) || 0);
    return { target, currentStreak, longestStreak, lastCompletedDate: last, todayDate: today, todayCount };
  } catch { return def; }
}
function saveStudyStreak(st) {
  try { localStorage.setItem(STREAK_KEY, JSON.stringify(st)); } catch {}
}
function recordStudyAnswer(count = 1) {
  const n = Math.max(0, Math.round(count || 0));
  if (!n) return getStudyStreak();
  const st = getStudyStreak();
  const today = st.todayDate;
  const yestD = new Date(); yestD.setDate(yestD.getDate() - 1);
  const yesterday = localDateStr(yestD);
  st.todayCount += n;
  if (st.todayCount >= st.target && st.lastCompletedDate !== today) {
    st.currentStreak = (st.lastCompletedDate === yesterday) ? st.currentStreak + 1 : 1;
    st.longestStreak = Math.max(st.longestStreak, st.currentStreak);
    st.lastCompletedDate = today;
  }
  saveStudyStreak(st);
  return st;
}
function setDailyTarget(n) {
  const target = Math.min(200, Math.max(5, Math.round(Number(n) || 20)));
  const st = getStudyStreak();
  st.target = target;
  const today = st.todayDate;
  const yestD = new Date(); yestD.setDate(yestD.getDate() - 1);
  const yesterday = localDateStr(yestD);
  if (st.todayCount >= st.target && st.lastCompletedDate !== today) {
    st.currentStreak = (st.lastCompletedDate === yesterday) ? st.currentStreak + 1 : 1;
    st.longestStreak = Math.max(st.longestStreak, st.currentStreak);
    st.lastCompletedDate = today;
  }
  saveStudyStreak(st);
  return st;
}

// ── Spaced Repetition (SM-2) ──────────────────────────────────────────────
const SRS_KEY = "soalin_srs_v1";
let _srsCache = null;
let _srsCacheRaw = null;
function srsLoad() {
  try {
    const raw = localStorage.getItem(SRS_KEY);
    if (_srsCache && raw === _srsCacheRaw) return _srsCache;
    const p = raw ? JSON.parse(raw) : {};
    _srsCacheRaw = raw;
    _srsCache = p && typeof p === "object" ? p : {};
    return _srsCache;
  } catch { return {}; }
}
function srsSave(map) {
  _srsCache = map && typeof map === "object" ? map : {};
  try {
    const raw = JSON.stringify(_srsCache);
    _srsCacheRaw = raw;
    localStorage.setItem(SRS_KEY, raw);
  } catch { /* noop */ }
}
function srsKey(qid, pkgId = activePackage?.id) {
  return `${pkgId || "global"}::${qid}`;
}
function srsGet(qid, pkgId = activePackage?.id) {
  return srsLoad()[srsKey(qid, pkgId)] || null;
}
function srsComputeNext(prev, quality, now = Date.now()) {
  const cur = prev || { reps: 0, intervalMin: 0, ease: 2.5 };
  let ease = Math.max(1.3, (cur.ease || 2.5) + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
  let reps = quality < 3 ? 0 : (cur.reps || 0) + 1;
  let intervalMin;
  if (quality <= 1) intervalMin = 1;
  else if (quality === 3) intervalMin = reps <= 1 ? 60 : Math.max(60, Math.round((cur.intervalMin || 60) * 1.4));
  else intervalMin = reps <= 1 ? 1440 : (reps === 2 ? 4320 : Math.round((cur.intervalMin || 1440) * ease));
  return { reps, intervalMin, ease: Math.round(ease * 100) / 100, due: now + intervalMin * 60000, lastQuality: quality };
}
function srsRate(qid, quality, pkgId = activePackage?.id) {
  const map = srsLoad();
  const k = srsKey(qid, pkgId);
  map[k] = srsComputeNext(map[k], Number(quality) || 3);
  srsSave(map);
  return map[k];
}
function srsIsDue(qid, now = Date.now(), pkgId = activePackage?.id, preloadedMap = null) {
  const map = preloadedMap || srsLoad();
  const rec = map[srsKey(qid, pkgId)] || null;
  return !!(rec && rec.due <= now);
}
function srsDueCount(questions, now = Date.now()) {
  const map = srsLoad();
  const pid = activePackage?.id || "global";
  return (questions || []).filter((q) => {
    const rec = map[`${pid}::${q.id}`];
    return !!(rec && rec.due <= now);
  }).length;
}
function srsNextLabel(intervalMin) {
  if (intervalMin < 60) return `${intervalMin} mnt`;
  if (intervalMin < 1440) return `${Math.round(intervalMin / 60)} jam`;
  return `${Math.round(intervalMin / 1440)} hr`;
}

// ── Drill Soal Salah Lintas Paket ─────────────────────────────────────────
async function loadPkgQuestionsAny(pkg) {
  if (!pkg) return [];
  if (pkg.custom) {
    const rec = await loadCustomFull(pkg.recId);
    return rec ? prepareCustomQs(rec) : [];
  }
  if (pkg.remote) {
    try { return await loadRemoteQuestions(pkg); }
    catch {
      const hit = await idb("readonly", (s) => s.get("bank:pkg:" + pkg.id)).catch(() => null);
      return hit && hit.data && Array.isArray(hit.data.questions) ? bankAbsolutizeImages(hit.data.questions) : [];
    }
  }
  return [];
}

async function collectWrongDrillQuestions() {
  const allPkgs = [
    ...packageManifest.map((p) => ({ ...p, remote: true })),
    ...customQuizzes.map((r) => customPkg(r)),
  ];
  const byId = new Map(allPkgs.map((p) => [p.id, p]));
  const wrongQs = [];
  const seenKey = new Set();

  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !k.startsWith(`${LS_KEY_PREFIX}__`)) continue;
    const pkgId = k.slice(LS_KEY_PREFIX.length + 2);
    if (!pkgId || pkgId === "__wrong_drill__" || pkgId === "__mixed_cbt__") continue;
    let parsed;
    try { parsed = JSON.parse(localStorage.getItem(k) || "null"); } catch { continue; }
    const answers = parsed && parsed.answersMap;
    if (!answers || typeof answers !== "object") continue;

    let pkg = byId.get(pkgId);
    let qs = [];
    if (pkg) {
      qs = await loadPkgQuestionsAny(pkg);
    } else {
      const hit = await idb("readonly", (s) => s.get("bank:pkg:" + pkgId)).catch(() => null);
      if (hit && hit.data && Array.isArray(hit.data.questions)) {
        qs = bankAbsolutizeImages(hit.data.questions);
        pkg = { title: pkgId };
      }
    }
    for (const q of qs) {
      if (q.isBroken || q.isIsian) continue;
      const ans = answers[q.id];
      if (ans && ans !== q.answer) {
        const uniq = `${pkgId}::${q.id}`;
        if (seenKey.has(uniq)) continue;
        seenKey.add(uniq);
        wrongQs.push({ ...q, id: `${pkgId}__${q.id}`, category: (pkg && pkg.title) || pkgId });
      }
    }
  }
  return wrongQs;
}

async function startWrongDrill() {
  const qs = await collectWrongDrillQuestions();
  if (!qs.length) {
    alert("Belum ada soal salah yang tercatat di paket mana pun.");
    return;
  }
  activePackage = { id: "__wrong_drill__", title: "Drill Soal Salah", category: "Review Lintas Paket", virtual: true };
  allQuestions = qs;
  try { localStorage.removeItem(currentLsKey()); } catch { /* noop */ }
  resetQuizStateForNewPackage();
  initBiasa();
  pickerOpen = false;
  render();
}

// ── CBT Gabungan (Mix beberapa paket) ─────────────────────────────────────
async function startMixedCbt(pkgs, count = 50, timeLimitSec = 5400) {
  if (!pkgs || pkgs.length < 2) throw new Error("Pilih minimal 2 paket.");
  const pool = [];
  for (const pkg of pkgs) {
    const qs = await loadPkgQuestionsAny(pkg);
    for (const q of qs) {
      if (!q.isBroken && !q.isIsian && q.options && Object.keys(q.options).length >= 2) {
        pool.push({ ...q, id: `${pkg.id}__${q.id}`, category: pkg.title || pkg.category || "" });
      }
    }
  }
  if (!pool.length) throw new Error("Tidak ada soal pilihan ganda di paket yang dipilih.");
  const picked = shuffleArray(pool).slice(0, Math.max(1, Math.min(pool.length, Number(count) || pool.length)));
  activePackage = { id: "__mixed_cbt__", title: `CBT Gabungan (${pkgs.length} Paket)`, category: "Simulasi", virtual: true };
  allQuestions = picked;
  resetQuizStateForNewPackage();
  initBiasa();
  quizMode = "tentamen";
  tentamenDifficulty = "cbt";
  cbtTimeLimitSec = Math.max(60, Number(timeLimitSec) || 5400);
  pickerOpen = false;
  handleStartTentamen();
}

// ── Statistik Lintas Paket ────────────────────────────────────────────────
function computeGlobalStats() {
  const allPkgs = [
    ...packageManifest.map((p) => ({ ...p, remote: true })),
    ...customQuizzes.map((r) => customPkg(r)),
  ];
  const byId = new Map(allPkgs.map((p) => [p.id, p]));
  let totalAnswered = 0, totalCorrect = 0;
  const byCategory = new Map();
  const examHistory = [];

  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k) continue;
    if (k.startsWith(`${LS_KEY_PREFIX}__`)) {
      const pid = k.slice(LS_KEY_PREFIX.length + 2);
      if (pid === "__wrong_drill__" || pid === "__mixed_cbt__") continue;
      const pkg = byId.get(pid);
      const cat = (pkg && pkg.category) || "Lainnya";
      const pr = pkg ? getPkgProgressInfo(pkg) : null;
      const answered = pr ? (typeof pr.answered === "number" ? pr.answered : (pr.ans || 0)) : 0;
      const correct = pr ? (typeof pr.correct === "number" ? pr.correct : 0) : 0;
      if (answered > 0) {
        totalAnswered += answered;
        totalCorrect += correct;
        const cur = byCategory.get(cat) || { cat, answered: 0, correct: 0 };
        cur.answered += answered;
        cur.correct += correct;
        byCategory.set(cat, cur);
      }
    } else if (k.startsWith("soalin_exam_history__")) {
      const pid = k.slice("soalin_exam_history__".length);
      const pkg = byId.get(pid);
      try {
        const arr = JSON.parse(localStorage.getItem(k) || "[]");
        for (const h of (Array.isArray(arr) ? arr : [])) {
          examHistory.push({ ...h, pkgTitle: (pkg && pkg.title) || pid });
        }
      } catch { /* noop */ }
    }
  }
  examHistory.sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
  const categories = [...byCategory.values()]
    .map((c) => ({ ...c, pct: c.answered ? Math.round((c.correct / c.answered) * 100) : 0 }))
    .sort((a, b) => a.pct - b.pct);
  const overallPct = totalAnswered ? Math.round((totalCorrect / totalAnswered) * 100) : 0;
  return { totalAnswered, totalCorrect, overallPct, categories, examHistory: examHistory.slice(0, 15) };
}

// ── Confidence Tagging (Yakin vs Nebak) & Blind Spots ─────────────────────
function setTentamenConfidence(idx, val) {
  if (idx < 0 || idx >= tentamenQuestions.length) return;
  tentamenConfidence[idx] = tentamenConfidence[idx] === val ? null : val;
}
function getConfidenceSummary() {
  let sureRight = 0, sureWrong = 0, guessRight = 0, guessWrong = 0;
  const blindSpots = [];
  for (let i = 0; i < tentamenQuestions.length; i++) {
    const conf = tentamenConfidence[i];
    if (!conf) continue;
    const ans = tentamenAnswers[i];
    const q = tentamenQuestions[i];
    const ok = typeof ans === "string" && ans !== "skipped" && (q?.isIsian ? (typeof isIsianAnswerCorrect === "function" ? isIsianAnswerCorrect(q) : true) : ans === q?.answer);
    if (conf === "sure") {
      if (ok) sureRight++;
      else { sureWrong++; blindSpots.push(i); }
    } else if (conf === "guess") {
      if (ok) guessRight++;
      else guessWrong++;
    }
  }
  return { sureRight, sureWrong, guessRight, guessWrong, blindSpots };
}

// ── Timer Fokus di Header & Opsi ──────────────────────────────────────────
let pomoActive = false;
let pomoPhase = "focus"; // "focus" | "break"
let pomoFocusSec = 25 * 60;
let pomoLeftSec = pomoFocusSec;
let pomoHandle = null;
let pomoBreakPrompt = null; // { minutes }

function pomoFmt(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
function pomoDefaultSec() {
  return pomoPhase === "break" ? 5 * 60 : pomoFocusSec;
}
function pomoParseDuration(raw) {
  const s = String(raw || "").trim().replace(/\s+/g, "");
  if (!s) return null;
  let sec = NaN;
  if (s.includes(":")) {
    const [mStr, sStr] = s.split(":");
    const m = Number(mStr);
    const r = Number(sStr);
    if (!Number.isFinite(m) || !Number.isFinite(r) || m < 0 || r < 0 || r >= 60) return null;
    sec = Math.round(m) * 60 + Math.round(r);
  } else {
    const m = Number(s);
    if (!Number.isFinite(m) || m <= 0) return null;
    sec = Math.round(m * 60);
  }
  if (!Number.isFinite(sec) || sec < 10) sec = 10;
  if (sec > 180 * 60) sec = 180 * 60;
  return sec;
}
function pomoSetDuration(raw) {
  const sec = pomoParseDuration(raw);
  if (sec === null) { pomoUpdateDom(); return false; }
  pomoStop();
  pomoPhase = "focus";
  pomoFocusSec = sec;
  pomoLeftSec = sec;
  pomoUpdateDom();
  return true;
}
function pomoShowBreakPrompt(minutes) {
  pomoBreakPrompt = { minutes };
  if (typeof document === "undefined" || !document.body) return;
  let el = document.getElementById("pomoPromptCard");
  if (el) el.remove();
  el = document.createElement("div");
  el.id = "pomoPromptCard";
  el.className = "pomoPromptCard";
  el.setAttribute("role", "alertdialog");
  el.setAttribute("aria-live", "polite");
  const iconHtml = typeof svgIcon === "function" ? svgIcon("hdr-fokus-break") : "☕";
  el.innerHTML = `
    <div class="pomoPromptIcon" aria-hidden="true">${iconHtml}</div>
    <div class="pomoPromptBody">
      <div class="pomoPromptTitle">Waktu fokus selesai</div>
      <div class="pomoPromptMsg">Kamu sudah fokus selama <b>${minutes} menit</b>, istirahat 5 menit?</div>
      <div class="pomoPromptActions">
        <button type="button" class="pomoPromptBtn primary" data-pomo-prompt="break">Istirahat 5 menit</button>
        <button type="button" class="pomoPromptBtn ghost" data-pomo-prompt="dismiss">Nanti dulu</button>
      </div>
    </div>`;
  document.body.appendChild(el);
  el.querySelector('[data-pomo-prompt="break"]')?.addEventListener("click", () => pomoStartBreak());
  el.querySelector('[data-pomo-prompt="dismiss"]')?.addEventListener("click", () => pomoDismissPrompt());
}
function pomoClosePromptEl() {
  if (typeof document === "undefined") return;
  const el = document.getElementById("pomoPromptCard");
  if (!el) return;
  el.classList.add("is-leaving");
  setTimeout(() => { if (el.parentNode) el.remove(); }, 200);
}
function pomoDismissPrompt() {
  pomoBreakPrompt = null;
  pomoClosePromptEl();
  pomoPhase = "focus";
  pomoLeftSec = pomoFocusSec;
  pomoUpdateDom();
}
function pomoStartBreak() {
  pomoBreakPrompt = null;
  pomoClosePromptEl();
  pomoStop();
  pomoPhase = "break";
  pomoLeftSec = 5 * 60;
  pomoToggle();
}
function pomoUpdateDom() {
  const lbl = document.getElementById("pomoLabel");
  const btn = document.getElementById("pomoBtn");
  const floatBtn = document.getElementById("pomoFloatBtn");
  const floatTime = document.getElementById("pomoFloatTime");
  const moreRow = document.getElementById("pomoMoreRow");
  const moreTime = document.getElementById("pomoMoreTime");
  const moreText = document.getElementById("pomoMoreText");
  const isBreak = pomoPhase === "break";
  const phaseTxt = isBreak ? "Istirahat" : "Fokus";
  const timeTxt = pomoFmt(pomoLeftSec);
  const started = pomoActive || pomoLeftSec !== pomoDefaultSec();
  const tipTxt = `${phaseTxt} (${timeTxt})${pomoActive ? " · klik jeda" : " · klik mulai"}`;
  const iconName = isBreak ? "hdr-fokus-break" : (pomoActive ? "hdr-fokus-active" : "hdr-fokus");
  if (lbl) {
    const pEl = lbl.querySelector ? lbl.querySelector(".pomoPhase") : null;
    const tEl = lbl.querySelector ? lbl.querySelector(".pomoTime") : null;
    if (pEl && tEl) { pEl.textContent = phaseTxt; tEl.textContent = timeTxt; }
    else lbl.textContent = `${phaseTxt} ${timeTxt}`;
  }
  if (btn) {
    btn.classList.toggle("active", pomoActive && !isBreak);
    btn.classList.toggle("isBreak", pomoActive && isBreak);
    btn.classList.toggle("hasDot", pomoActive);
    btn.classList.toggle("pomoStarted", started);
    btn.dataset.phase = isBreak ? "break" : "focus";
    btn.setAttribute("data-tip", tipTxt);
    btn.setAttribute("aria-label", tipTxt);
    if (typeof svgIcon === "function") {
      btn.innerHTML = `${svgIcon(iconName)}<span class="hBarDot" aria-hidden="true"></span>`;
    }
  }
  if (floatBtn) {
    floatBtn.classList.toggle("active", pomoActive && !isBreak);
    floatBtn.classList.toggle("isBreak", pomoActive && isBreak);
    floatBtn.setAttribute("data-tip", tipTxt);
    floatBtn.setAttribute("aria-label", tipTxt);
    const ico = floatBtn.querySelector(".ico");
    if (ico && typeof svgIcon === "function") {
      ico.outerHTML = svgIcon(iconName);
    }
  }
  if (floatTime) floatTime.textContent = timeTxt;
  if (moreRow) {
    moreRow.classList.toggle("active", pomoActive && !isBreak);
    moreRow.classList.toggle("isBreak", pomoActive && isBreak);
    const icoWrap = moreRow.querySelector(".quizMoreItemIcon");
    if (icoWrap && typeof svgIcon === "function") icoWrap.innerHTML = svgIcon(iconName);
  }
  if (moreText) moreText.textContent = phaseTxt;
  if (moreTime && !moreTime.querySelector("input")) {
    moreTime.textContent = timeTxt;
    moreTime.setAttribute("aria-label", `Ubah durasi ${phaseTxt.toLowerCase()} (${timeTxt})`);
  }
  const moreResetRow = document.getElementById("pomoMoreResetRow");
  if (moreResetRow) moreResetRow.hidden = !started;
}
function pomoStop() {
  pomoActive = false;
  if (pomoHandle) { clearInterval(pomoHandle); pomoHandle = null; }
  pomoUpdateDom();
}
function pomoReset() {
  pomoStop();
  pomoPhase = "focus";
  pomoLeftSec = pomoFocusSec;
  pomoUpdateDom();
}
function pomoToggle() {
  if (pomoActive) { pomoStop(); return; }
  pomoActive = true;
  pomoHandle = setInterval(() => {
    if (!pomoActive) return;
    pomoLeftSec = Math.max(0, pomoLeftSec - 1);
    if (pomoLeftSec === 0) {
      const finishedPhase = pomoPhase;
      pomoStop();
      if (typeof playBeep === "function" && !isMuted) { try { playBeep(true); } catch {} }
      if (finishedPhase === "focus") {
        const mins = Math.max(1, Math.round(pomoFocusSec / 60));
        pomoShowBreakPrompt(mins);
      } else {
        pomoPhase = "focus";
        pomoLeftSec = pomoFocusSec;
        pomoUpdateDom();
      }
      return;
    }
    pomoUpdateDom();
  }, 1000);
  pomoUpdateDom();
}

// ── Impor / Ekspor CSV (Anki-compatible) ──────────────────────────────────
function parseCsvRows(text) {
  const rows = [];
  let row = [], cur = "", inQ = false;
  const src = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQ) {
      if (c === '"' && src[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') inQ = false;
      else cur += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === "," || c === "\t") { row.push(cur.trim()); cur = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && src[i + 1] === "\n") i++;
        row.push(cur.trim());
        if (row.some(Boolean)) rows.push(row);
        row = []; cur = "";
      } else cur += c;
    }
  }
  row.push(cur.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function parseCsvQuestions(text) {
  const rows = parseCsvRows(text);
  if (!rows.length) return { questions: [], blobs: [], stats: { normal: 0, rusak: 0, isian: 0, images: 0, skippedExt: [] } };
  const head = rows[0].map((c) => c.toLowerCase());
  const hasHeader = /^(question|soal|pertanyaan|front|depan)$/.test(head[0] || "");
  const data = hasHeader ? rows.slice(1) : rows;
  const questions = [];
  let normal = 0, isian = 0;
  data.forEach((r, idx) => {
    const stem = (r[0] || "").trim();
    if (!stem) return;
    if (r.length <= 3) {
      const ans = (r[1] || "").trim();
      if (!ans) return;
      isian++;
      questions.push({ id: `QI${idx + 1}`, category: "Flashcards", question: stem, questionImages: [], options: {}, answer: ans, explanation: (r[2] || "").trim(), explanationImages: [], isBroken: false, isIsian: true, aiGrade: false });
      return;
    }
    const letters = ["A", "B", "C", "D", "E"];
    const options = {};
    for (let j = 0; j < 5; j++) {
      const val = (r[1 + j] || "").trim();
      if (val) options[letters[j]] = val;
    }
    const ansRaw = (r[6] || "A").trim().toUpperCase();
    const answer = options[ansRaw] ? ansRaw : Object.keys(options)[0] || "A";
    if (Object.keys(options).length >= 2) {
      normal++;
      questions.push({ id: `Q${idx + 1}`, category: "", question: stem, questionImages: [], options, optionExplanations: {}, answer, explanation: (r[7] || "").trim(), explanationImages: [], isBroken: false });
    }
  });
  return { questions, blobs: [], stats: { normal, rusak: 0, isian, images: 0, skippedExt: [] } };
}

function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function quizToCsv(rec) {
  const lines = [["question", "A", "B", "C", "D", "E", "answer", "explanation"].join(",")];
  for (const q of (rec?.questions || [])) {
    if (q.isBroken) continue;
    const o = q.options || {};
    lines.push([q.question, o.A || "", o.B || "", o.C || "", o.D || "", o.E || "", q.answer || "", q.explanation || ""].map(csvCell).join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}
async function downloadQuizCsvById(recId) {
  const rec = await loadCustomFull(recId);
  if (!rec) return;
  const blob = new Blob([quizToCsv(rec)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${String(rec.title || "kuis").replace(/[\\/:*?"<>|]+/g, "_")}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

// ── Folder / Tag Custom Quiz ──────────────────────────────────────────────
async function setCustomTag(recId, tag) {
  const clean = String(tag || "").trim().slice(0, 24);
  const meta = customRec(recId);
  if (!meta) return;
  meta.tag = clean;
  const full = await loadCustomFull(recId);
  if (full) {
    full.tag = clean;
    await idb("readwrite", (st) => st.put(full, meta.key)).catch(() => {});
  }
  await saveCustomIndex();
}
