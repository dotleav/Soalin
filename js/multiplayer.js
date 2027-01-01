// ── Multiplayer: kuis bersama (Firebase Realtime Database + Anonymous Auth) ──
// Mode mengikuti tingkat kesulitan tentamen: bekicot = manual reveal (tanpa timer),
// mode lain = timer per soal, jawaban dibuka otomatis saat waktu habis.
// Hasil tidak disimpan; room dihapus host lewat "Tutup room".

let mpScreen = null;      // null | "join" | "name" | "room"
let mpBusy = false;
let mpError = "";
let mpUid = null;
let mpAuthPromise = null;
let mpRoomCode = "";
let mpPendingCode = "";
let mpIsHost = false;
let mpDiff = "bekicot";   // tingkat kesulitan yang dipilih host saat buat room
let mpShuffle = false;
let mpFastMode = false;   // host: acak urutan soal saat buat room
let mpServerOffset = 0;   // selisih jam server vs perangkat (ms)
let mpRoom = { meta: null, state: null, questions: [], players: {}, reveal: {}, answers: {} };
let mpLocalQs = [];       // host saja: soal lengkap dengan kunci
let mpMyAnswers = {};     // pemain: index soal -> huruf (disimpan per room)
let mpListeners = [];     // [ref, cb] untuk dilepas saat keluar room
let mpHostTimer = null;   // host: timer auto reveal / auto next
let mpTickHandle = null;  // render ulang tiap 500ms untuk hitung mundur
let mpRevealingIdx = null; // host: soal yang sedang dibuka otomatis
let mpCbtIdx = 0;   // CBT: nomor soal yang sedang dibuka pemain
const MP_NAME_KEY = "soalin-mp-name";
const MP_CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function mpDb() { return firebase.database(); }
function mpArr(v) { return Array.isArray(v) ? v : Object.values(v || {}); }
function mpAnswersKey() { return `soalin-mp-answers-${mpRoomCode}`; }
function mpNow() { return Date.now() + mpServerOffset; }
function mpTimerSec() { return mpRoom.meta?.timerSeconds || 0; }

// Sisa waktu soal aktif (ms). null = mode tanpa timer.
// Batas waktu room (ms): CBT = total satu paket, mode lain = per soal. 0 = tanpa batas.
function mpLimitMs() {
  const m = mpRoom.meta;
  if (!m) return 0;
  return m.cbt ? (m.cbtSec || 0) * 1000 : (m.timerSeconds || 0) * 1000;
}
function mpTimerText(rem) {
  const s = Math.ceil(rem / 1000);
  return mpRoom.meta?.cbt ? cbtFmtClock(s) : `${s} dtk`;
}
function mpRemaining() {
  const st = mpRoom.state;
  const lim = mpLimitMs();
  if (!st || !lim || st.phase !== "playing") return null;
  return Math.max(0, (st.startedAt || mpNow()) + lim - mpNow());
}

// Hitung mundur: cukup ganti teks dan lebar bar. Render penuh hanya saat waktu habis, sekali per soal.
let mpExpiredIdx = null;
function mpTick() {
  if (mpScreen !== "room") return;
  const rem = mpRemaining();
  if (rem === null) return;
  if (rem === 0) {
    const idx = mpRoom.state?.currentIdx;
    if (mpExpiredIdx !== idx) { mpExpiredIdx = idx; render(); }
    return;
  }
  const timerEl = document.querySelector(".mpTimer, .cbtTimerNum");
  if (!timerEl) return;
  timerEl.textContent = mpTimerText(rem);
  const fillEl = document.querySelector(".mpTimerFill, .cbtTrackFill");
  if (fillEl) fillEl.style.width = `${(rem / mpLimitMs()) * 100}%`;
  document.querySelector(".cbtTimer")?.classList.toggle("urgent", rem <= 60000);
}

const MP_FIREBASE_SCRIPTS = [
  { src: "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js", integrity: "sha384-AQ3POAMqIhwS81FrUH95ekxqBZHeP5tG2JfEL3+7GuTtfRLWnrRh32UxwzM+//A9" },
  { src: "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check-compat.js", integrity: "sha384-E3vxFxXu8FhW5kvqdQJ5Yf8ugrV7iCJP8jgnItRH2Rk8Q08cJzJGTi/oMC3FEp3j" },
  { src: "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js", integrity: "sha384-TnlRYaR4JYz/lpaGuaiU61PjNberSA4vjLjtF+oRC/IkohkJqnWxw5EmDSOt1vA1" },
  { src: "https://www.gstatic.com/firebasejs/10.12.2/firebase-database-compat.js", integrity: "sha384-1/m+A1jVWbD3yiK3/vtFvm1+LjK1WLpSoDY+Kaxppwn/yP9BVSgdHTNQVOjrzUO5" },
];
let _mpSdkPromise = null;
function ensureFirebaseSdk() {
  if (typeof firebase !== "undefined" && typeof firebase.database === "function") return Promise.resolve();
  if (_mpSdkPromise) return _mpSdkPromise;
  _mpSdkPromise = MP_FIREBASE_SCRIPTS.reduce((chain, spec) => chain.then(() => new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = spec.src;
    s.integrity = spec.integrity;
    s.crossOrigin = "anonymous";
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Gagal memuat Firebase SDK. Cek koneksi internet."));
    document.head.appendChild(s);
  })), Promise.resolve()).catch((err) => {
    _mpSdkPromise = null;
    throw err;
  });
  return _mpSdkPromise;
}

function mpInit() {
  if (mpAuthPromise) return mpAuthPromise;
  mpAuthPromise = ensureFirebaseSdk().then(() => new Promise((resolve, reject) => {
    if (typeof firebase === "undefined" || typeof FIREBASE_CONFIG === "undefined" || FIREBASE_CONFIG.apiKey === "GANTI") {
      reject(new Error("Firebase belum dikonfigurasi (isi js/firebase-config.js)"));
      return;
    }
    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    if (
      typeof firebase.appCheck === "function" &&
      typeof FIREBASE_APPCHECK_SITE_KEY === "string" &&
      FIREBASE_APPCHECK_SITE_KEY
    ) {
      try {
        firebase.appCheck().activate(
          new firebase.appCheck.ReCaptchaEnterpriseProvider(FIREBASE_APPCHECK_SITE_KEY),
          true
        );
      } catch (e) {
        console.warn("App Check gagal diaktifkan:", e);
      }
    }
    firebase.database().ref(".info/serverTimeOffset").on("value", (s) => { mpServerOffset = s.val() || 0; });
    firebase.auth().onAuthStateChanged((user) => {
      if (user) { mpUid = user.uid; resolve(user.uid); }
    });
    firebase.auth().signInAnonymously().catch(reject);
  })).catch((err) => {
    mpAuthPromise = null;
    throw err;
  });
  return mpAuthPromise;
}

// Gambar kuis custom memakai blob: lokal yang tidak bisa dibuka perangkat lain.
// Diubah jadi JPEG kecil (maks 1000px) sebagai data URL supaya ikut terkirim ke Firebase.
const mpImgCache = new Map();
async function mpShrink(src) {
  try {
    const blob = await (await fetch(src)).blob();
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  } catch {
    return null;
  }
}
async function mpSendable(src) {
  if (typeof src !== "string" || !src) return null;
  if (!src.startsWith("blob:")) return src; // URL http(s) bank atau data URL: langsung
  if (!mpImgCache.has(src)) mpImgCache.set(src, await mpShrink(src));
  return mpImgCache.get(src);
}
async function mpSendableList(list) {
  const out = [];
  for (const s of list || []) {
    const v = await mpSendable(s);
    if (v) out.push(v);
  }
  return out;
}
async function mpSendableOpt(o) {
  const out = {};
  for (const [L, s] of Object.entries(o || {})) {
    const v = await mpSendable(s);
    if (v) out[L] = v;
  }
  return out;
}

function mpGenCode() {
  const len = MP_CODE_CHARS.length;
  const limit = Math.floor(0x100000000 / len) * len;
  const buf = new Uint32Array(1);
  let s = "";
  while (s.length < 6) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) s += MP_CODE_CHARS[buf[0] % len];
  }
  return s;
}

// ── Host: buat room dari paket yang sedang aktif ─────────────────────────
async function mpCreateRoom(overrideQs = null, overrideTitle = null) {
  await mpInit();
  const basePkg = activePackage || (overrideQs ? { id: "__rematch__", title: overrideTitle || "Rematch Soal Salah" } : null);
  if (!basePkg) throw new Error("Pilih paket soal dulu");
  const qs = (overrideQs || allQuestions).filter((q) => !q.isBroken && !q.isIsian);
  if (!qs.length) throw new Error("Paket ini tidak punya soal pilihan ganda");
  const cfg = DIFFICULTY_CONFIG[mpDiff] || DIFFICULTY_CONFIG.bekicot;

  let code = mpGenCode();
  for (let t = 0; t < 10; t++) {
    const exists = (await mpDb().ref(`rooms/${code}/meta`).get()).exists();
    if (!exists) break;
    code = mpGenCode();
  }

  // Urutan soal: index asli, diacak kalau fitur acak aktif.
  const order = qs.map((_, i) => i);
  if (mpShuffle) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  const ordered = order.map((i) => qs[i]);

  // Hanya teks, opsi, dan gambar soal yang dikirim. Kunci & penjelasan tidak ikut.
  const publicQs = {};
  for (let i = 0; i < ordered.length; i++) {
    const q = ordered[i];
    publicQs[i] = {
      question: q.question || "",
      options: q.options || {},
      optionImages: await mpSendableOpt(q.optionImages),
      questionImages: await mpSendableList(q.questionImages),
    };
  }

  await mpDb().ref().update({
    [`rooms/${code}/meta`]: {
      hostUid: mpUid,
      packageId: basePkg.id,
      title: overrideTitle || basePkg.title,
      count: qs.length,
      difficulty: mpDiff,
      timerSeconds: cfg.timerSeconds,
      cbt: mpDiff === "cbt",
      cbtSec: mpDiff === "cbt" ? cbtTimeLimitSec : 0,
      shuffled: mpShuffle,
      fastMode: mpFastMode && mpDiff !== "cbt",
      order,
      createdAt: firebase.database.ServerValue.TIMESTAMP,
    },
    [`rooms/${code}/state`]: { phase: "lobby", currentIdx: 0, revealed: false },
    [`rooms/${code}/questions`]: publicQs,
  });

  mpLocalQs = ordered;
  await mpEnterRoom(code, true);
}

// ── Cek kode: host langsung masuk, pemain lanjut isi username ────────────
async function mpVerifyCode(code) {
  await mpInit();
  const snap = await mpDb().ref(`rooms/${code}/meta`).get();
  if (!snap.exists()) throw new Error("Kode room tidak ditemukan");
  const meta = snap.val();

  if (meta.hostUid === mpUid) {
    const qs = allQuestions.filter((q) => !q.isBroken && !q.isIsian);
    if (activePackage?.title !== meta.title || qs.length !== meta.count) {
      throw new Error(`Buka paket "${meta.title}" dulu untuk masuk sebagai host`);
    }
    const order = mpArr(meta.order);
    mpLocalQs = order.length ? order.map((i) => qs[i]) : qs;
    await mpEnterRoom(code, true);
    return;
  }

  mpPendingCode = code;
  mpScreen = "name";
}

async function mpJoinWithName(rawName) {
  await mpInit();
  const name = (rawName || "").trim().slice(0, 20);
  if (!name) throw new Error("Isi username dulu");
  try { localStorage.setItem(MP_NAME_KEY, name); } catch { /* noop */ }
  const code = mpPendingCode;
  await mpDb().ref(`rooms/${code}/players/${mpUid}`).set({
    name,
    joinedAt: firebase.database.ServerValue.TIMESTAMP,
  });
  mpPendingCode = "";
  await mpEnterRoom(code, false);
}

async function mpEnterRoom(code, asHost) {
  mpRoomCode = code;
  mpIsHost = asHost;
  try { mpMyAnswers = JSON.parse(localStorage.getItem(mpAnswersKey()) || "{}"); } catch { mpMyAnswers = {}; }
  mpAttachListeners();
  mpExpiredIdx = null;
  mpCbtIdx = 0;
  mpTickHandle = setInterval(mpTick, 500);
  mpScreen = "room";
  mpBusy = false;
  render();
}

// ── Listener realtime ─────────────────────────────────────────────────────
function mpOn(path, apply) {
  const ref = mpDb().ref(`rooms/${mpRoomCode}/${path}`);
  const cb = (snap) => { apply(snap.val()); if (mpScreen === "room") render(); };
  ref.on("value", cb, (err) => { mpError = `Koneksi room gagal: ${err.message}`; render(); });
  mpListeners.push([ref, cb]);
}

function mpAttachListeners() {
  mpDetachListeners();
  mpOn("meta", (v) => {
    if (v === null && mpScreen === "room") {
      mpLeave();
      mpError = "Room sudah ditutup host";
      render();
    } else {
      mpRoom.meta = v;
      if (mpIsHost) mpHostSchedule();
    }
  });
  mpOn("state", (v) => {
    mpRoom.state = v || { phase: "lobby", currentIdx: 0 };
    if (mpIsHost) mpHostSchedule();
  });
  mpOn("questions", (v) => { mpRoom.questions = mpArr(v); });
  mpOn("players", (v) => {
    mpRoom.players = v || {};
    if (!mpIsHost && mpRoom.meta && !mpRoom.players[mpUid]) {
      mpLeave();
      mpError = "Kamu dikeluarkan dari room oleh host";
      render();
      return;
    }
    if (mpIsHost) mpHostSchedule();
  });
  mpOn("reveal", (v) => { mpRoom.reveal = v || {}; });
  if (mpIsHost) {
    mpOn("answers", (v) => { mpRoom.answers = v || {}; mpHostSchedule(); });
    mpOn("answerTimes", (v) => { mpRoom.answerTimes = v || {}; });
  }
}

function mpDetachListeners() {
  mpListeners.forEach(([ref, cb]) => ref.off("value", cb));
  mpListeners = [];
  clearTimeout(mpHostTimer);
  mpHostTimer = null;
  clearInterval(mpTickHandle);
  mpTickHandle = null;
}

function mpLeave() {
  const wasPlayer = mpRoomCode && !mpIsHost && mpUid;
  if (wasPlayer) {
    mpDb().ref(`rooms/${mpRoomCode}/players/${mpUid}`).remove().catch(() => {});
  }
  mpDetachListeners();
  mpRoomCode = "";
  mpIsHost = false;
  mpRoom = { meta: null, state: null, questions: [], players: {}, reveal: {}, answers: {}, answerTimes: {} };
  mpLocalQs = [];
  mpMyAnswers = {};
  mpScreen = null;
  mpError = "";
  mpBusy = false;
  if (typeof eliminatedOpts !== "undefined") eliminatedOpts.clear();
  pickerOpen = true;
}

// ── Aksi pemain ───────────────────────────────────────────────────────────
function mpAnswer(letter) {
  const cbt = !!mpRoom.meta?.cbt;
  const i = cbt ? mpCbtIdx : mpRoom.state.currentIdx;
  const prev = mpMyAnswers[i];
  if (mpIsHost || mpRoom.reveal?.[i] || mpRemaining() === 0) return;
  // CBT: boleh ganti jawaban sampai "Selesai" atau waktu habis. Mode lain: sekali jawab.
  if (cbt ? (mpRoom.players?.[mpUid]?.done || prev === letter) : prev !== undefined) return;
  mpMyAnswers[i] = letter;
  try { localStorage.setItem(mpAnswersKey(), JSON.stringify(mpMyAnswers)); } catch { /* noop */ }
  if (mpRoom.meta?.fastMode && !cbt) {
    mpDb().ref(`rooms/${mpRoomCode}/answerTimes/${i}/${mpUid}`).set(mpNow()).catch((err) => {
      console.warn("Gagal mencatat waktu jawab:", err);
    });
  }
  mpDb().ref(`rooms/${mpRoomCode}/answers/${i}/${mpUid}`).set(letter).catch((err) => {
    if (prev === undefined) delete mpMyAnswers[i]; else mpMyAnswers[i] = prev;
    try { localStorage.setItem(mpAnswersKey(), JSON.stringify(mpMyAnswers)); } catch { /* noop */ }
    mpError = `Jawaban gagal dikirim: ${err.message}`;
    render();
  });
  render();
}

function mpMyScore() {
  let s = 0;
  Object.keys(mpRoom.reveal || {}).forEach((i) => {
    const r = mpRoom.reveal[i];
    if (r && mpMyAnswers[i] === r.answer) s++;
  });
  return s;
}

// ── Aksi host ─────────────────────────────────────────────────────────────
function mpHostStart() {
  return mpDb().ref(`rooms/${mpRoomCode}/state`).update({
    phase: "playing", currentIdx: 0, revealed: false, startedAt: mpNow(),
  });
}

// fromIdx: hanya buka jawaban kalau soal yang sedang tampil masih soal ini
async function mpHostReveal(fromIdx) {
  const st = mpRoom.state;
  const i = st.currentIdx;
  if (fromIdx !== undefined && fromIdx !== i) return;
  if (st.revealed) return;
  const q = mpLocalQs[i];
  await mpDb().ref().update({
    [`rooms/${mpRoomCode}/reveal/${i}`]: {
      answer: q.answer || "",
      explanation: q.explanation || "",
      explanationImages: (q.explanationImages || []).filter((s) => typeof s === "string"),
    },
    [`rooms/${mpRoomCode}/state/revealed`]: true,
  });
}

// Transaction supaya tidak loncat dua soal kalau auto-next dan tombol manual bersamaan
function mpHostNext(fromIdx) {
  const count = mpRoom.meta.count;
  return mpDb().ref(`rooms/${mpRoomCode}/state`).transaction((st) => {
    if (!st || st.phase !== "playing") return;
    if (fromIdx !== undefined && st.currentIdx !== fromIdx) return;
    if (st.currentIdx + 1 >= count) return { ...st, phase: "ended", revealed: true };
    return { ...st, currentIdx: st.currentIdx + 1, revealed: false, startedAt: mpNow() };
  });
}

// Mode timer: host otomatis buka jawaban saat waktu habis, lalu lanjut 2 detik kemudian
// Jawaban semua peserta aktif sudah masuk untuk soal i
function mpCurrentPicks(i) {
  const all = (mpRoom.answers && mpRoom.answers[i]) || {};
  const out = {};
  Object.keys(mpRoom.players || {}).forEach((u) => { if (all[u] !== undefined) out[u] = all[u]; });
  return out;
}

function mpAllAnswered(i) {
  const uids = Object.keys(mpRoom.players || {});
  if (!uids.length) return false;
  const picks = mpCurrentPicks(i);
  return uids.every((u) => picks[u] !== undefined);
}

// Host: buka jawaban saat semua sudah menjawab, atau saat waktu habis (mode timer)
function mpHostSchedule() {
  clearTimeout(mpHostTimer);
  mpHostTimer = null;
  const st = mpRoom.state;
  const timer = mpTimerSec();
  if (!mpIsHost || !st || st.phase !== "playing") return;
  if (mpRoom.meta?.cbt) { mpHostScheduleCbt(); return; }
  const i = st.currentIdx;
  if (!st.revealed) {
    if (mpRoom.reveal?.[i] === undefined && mpRevealingIdx !== i && mpAllAnswered(i)) {
      mpRevealingIdx = i;
      mpHostReveal(i).catch(console.error);
      return;
    }
    if (timer) {
      const wait = (st.startedAt || mpNow()) + timer * 1000 - mpNow();
      mpHostTimer = setTimeout(() => mpHostReveal(i).catch(console.error), Math.max(0, wait));
    }
  } else if (timer) {
    mpHostTimer = setTimeout(() => mpHostNext(i).catch(console.error), 2000);
  }
}

// ── Mode CBT (multiplayer): semua soal sekaligus, batas waktu total. Pemain bebas pindah
// soal dan mengganti jawaban sampai "Selesai" atau waktu habis. Semua jawaban dibuka bersama.
function mpAllDone() {
  const ps = Object.values(mpRoom.players || {});
  return ps.length > 0 && ps.every((p) => p.done === true);
}
function mpHostScheduleCbt() {
  const wait = (mpRoom.state.startedAt || mpNow()) + mpRoom.meta.cbtSec * 1000 - mpNow();
  if (mpAllDone() || wait <= 0) { mpHostEndCbt().catch(console.error); return; }
  mpHostTimer = setTimeout(() => mpHostEndCbt().catch(console.error), wait);
}
// Buka semua jawaban sekaligus dan tutup sesi. Jawaban yang datang sesudahnya ditolak aturan database.
function mpHostEndCbt() {
  const updates = { [`rooms/${mpRoomCode}/state/phase`]: "ended", [`rooms/${mpRoomCode}/state/revealed`]: true };
  mpLocalQs.forEach((q, i) => {
    updates[`rooms/${mpRoomCode}/reveal/${i}`] = {
      answer: q.answer || "",
      explanation: q.explanation || "",
      explanationImages: (q.explanationImages || []).filter((s) => typeof s === "string"),
    };
  });
  return mpDb().ref().update(updates);
}

function mpHostClose() {
  return mpDb().ref(`rooms/${mpRoomCode}`).remove();
}

function mpLeaderboard() {
  const scores = {};
  const fast = !!mpRoom.meta?.fastMode;
  const timerMs = (mpRoom.meta?.timerSeconds || 0) * 1000;
  Object.keys(mpRoom.players || {}).forEach((uid) => { scores[uid] = 0; });
  Object.keys(mpRoom.answers || {}).forEach((i) => {
    if (!mpRoom.reveal?.[i]) return;
    const key = mpLocalQs[i]?.answer;
    const times = (mpRoom.answerTimes && mpRoom.answerTimes[i]) || {};
    const order = fast ? Object.entries(mpCurrentPicks(i)).filter(([, l]) => l === key).sort((a, b) => (times[a[0]] || 1e15) - (times[b[0]] || 1e15)) : [];
    Object.entries(mpCurrentPicks(i)).forEach(([uid, letter]) => {
      if (letter !== key) return;
      if (!fast) { scores[uid] = (scores[uid] || 0) + 1; return; }
      const rank = order.findIndex(([u]) => u === uid);
      const bonus = timerMs > 0 && times[uid] ? Math.max(0, 50 - rank * 15) : Math.max(10, 50 - rank * 15);
      scores[uid] = (scores[uid] || 0) + 100 + bonus;
    });
  });
  return Object.entries(scores)
    .map(([uid, score]) => ({ name: mpRoom.players?.[uid]?.name || "(tanpa nama)", score }))
    .sort((a, b) => b.score - a.score);
}

// ── Dispatcher aksi UI ────────────────────────────────────────────────────
async function mpAct(act, el) {
  mpError = "";
  try {
    switch (act) {
      case "back":
        mpScreen = null;
        pickerOpen = true;
        break;
      case "toggleshuffle":
        mpShuffle = !mpShuffle;
        break;
      case "togglefast":
        mpFastMode = !mpFastMode;
        break;
      case "rematch": {
        const players = Object.keys(mpRoom?.players || {});
        const missed = mpLocalQs.filter((q, idx) => {
          const rev = mpRoom.reveal?.[idx];
          const ansMap = mpRoom.answers?.[idx] || {};
          return rev && players.some((u) => ansMap[u] && ansMap[u] !== rev.answer);
        });
        if (!missed.length) throw new Error("Tidak ada soal salah untuk diulang.");
        mpBusy = true; render();
        await mpCreateRoom(missed, `${mpRoom.meta?.title || "Mabar"} (Rematch)`);
        break;
      }
      case "pickdiff": {
        const nextDiff = el.dataset.diff;
        if (!nextDiff || !DIFFICULTY_CONFIG[nextDiff]) return;
        if (nextDiff === mpDiff) return;
        mpDiff = nextDiff;
        const cbt = nextDiff === "cbt";
        document.querySelectorAll('.modeTile[data-mp-act="pickdiff"]').forEach(tile => {
          const isActive = tile.dataset.diff === nextDiff;
          tile.classList.toggle("active", isActive);
          tile.setAttribute("aria-pressed", String(isActive));
        });
        const cbtSlot = document.getElementById("mpCbtTimeSlot");
        if (cbtSlot) {
          cbtSlot.classList.toggle("is-open", cbt);
          if (cbt) { cbtSlot.removeAttribute("aria-hidden"); cbtSlot.removeAttribute("inert"); }
          else { cbtSlot.setAttribute("aria-hidden", "true"); cbtSlot.setAttribute("inert", ""); }
        }
        const fastSlot = document.getElementById("mpFastSlot");
        if (fastSlot) {
          fastSlot.classList.toggle("is-open", !cbt);
          if (!cbt) { fastSlot.removeAttribute("aria-hidden"); fastSlot.removeAttribute("inert"); }
          else { fastSlot.setAttribute("aria-hidden", "true"); fastSlot.setAttribute("inert", ""); }
        }
        const createBtn = document.getElementById("mpCreateBtn");
        if (createBtn) {
          const dcfg = DIFFICULTY_CONFIG[nextDiff];
          createBtn.style.background = dcfg.color;
          const sticker = createBtn.querySelector(".startSticker");
          if (sticker && sticker.getAttribute("src") !== dcfg.sticker) {
            sticker.setAttribute("src", dcfg.sticker);
          }
        }
        return;
      }
      case "create":
        mpBusy = true; render();
        await mpCreateRoom();
        break;
      case "verify": {
        const code = (document.getElementById("mpCodeInput")?.value || "").trim().toUpperCase();
        if (!/^(?:[A-Z0-9]{4}|[A-Z0-9]{6})$/.test(code)) throw new Error("Kode room harus 6 karakter (atau 4 untuk room lama)");
        mpBusy = true; render();
        await mpVerifyCode(code);
        break;
      }
      case "enter": {
        // Baca input DULU, sebelum render() membangun ulang layar.
        const name = document.getElementById("mpNameInput")?.value || "";
        mpBusy = true; render();
        await mpJoinWithName(name);
        break;
      }
      case "start": await mpHostStart(); break;
      case "reveal": await mpHostReveal(); break;
      case "next": await mpHostNext(mpRoom.state.currentIdx); break;
      case "kick": {
        const uid = el.dataset.uid;
        const name = mpRoom.players?.[uid]?.name || "pemain";
        if (confirm(`Keluarkan ${name} dari room?`)) {
          await mpDb().ref(`rooms/${mpRoomCode}/players/${uid}`).remove();
        }
        break;
      }
      case "close":
        if (confirm("Tutup room? Semua pemain akan keluar.")) await mpHostClose();
        break;
      case "cbtjump": mpCbtIdx = Number(el.dataset.idx); break;
      case "cbtstep": mpCbtIdx = Math.min(mpRoom.meta.count - 1, Math.max(0, mpCbtIdx + Number(el.dataset.d))); break;
      case "cbtdone": {
        let kosong = 0;
        for (let k = 0; k < mpRoom.meta.count; k++) if (mpMyAnswers[k] === undefined) kosong++;
        const tanya = kosong
          ? `Masih ada ${kosong} soal belum dijawab. Selesai sekarang? Jawaban tidak bisa diubah lagi.`
          : "Selesai? Jawaban tidak bisa diubah lagi.";
        if (confirm(tanya)) await mpDb().ref(`rooms/${mpRoomCode}/players/${mpUid}/done`).set(true);
        break;
      }
      case "cbtend":
        if (confirm("Akhiri sekarang? Semua jawaban dibuka.")) await mpHostEndCbt();
        break;
      case "leave":
        if (!mpIsHost && mpRoom.state?.phase === "playing" && !confirm("Keluar dari room saat kuis sedang berjalan?")) return;
        mpLeave(); render(); return;
      case "answer": mpAnswer(el.dataset.letter); return;
    }
  } catch (e) {
    mpError = e?.message || String(e);
  }
  mpBusy = false;
  render();
}
