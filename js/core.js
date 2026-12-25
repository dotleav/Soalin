// Soal dimuat secara dinamis (lihat "Paket soal" di bawah), bukan di-import
// statis lagi — supaya bisa ganti-ganti paket/kategori tanpa reload halaman.
let allQuestions = [];

// ── Constants ──────────────────────────────────────────────────────────────
const LOAD_BATCH = 15; // jumlah soal yang dimuat sekaligus, biar Mode Latihan gak lag
// v2: dinaikkan supaya progres lama yang mungkin sudah "tercemar" (bocor dari
// bug lintas-paket sebelumnya) tidak ikut ke-load lagi — user mulai bersih.
const LS_KEY_PREFIX = "soalin_biasa_progress_v2";
const ACTIVE_PKG_KEY = "soalin_active_package";
const MUTE_KEY = "soalin_muted";
const THEME_KEY = "soalin_theme"; // "dark" | "light" | "p5"
const VOLUME_KEY = "soalin_volume"; // "0".."1"
const ADMIN_MODE_KEY = "soalin_admin_mode";
const OPT_SHUFFLE_KEY = "soalin_opt_shuffle";

const DIFFICULTY_CONFIG = {
  cheetah:  { label: "Cheetah",      sticker: "./images/modes/cheetah.webp",   timerSeconds: 30,  tentamen: true,  desc: "am fast boi",                                  color: "#f59e0b" },
  normal:   { label: "Orang Normal", sticker: "./images/modes/normies.webp",   timerSeconds: 60,  tentamen: true,  desc: "dasar normies",                                color: "#58a6ff" },
  folivora: { label: "Folivora",     sticker: "./images/modes/folivora.webp",  timerSeconds: 300, tentamen: true,  desc: "pasti pas ditanya jawabannya \u201Chah?\u201D",  color: "#86efac" },
  bekicot:  { label: "Bekicot",      sticker: "./images/modes/bekicot.webp",   timerSeconds: 0,   tentamen: false, desc: "mode biasa aja kalau gitu",                    color: "#c084fc" },
  minites:  { label: "minites dr Erda", icon: "./images/difficulty/squidward.png", sticker: "./images/modes/minites.webp", timerSeconds: 15, tentamen: true, desc: "Makan noh 15 detik", color: "#2dd4bf" },
  cbt:      { label: "CBT", sticker: "./images/modes/cbt.webp", timerSeconds: 0, tentamen: false, cbt: true, descHtml: "<s>Computer Based Trauma</s>", color: "#f472b6" },
};

// Ikon tingkat kesulitan: pakai gambar kalau ada `icon`, selain itu emoji.

const app = document.getElementById("app");

// ── Utils ──────────────────────────────────────────────────────────────────
function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
function escapeAttr(str) { return escapeHtml(str).replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }

// ── Audio (benar/salah) ──────────────────────────────────────────────────
// Suara bawaan: taruh file di audio/benar/ dan audio/salah/, lalu jalankan
//     npm run audio-manifest
// untuk membuat audio/manifest.js. Daftar suara, centang, dan kapan suara
// keluar (benar / salah / keduanya) ada di js/answertone.js.
// Kalau manifest.js tidak ada, suara bawaan tidak bunyi, halaman tetap jalan.
(function loadAudioManifest() {
  try {
    const s = document.createElement("script");
    s.src = "./audio/manifest.js";
    s.onload = () => {
      if (typeof answertoneBuildBuiltin === "function") {
        answertoneBuildBuiltin(window.AUDIO_MANIFEST || {});
      }
    };
    s.onerror = () => {
      console.warn("[audio] audio/manifest.js tidak ditemukan — suara bawaan tidak akan bunyi. Jalankan 'npm run audio-manifest'.");
    };
    document.head.appendChild(s);
  } catch {
    console.warn("[audio] gagal load audio/manifest.js");
  }
})();

let isMuted = localStorage.getItem(MUTE_KEY) === "true";

// Volume (0..1) — terpisah dari mute on/off, diatur lewat kartu Pengaturan.
let volume = 1;
try {
  const rawVol = parseFloat(localStorage.getItem(VOLUME_KEY));
  if (!Number.isNaN(rawVol)) volume = Math.min(1, Math.max(0, rawVol));
} catch { /* noop */ }

// Audio yang lagi/baru saja diputar — dipakai buat berhentiin paksa pas mute ditekan.
let currentAudio = null;

let optShuffleOn = false;
try { optShuffleOn = localStorage.getItem(OPT_SHUFFLE_KEY) === "1"; } catch { /* noop */ }
let optShuffleSeed = 1;
try { optShuffleSeed = Math.floor(Math.random() * 1e9) || 1; } catch { /* noop */ }

function setOptShuffle(on) {
  optShuffleOn = !!on;
  if (optShuffleOn) optShuffleSeed = Math.floor(Math.random() * 1e9) || 1;
  try { localStorage.setItem(OPT_SHUFFLE_KEY, optShuffleOn ? "1" : "0"); } catch { /* noop */ }
}

function getDisplayOptionEntries(q) {
  const entries = Object.entries((q && q.options) || {});
  if (!optShuffleOn || entries.length < 2) {
    return entries.map(([letter, text]) => ({ origLetter: letter, displayLetter: letter, text }));
  }
  const letters = ["A", "B", "C", "D", "E"];
  let h = optShuffleSeed;
  const idStr = String((q && q.id) || "");
  for (let i = 0; i < idStr.length; i++) h = (Math.imul(h, 31) + idStr.charCodeAt(i)) | 0;
  const arr = [...entries];
  for (let i = arr.length - 1; i > 0; i--) {
    h = (Math.imul(h, 1664525) + 1013904223) | 0;
    const j = Math.abs(h) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.map(([letter, text], idx) => ({
    origLetter: letter,
    displayLetter: letters[idx] || letter,
    text,
  }));
}

function isAiGradedIsian(q) {
  return !!(q && q.isIsian && q.aiGrade !== false && q.category !== "Flashcards");
}

function isIsianAnswerCorrect(q) {
  if (!q || !q.isIsian) return false;
  if (!isAiGradedIsian(q)) return true;
  const v = typeof isianVerdictOf === "function" ? isianVerdictOf(q.id) : null;
  return v ? v.verdict === "benar" : false;
}

function applyEssayAutoList(value, selStart, selEnd, opts = {}) {
  const val = String(value || "");
  if (typeof selStart !== "number" || typeof selEnd !== "number" || selStart !== selEnd) return null;
  const before = val.slice(0, selStart);
  const after = val.slice(selStart);
  const lineStart = before.lastIndexOf("\n") + 1;
  const line = before.slice(lineStart);

  if (opts.onNewline) {
    const emptyBullet = /^([ \t]*)•\s*$/.exec(line);
    if (emptyBullet && /^[^\n]*$/.test(after.split("\n")[0])) {
      return { value: val.slice(0, lineStart) + after, cursor: lineStart, handled: true };
    }
    const bulletLine = /^([ \t]*)• /.exec(line);
    if (bulletLine) {
      const ins = "\n" + bulletLine[1] + "• ";
      return { value: before + ins + after, cursor: selStart + ins.length, handled: true };
    }
    return null;
  }

  const dashMatch = /^([ \t]*)- $/.exec(line);
  if (dashMatch) {
    const repl = dashMatch[1] + "• ";
    return { value: val.slice(0, lineStart) + repl + after, cursor: lineStart + repl.length, handled: true };
  }

  if (opts.inputType === "insertLineBreak" && before.endsWith("\n")) {
    const prevEnd = selStart - 1;
    const prevStart = val.slice(0, prevEnd).lastIndexOf("\n") + 1;
    const prevLine = val.slice(prevStart, prevEnd);
    if (/^([ \t]*)•\s*$/.test(prevLine)) {
      return { value: val.slice(0, prevStart) + after, cursor: prevStart, handled: true };
    }
    const prevBullet = /^([ \t]*)• /.exec(prevLine);
    if (prevBullet) {
      const ins = prevBullet[1] + "• ";
      return { value: before + ins + after, cursor: selStart + ins.length, handled: true };
    }
  }

  return null;
}
