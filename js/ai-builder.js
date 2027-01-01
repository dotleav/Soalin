// ── AI Builder: unggah file → rekonstruksi soal (file soal) atau buat soal dari materi ──
// Semua panggilan AI lewat Cloud Function aiChat (kunci Classai hanya di server).
const AI_ENDPOINT = "https://soalin.whyutakethisusername.workers.dev";
const TURNSTILE_SITE_KEY = "0x4AAAAAAG4-iP4sxgyQWyt5";
let _turnstileReady = null;
let _turnstileWidgetId = null;

function ensureTurnstileScript() {
  if (typeof window === "undefined" || typeof document === "undefined") return Promise.resolve(false);
  if (window.location?.protocol === "app:") return Promise.resolve(false);
  if (window.turnstile) return Promise.resolve(true);
  if (_turnstileReady) return _turnstileReady;
  _turnstileReady = new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.defer = true;
    s.onload = () => resolve(!!window.turnstile);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
    setTimeout(() => resolve(!!window.turnstile), 8000);
  });
  return _turnstileReady;
}

async function getTurnstileToken() {
  if (!(await ensureTurnstileScript()) || !window.turnstile) return "";
  return new Promise((resolve) => {
    let settled = false;
    const finish = (tok) => { if (!settled) { settled = true; resolve(tok || ""); } };
    const timer = setTimeout(() => finish(""), 10000);
    let el = document.getElementById("soalin-turnstile");
    if (!el) {
      el = document.createElement("div");
      el.id = "soalin-turnstile";
      el.style.cssText = "position:fixed;bottom:8px;right:8px;z-index:9999;";
      document.body.appendChild(el);
    }
    try {
      if (_turnstileWidgetId !== null) {
        window.turnstile.reset(_turnstileWidgetId);
        const existing = window.turnstile.getResponse(_turnstileWidgetId);
        if (existing) { clearTimeout(timer); return finish(existing); }
      }
      _turnstileWidgetId = window.turnstile.render(el, {
        sitekey: TURNSTILE_SITE_KEY,
        appearance: "interaction-only",
        callback: (tok) => { clearTimeout(timer); finish(tok); },
        "error-callback": () => { clearTimeout(timer); finish(""); },
        "expired-callback": () => { clearTimeout(timer); finish(""); },
      });
    } catch {
      clearTimeout(timer);
      finish("");
    }
  });
}

const AI_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const AI_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const AI_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const UPLOADS_KEY = "uploads";
const ISIAN_VERDICT_KEY = "soalin_isian_verdict_v1";
const AI_SYS_JSON = "Balas HANYA dengan JSON valid. Tanpa penjelasan, tanpa markdown, tanpa pagar kode.";
const LETTERS5 = ["A", "B", "C", "D", "E"];
const MCQ_MODES = {
  "5": { letters: ["A", "B", "C", "D", "E"], title: "Pilihan 5 opsi" },
  "4": { letters: ["A", "B", "C", "D"], title: "Pilihan 4 opsi" },
  "tf": { letters: ["A", "B"], title: "Benar-Salah", tf: true },
};
const GEN_LABEL = { "5": "Membuat soal 5 opsi", "4": "Membuat soal 4 opsi", "tf": "Membuat soal Benar-Salah", flash: "Membuat flashcards", isian: "Membuat soal isian" };
const AI_DL_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14"/></svg>`;

// Batas pemrosesan: tiap panggilan AI memegang beberapa soal utuh (tidak pernah terpotong di tengah soal).
const RECON_BATCH = 12;     // maksimal soal per panggilan (Sonnet 5.5)
const RECON_CHARS = 14000;  // maksimal karakter per panggilan
const RECON_CONC = 3;       // panggilan AI paralel
const GEN_CAP = 80;         // maksimal soal yang dibuat dari materi
const QSTART = /^(?:(?:soal|no\.?)\s+)?(\d{1,3})(?:[.)](?=\s|$|[A-Za-z])|\s*\|)/i;  // baris pembuka soal: "12. ...", "No. 12.", atau "12 | ..."

let uploads = [];          // [{ id, name, kind: "soal"|"materi", ext, savedAt, blob }]
let uploadSel = null;      // id file yang sedang dipilih
let uploadsReady = null;   // promise: daftar upload sudah dibaca dari IndexedDB
let aiBusy = false;        // satu job AI dalam satu waktu
const isianBusyIds = new Set();
let isianVerdicts = {};
try { isianVerdicts = JSON.parse(localStorage.getItem(ISIAN_VERDICT_KEY)) || {}; } catch { isianVerdicts = {}; }

const aiUid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const aiSafeName = (s) => String(s || "kuis").replace(/[\\/:*?"<>|]+/g, "_").trim() || "kuis";
const baseName = (n) => n.replace(/\.(docx|pdf)$/i, "");

// ── Panggilan AI ──────────────────────────────────────────────────────────
async function aiCall(system, user, maxTokens = 4000, task = "chat") {
  const timeoutMs = (task === "recon" || task === "generate") ? 105000 : 40000;
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const turnstileToken = await getTurnstileToken();
      const res = await fetch(AI_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ system, user, maxTokens, task, ...(turnstileToken ? { turnstileToken } : {}) }),
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && typeof data.text === "string") return data.text;
      const retryable = res.status === 429 || res.status >= 500;
      lastErr = new Error(data.error || `AI tidak merespons (${res.status}).`);
      if (!retryable || attempt === 2) throw lastErr;
      const ra = Number(res.headers?.get?.("retry-after"));
      const waitMs = res.status === 429 && Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 4000) : 800 * (attempt + 1);
      await new Promise((r) => setTimeout(r, waitMs));
    } catch (e) {
      if (e && e.name === "AbortError") lastErr = new Error("Permintaan AI timeout, coba lagi.");
      else if (lastErr && e === lastErr) throw e;
      else lastErr = e instanceof Error ? e : new Error("Gagal menghubungi AI.");
      if (attempt === 2) throw lastErr;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastErr || new Error("Gagal menghubungi AI.");
}

async function aiCallStream(system, user, maxTokens = 1000, task = "chat", onDelta = null) {
  const timeoutMs = (task === "recon" || task === "generate") ? 105000 : 40000;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const turnstileToken = await getTurnstileToken();
    const res = await fetch(AI_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ system, user, maxTokens, task, stream: true, ...(turnstileToken ? { turnstileToken } : {}) }),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `AI tidak merespons (${res.status}).`);
    }
    const ctype = (res.headers?.get?.("content-type") || "").toLowerCase();
    if (!ctype.includes("text/event-stream") || !res.body || typeof res.body.getReader !== "function") {
      const data = await res.json().catch(() => ({}));
      if (typeof data.text === "string") {
        if (onDelta && data.text) onDelta(data.text);
        return data.text;
      }
      throw new Error(data.error || "Format balasan AI tidak valid.");
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let full = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() || "";
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (typeof delta === "string" && delta) {
            full += delta;
            if (onDelta) onDelta(full);
          }
        } catch { /* abaikan chunk SSE tidak lengkap */ }
      }
    }
    if (buf.trim().startsWith("data:")) {
      const payload = buf.trim().slice(5).trim();
      if (payload && payload !== "[DONE]") {
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (typeof delta === "string" && delta) {
            full += delta;
            if (onDelta) onDelta(full);
          }
        } catch { /* abaikan sisa buffer */ }
      }
    }
    return full;
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error("Permintaan AI timeout, coba lagi.");
    throw e instanceof Error ? e : new Error("Gagal menghubungi AI.");
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function aiJson(text) {
  const s = String(text).replace(/```(?:json)?/gi, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("Format balasan AI tidak valid.");
  const raw = s.slice(a, b + 1);
  try { return JSON.parse(raw); } catch { /* coba bersihkan koma gantung / karakter kontrol */ }
  const cleaned = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "").replace(/,\s*([}\]])/g, "$1");
  try { return JSON.parse(cleaned); } catch { throw new Error("Format balasan AI tidak valid."); }
}

// ── Baca isi file (docx / pdf) jadi baris teks; gambar → placeholder [[IMG:k]] ──
async function dumpSource(buf) {
  const read = isPdfBuffer(buf) ? await pdfDocxReader(buf) : await openZip(buf);
  const td = new TextDecoder();
  const docBytes = await read("word/document.xml");
  if (!docBytes) throw new Error("Isi dokumen tidak terbaca.");
  const doc = new DOMParser().parseFromString(td.decode(docBytes), "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("XML dokumen rusak.");

  const rels = {};
  const relBytes = await read("word/_rels/document.xml.rels");
  if (relBytes) {
    const rd = new DOMParser().parseFromString(td.decode(relBytes), "application/xml");
    for (const r of rd.getElementsByTagName("Relationship")) rels[r.getAttribute("Id")] = r.getAttribute("Target");
  }

  const images = [];
  const imgToken = async (rid) => {
    const target = rels[rid];
    if (!target) return "";
    const path = decodeURIComponent(new URL(target, "http://x/word/document.xml").pathname.slice(1));
    const bytes = await read(path);
    if (!bytes) return "";
    images.push(new Blob([bytes]));
    return `[[IMG:${images.length - 1}]]`;
  };
  const textOf = async (el) => {
    let out = "";
    for (const n of el.childNodes) {
      if (n.nodeType !== 1) continue;
      const name = n.localName;
      if (name === "t") out += n.textContent;
      else if (name === "tab") out += "\t";
      else if (name === "br") out += "\n";
      else if (name === "blip") out += await imgToken(n.getAttributeNS(AI_R, "embed"));
      else out += await textOf(n);
    }
    return out;
  };

  const body = doc.getElementsByTagNameNS(AI_W, "body")[0];
  if (!body) throw new Error("Isi dokumen tidak terbaca.");
  const lines = [];
  for (const node of body.childNodes) {
    if (node.nodeType !== 1) continue;
    if (node.localName === "p") {
      const t = (await textOf(node)).trim();
      if (t) lines.push(t);
    } else if (node.localName === "tbl") {
      for (const tr of node.getElementsByTagNameNS(AI_W, "tr")) {
        const cells = [];
        for (const tc of tr.childNodes) {
          if (tc.nodeType !== 1 || tc.localName !== "tc") continue;
          const paras = [];
          for (const p of tc.childNodes) if (p.nodeType === 1 && p.localName === "p") paras.push((await textOf(p)).trim());
          cells.push(paras.filter(Boolean).join(" / "));
        }
        if (cells.some(Boolean)) lines.push(cells.join(" | "));
      }
    }
  }
  return { lines: lines.flatMap((l) => l.split("\n").map((s) => s.trim()).filter(Boolean)), images };
}

// Soal = minimal 2 nomor soal + 2 opsi huruf, 2 baris kunci/tabel, atau bank soal bernomor tanpa opsi. Selain itu materi.
function classifyDump(lines) {
  const nums = lines.filter((l) => QSTART.test(l)).length;
  const opts = lines.filter((l) => /^(?:\([A-Ea-e]\)|[A-Ea-e][.):-])(?=\s|$)/.test(l)).length;
  const tabled = lines.filter((l) => /^(kunci|\d{1,3}\s*\|)/i.test(l)).length;
  const qMarks = lines.filter((l) => QSTART.test(l) && /\?/.test(l)).length;
  const hasAnswerCue = lines.some((l) => /^(?:bagian\s*[123]|kunci(?:\s+jawaban)?|jawaban)\b/i.test(l));
  return (nums >= 2 && opts >= 2) || tabled >= 2 || (nums >= 5 && qMarks >= 3) || (nums >= 10 && hasAnswerCue) ? "soal" : "materi";
}

// Potong teks per ±max karakter di batas baris (supaya soal tidak terpotong di tengah).
function chunkLines(lines, max = 8000) {
  const out = [];
  let cur = "";
  for (const l of lines) {
    if (cur && cur.length + l.length + 1 > max) { out.push(cur); cur = ""; }
    cur += (cur ? "\n" : "") + l;
  }
  if (cur) out.push(cur);
  return out;
}

// ── Prompt ────────────────────────────────────────────────────────────────
function reconPrompt(chunk, nos) {
  return `Rekonstruksi soal ujian kedokteran berikut ke format kuis. Keluarkan SETIAP soal dari nomor ${nos.join(", ")}, satu per satu, tanpa ada yang terlewat. Jangan menambah nomor lain, jangan membuang nomor, dan jangan membuat soal baru.

ATURAN OPSI & SOAL RUSAK (BAGIAN 2)
1. Soal dengan 3 opsi atau lebih: TIDAK rusak (rusak=false). Pertahankan opsi asli, lalu tambahkan opsi buatanmu sendiri sampai total 5 opsi (A–E).
2. Soal dengan 2 opsi: TIDAK rusak (rusak=false). Tambahkan opsi sampai total 5 (A–E).
3. Soal dengan hanya 1 opsi dan opsi itu adalah kunci: TIDAK rusak (rusak=false). Buat 4 pengecoh sendiri sampai total 5 (A–E).
4. Soal tanpa opsi di sumber, tetapi memiliki pertanyaan atau kasus klinis yang jelas dan bisa dijawab secara medis: TIDAK rusak (rusak=false). Pertahankan stem aslinya, lalu buat 5 opsi (A–E) beserta kunci dan penjelasannya.
5. Kapan rusak=true (masuk Bagian 2): HANYA jika soal benar-benar tidak bisa dijawab atau tidak membentuk pertanyaan yang utuh — misalnya hanya menyebut potongan topik/kalimat singkat (contoh: "membahas tentang diabetes", "tentang anatomi jantung"), kehilangan kalimat inti, atau bergantung pada gambar/tabel yang tidak ada di teks. Untuk kasus ini, set rusak=true, "opsi": {}, isi "stem" dengan teks asli, dan "penjelasan" dengan catatan singkat apa yang kurang.
6. Pengecoh harus masuk akal, setopik, dan tidak boleh menjadi jawaban benar kedua.

ANTI-KEBOCORAN
- Hapus semua penanda jawaban dari stem dan opsi, misalnya "(benar)", "(kunci)", "(jawaban)", tanda bintang, tanda panah, atau keterangan unik yang hanya dimiliki kunci.
- Panjang, gaya, dan tingkat detail kunci harus setara dengan pengecoh.

LAINNYA
- "kunci" berupa satu huruf A–E yang ada di "opsi".
- "penjelasanOpsi" singkat per opsi (boleh kosong). "penjelasan" singkat untuk jawaban.
- Jika kunci di sumber tidak jelas, pilih jawaban paling tepat secara medis.
- Soal yang berada di bagian "Soal Isian", "Bagian 3", atau tabel isian dengan kolom jawaban masuk ke "isian" (bukan "soal").
- Teks berisi [[IMG:k]] adalah gambar. Jika gambar termasuk bagian soal, sebutkan indeksnya di "gambarSoal" sebagai angka. Jangan memasukkan gambar ke opsi.

Format JSON:
{"soal":[{"no":1,"stem":"","gambarSoal":[],"opsi":{"A":""},"penjelasanOpsi":{"A":""},"kunci":"A","penjelasan":"","rusak":false}],"isian":[{"no":1,"soal":"","jawaban":""}]}

TEKS SUMBER:
${chunk}`;
}

const MCQ_STYLE = `Tulis setiap soal sebagai KASUS klinis singkat (vignette) dengan pertanyaan tentang diagnosis, pemeriksaan, tatalaksana, obat, mekanisme, atau langkah berikutnya. Jangan membuat pertanyaan hafalan, dan jangan memakai frasa "menurut materi".`;

function mcqPrompt(chunk, mode, q, partIdx = 0, totalParts = 1) {
  const m = MCQ_MODES[mode];
  const rule = m.tf
    ? `Buat pernyataan (bukan kasus) yang bisa benar atau salah. Opsi HANYA "A": "Benar" dan "B": "Salah". Kunci A atau B.`
    : `${MCQ_STYLE} Buat opsi ${m.letters.join(", ")}: satu kunci dan pengecoh yang masuk akal, setopik, serta setara panjang dan gayanya. Kunci tidak boleh ditandai dengan cara apa pun.`;
  const splitNote = totalParts > 1 ? `\nBagian ${partIdx + 1}/${totalParts}: pilih konsep yang berbeda agar tidak mengulang soal lain dari materi ini.` : "";
  return `Buat ${q} soal pilihan ganda dari materi berikut, tidak lebih. ${rule}${splitNote}
Setiap opsi punya "penjelasanOpsi" singkat, dan soal punya "penjelasan" singkat.
Jika materi berisi penanda gambar [[IMG:k]] yang relevan dengan soal, sertakan indeks angkanya di "gambarSoal": [k], selain itu [].
Format JSON: {"soal":[{"stem":"","gambarSoal":[],"opsi":{"A":""},"penjelasanOpsi":{"A":""},"kunci":"A","penjelasan":""}]}

MATERI:
${chunk}`;
}

const flashPrompt = (chunk, q, partIdx = 0, totalParts = 1) => `Buat ${q} flashcard dari materi berikut, tidak lebih. "depan" berisi istilah, konsep, atau pertanyaan singkat. "belakang" berisi definisi atau jawaban inti yang ringkas dengan terminologi baku. Jika kartu merujuk gambar [[IMG:k]], sertakan di "gambarSoal": [k].${totalParts > 1 ? ` Bagian ${partIdx + 1}/${totalParts}: ambil konsep berbeda.` : ""}
Format JSON: {"kartu":[{"depan":"","belakang":"","gambarSoal":[]}]}

MATERI:
${chunk}`;

const isianPrompt = (chunk, q, partIdx = 0, totalParts = 1) => `Buat ${q} soal isian singkat dari materi berikut, tidak lebih. Setiap soal menanyakan konsep inti. "jawaban" berisi kunci jawaban yang inti dan ringkas (satu istilah atau satu kalimat pendek) dengan terminologi baku. Jika soal merujuk gambar [[IMG:k]], sertakan di "gambarSoal": [k].${totalParts > 1 ? ` Bagian ${partIdx + 1}/${totalParts}: ambil konsep berbeda.` : ""}
Format JSON: {"isian":[{"soal":"","jawaban":"","gambarSoal":[]}]}

MATERI:
${chunk}`;

const ISIAN_RULES = `Tentukan verdict berdasarkan MAKNA INTI, bukan kemiripan teks literal:
- "benar": inti makna jawaban sama atau setara dengan kunci jawaban. Parafrase, perbedaan susunan kalimat, penggunaan sinonim/singkatan baku, atau format daftar/poin tetap "benar" selama poin intinya sama. JANGAN menyalahkan atau menurunkan ke "hampir" hanya karena kata-katanya berbeda.
- "hampir": arah/topiknya sudah benar, tetapi kurang lengkap (baru sebagian poin kunci terjawab) atau tingkat terminologinya berbeda (misal menyebut contoh spesifik untuk kunci berupa kelas/payung, atau sebaliknya).
- "salah": inti konsep atau maknanya keliru/berbeda dari kunci, meski ada kata yang mirip.
Contoh:
- Kunci "Visum et Repertum Psikiatrikum", jawaban "Visum et Repertum" → salah (dua hal berbeda).
- Kunci "Obat antikoagulan", jawaban "Rivaroxaban" → hampir (spesifik vs payung).
- Kunci "Menurunkan tekanan darah melalui penghambatan ACE", jawaban "- Menghambat enzim ACE\n- Tekanan darah turun" → benar (inti sama meski beda kata & format list).
Balas: {"verdict":"benar"|"hampir"|"salah","alasan":"satu kalimat singkat"}`;

// ── Normalisasi hasil AI ─────────────────────────────────────────────────
// Ambil opsi huruf valid, urut A–E. Null kalau kunci tidak ada di opsi atau opsi < 2.
function normMcq(s, letters) {
  const raw = s.opsi || {}, rawExpl = s.penjelasanOpsi || {};
  const opsi = {}, expl = {};
  for (const L of letters) {
    const key = Object.keys(raw).find((k) => String(k).trim().toUpperCase() === L);
    const t = key !== undefined ? String(raw[key] ?? "").trim() : "";
    if (!t) continue;
    opsi[L] = t;
    const ek = Object.keys(rawExpl).find((k) => String(k).trim().toUpperCase() === L);
    const e = ek !== undefined ? String(rawExpl[ek] ?? "").trim() : "";
    if (e) expl[L] = e;
  }
  const kunci = String(s.kunci || "").trim().toUpperCase();
  if (Object.keys(opsi).length < 2 || !opsi[kunci]) return null;
  return { opsi, expl, kunci };
}

function mcqQuestion(id, stem, m, questionImages, explanation) {
  return {
    id, category: "", question: stem, questionImages, options: m.opsi, optionExplanations: m.expl,
    answer: m.kunci, explanation: explanation || "", explanationImages: [], isBroken: false,
  };
}

// Hasil rekonstruksi → daftar soal kuis + blobs gambar (indeks sama dengan format convert.js).
function reconBuild(soal, isian, images) {
  const blobs = [], map = new Map();
  const imgRef = (k) => {
    const i = Number(k);
    if (!images[i]) return null;
    if (!map.has(i)) { map.set(i, blobs.length); blobs.push(images[i]); }
    return map.get(i);
  };
  const qNo = (v) => Number(String(v ?? "").match(/\d+/)?.[0] || 0);
  const byNo = (a, b) => qNo(a.no) - qNo(b.no);
  const seen = new Set(), seenI = new Set(), normal = [], broken = [], isianQs = [], nos = new Set();

  for (const s of [...soal].sort(byNo)) {
    const no = qNo(s.no);
    if (!no || seen.has(no)) continue;
    seen.add(no); nos.add(no);
    const stem = String(s.stem || "").trim();
    const m = s.rusak || !stem ? null : normMcq(s, LETTERS5);
    if (!m) {
      broken.push({ id: `Q${no}`, category: "Soal Rusak", question: stem, questionImages: (s.gambarSoal || []).map(imgRef).filter((x) => x !== null), options: {}, optionExplanations: {}, answer: "", explanation: String(s.penjelasan || "").trim(), explanationImages: [], isBroken: true });
      continue;
    }
    const imgs = (s.gambarSoal || []).map(imgRef).filter((x) => x !== null);
    normal.push(mcqQuestion(`Q${no}`, stem, m, imgs, s.penjelasan));
  }
  for (const s of [...isian].sort(byNo)) {
    const no = qNo(s.no), soalTxt = String(s.soal || "").trim();
    if (!no || !soalTxt || seenI.has(no) || seen.has(no)) continue;
    seenI.add(no); nos.add(no);
    const imgs = (s.gambarSoal || []).map(imgRef).filter((x) => x !== null);
    isianQs.push({ id: `QI${no}`, category: "Soal Isian", question: soalTxt, questionImages: imgs, options: {}, answer: String(s.jawaban || "").trim(), explanation: "", explanationImages: [], isBroken: false, isIsian: true, aiGrade: true });
  }
  const questions = [...normal, ...broken, ...isianQs];
  return { questions, blobs, nos, counts: { normal: normal.length, broken: broken.length, isian: isianQs.length } };
}

// ── Pemecahan soal per nomor, lalu pemanggilan AI per kelompok soal utuh ──
// Blok soal = satu baris bernomor + semua baris sesudahnya sampai nomor berikutnya.
// Soal tidak pernah terpotong di tengah, dan soal yang gagal tidak dibuang diam-diam.
function splitQuestionBlocks(lines) {
  const blocks = [], pre = [], used = new Set();
  let maxNo = 0;
  for (const l of lines) {
    const m = l.match(QSTART);
    if (m) {
      let no = Number(m[1]);
      let line = l;
      if (used.has(no)) {
        no = maxNo + 1;
        line = l.replace(QSTART, (full, num) => full.replace(num, String(no)));
      }
      used.add(no);
      if (no > maxNo) maxNo = no;
      blocks.push({ no, lines: [line] });
    }
    else if (blocks.length) blocks[blocks.length - 1].lines.push(l);
    else pre.push(l);
  }
  if (blocks.length && pre.length) blocks[0].lines.unshift(...pre);
  return blocks;
}

// Kelompokkan blok utuh: tiap kelompok maksimal maxQ soal dan maxChars karakter.
function groupBlocks(blocks, maxQ = RECON_BATCH, maxChars = RECON_CHARS) {
  const out = [];
  let cur = [], len = 0;
  for (const b of blocks) {
    const size = b.lines.join("\n").length + 1;
    if (cur.length && (cur.length >= maxQ || len + size > maxChars)) { out.push(cur); cur = []; len = 0; }
    cur.push(b);
    len += size;
  }
  if (cur.length) out.push(cur);
  return out;
}

// Jalankan fn untuk tiap item, paling banyak `limit` sekaligus.
async function poolRun(items, limit, fn) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

// Satu panggilan AI untuk satu kelompok. Hanya nomor yang diminta yang diterima.
async function reconBatchOnce(batch) {
  const nos = [...new Set(batch.map((b) => b.no))];
  const text = batch.map((b) => b.lines.join("\n")).join("\n");
  const j = aiJson(await aiCall(AI_SYS_JSON, reconPrompt(text, nos), 16000, "recon"));
  const want = new Set(nos);
  const qNo = (v) => Number(String(v ?? "").match(/\d+/)?.[0] || 0);
  const keep = (arr) => (Array.isArray(arr) ? arr : []).map((s) => ({ ...s, no: qNo(s?.no) })).filter((s) => want.has(s.no));
  return { soal: keep(j.soal), isian: keep(j.isian) };
}

async function reconRun(dump, progress) {
  const blocks = splitQuestionBlocks(dump.lines);
  if (!blocks.length) throw new Error("Tidak ada nomor soal yang terbaca dari file ini.");
  const soal = [], isian = [], got = new Set();
  const take = (r) => {
    for (const s of [...r.soal, ...r.isian]) got.add(Number(s.no));
    soal.push(...r.soal);
    isian.push(...r.isian);
  };

  const batches = groupBlocks(blocks);
  let done = 0, failed = 0, firstErr = null;
  progress(`Merekonstruksi bagian 0/${batches.length}…`);
  await poolRun(batches, RECON_CONC, async (b) => {
    try {
      take(await reconBatchOnce(b));
    } catch (e) {
      if (b.length > 1) {
        const mid = Math.ceil(b.length / 2);
        let okAny = false;
        for (const sub of [b.slice(0, mid), b.slice(mid)]) {
          if (!sub.length) continue;
          try { take(await reconBatchOnce(sub)); okAny = true; }
          catch (subErr) { firstErr ??= subErr; }
        }
        if (!okAny) failed++;
      } else {
        failed++;
        firstErr ??= e;
      }
    }
    progress(`Merekonstruksi bagian ${++done}/${batches.length}…`);
  });
  if (failed === batches.length) throw firstErr;

  // Nomor yang belum kembali dari AI: ulangi dengan kelompok lebih kecil, lalu 1-per-1 jika masih ada.
  const missing = blocks.filter((b) => !got.has(b.no));
  if (missing.length) {
    progress(`Mengulang ${missing.length} soal yang belum terbaca…`);
    await poolRun(groupBlocks(missing, 2, 3500), RECON_CONC, async (b) => {
      try { take(await reconBatchOnce(b)); } catch { /* dicoba ulang satuan di bawah */ }
    });
    const stillMissing = blocks.filter((b) => !got.has(b.no));
    if (stillMissing.length) {
      await poolRun(groupBlocks(stillMissing, 1, 3500), RECON_CONC, async (b) => {
        try { take(await reconBatchOnce(b)); } catch { /* dihitung sebagai belum terbaca di bawah */ }
      });
    }
  }

  // Yang tetap tidak terbaca tidak dibuang: masuk sebagai soal rusak berisi teks aslinya.
  const leftover = blocks.filter((b) => !got.has(b.no));
  for (const b of leftover) {
    const raw = b.lines.join("\n");
    soal.push({
      no: b.no,
      stem: raw.replace(/\[\[IMG:\d+\]\]/g, "").split("\n").map((x) => x.trim()).filter(Boolean).join(" / "),
      gambarSoal: [...raw.matchAll(/\[\[IMG:(\d+)\]\]/g)].map((m) => Number(m[1])),
      rusak: true,
      penjelasan: "Belum terbaca otomatis. Periksa teks soal asli.",
    });
  }
  return { soal, isian, leftover: leftover.length };
}

// Bagi kuota (maks. GEN_CAP) merata ke seluruh materi. Kalau bagian lebih banyak dari kuota,
// bagian yang dipakai diambil merata dari awal sampai akhir materi.
function materiPlan(chunks, cap = GEN_CAP) {
  if (!chunks.length) return [];
  const n = Math.min(chunks.length, cap);
  const base = Math.floor(cap / n), extra = cap % n;
  return Array.from({ length: n }, (_, i) => ({
    c: chunks[Math.floor((i * chunks.length) / n)],
    q: base + (i < extra ? 1 : 0),
  }));
}

async function materiRun(dump, mkPrompt, progress) {
  const all = chunkLines(dump.lines, 5000);
  const cap = Math.min(GEN_CAP, Math.max(8, all.length * 6));
  const basePlan = materiPlan(all, cap);
  const plan = [];
  for (const item of basePlan) {
    const totalParts = Math.ceil(item.q / 12);
    let rem = item.q, partIdx = 0;
    while (rem > 0) {
      const q = Math.min(12, rem);
      plan.push({ c: item.c, q, partIdx: partIdx++, totalParts });
      rem -= q;
    }
  }
  const parts = [];
  let done = 0, failed = 0, firstErr = null;
  await poolRun(plan, RECON_CONC, async ({ c, q, partIdx, totalParts }, i) => {
    try { parts[i] = aiJson(await aiCall(AI_SYS_JSON, mkPrompt(c, q, partIdx, totalParts), Math.min(16000, 1000 * q + 1500), "generate")); }
    catch (e) { failed++; firstErr ??= e; }
    progress(`Membuat soal ${++done}/${plan.length}…`);
  });
  if (failed === plan.length && firstErr) throw firstErr;
  return { parts: parts.filter(Boolean), sampled: all.length > basePlan.length };
}

// ── Simpan kuis hasil AI sebagai Custom Quiz (memakai jalur IndexedDB yang sama dengan .docx) ──
async function saveBuiltQuiz(title, questions, blobs) {
  const rec = { id: aiUid(), title, questions, blobs, savedAt: Date.now() };
  let saved = true;
  await idb("readwrite", (st) => st.put(rec, "cq:" + rec.id)).catch(() => { saved = false; });
  customQuizzes.unshift({ ...customMeta(rec, "cq:" + rec.id), transient: !saved });
  await saveCustomIndex();
  clearCustomProgress(rec.id);
  return rec;
}

// ── Job: rekonstruksi file soal ──────────────────────────────────────────
async function jobRekon(u, progress) {
  const dump = await dumpSource(await u.blob.arrayBuffer());
  const res = await reconRun(dump, progress);
  const built = reconBuild(res.soal, res.isian, dump.images);
  if (!built.questions.length) throw new Error("Tidak ada soal yang bisa dibaca dari file ini.");
  const rec = await saveBuiltQuiz(`${baseName(u.name)} (rekonstruksi)`, built.questions, built.blobs);
  const c = built.counts;
  const msg = `${c.normal} soal${c.broken ? ` + ${c.broken} soal rusak` : ""}${c.isian ? ` + ${c.isian} soal isian` : ""}.` +
    (res.leftover ? ` [warn] ${res.leftover} soal belum terbaca otomatis, ditandai rusak.` : "");
  return { rec, msg };
}

// ── Job: buat soal dari materi ───────────────────────────────────────────
async function jobMateri(u, kind, progress) {
  const dump = await dumpSource(await u.blob.arrayBuffer());
  const mk = kind === "flash" ? flashPrompt : kind === "isian" ? isianPrompt : (c, q, pi, tp) => mcqPrompt(c, kind, q, pi, tp);
  const { parts, sampled } = await materiRun(dump, mk, progress);
  const questions = [], blobs = [], imgMap = new Map(), seenStems = new Set();
  const imgRef = (k) => {
    const i = Number(k);
    if (!dump.images[i]) return null;
    if (!imgMap.has(i)) { imgMap.set(i, blobs.length); blobs.push(dump.images[i]); }
    return imgMap.get(i);
  };
  const imgsOf = (arr) => (Array.isArray(arr) ? arr : []).map(imgRef).filter((x) => x !== null);
  const nextId = (p) => `${p}${questions.length + 1}`;
  const isUnique = (txt) => {
    const k = txt.toLowerCase().replace(/\s+/g, " ");
    if (!k || seenStems.has(k)) return false;
    seenStems.add(k);
    return true;
  };
  for (const p of parts) {
    if (kind === "flash") {
      for (const k of p.kartu || []) {
        const d = String(k.depan || "").trim(), b = String(k.belakang || "").trim();
        if (d && b && isUnique(d)) questions.push({ id: nextId("QI"), category: "Flashcards", question: d, questionImages: imgsOf(k.gambarSoal), options: {}, answer: b, explanation: "", explanationImages: [], isBroken: false, isIsian: true, aiGrade: false });
      }
    } else if (kind === "isian") {
      for (const s of p.isian || []) {
        const q = String(s.soal || "").trim(), a = String(s.jawaban || "").trim();
        if (q && a && isUnique(q)) questions.push({ id: nextId("QI"), category: "Soal Isian", question: q, questionImages: imgsOf(s.gambarSoal), options: {}, answer: a, explanation: "", explanationImages: [], isBroken: false, isIsian: true, aiGrade: true });
      }
    } else {
      for (const s of p.soal || []) {
        const stem = String(s.stem || "").trim();
        const m = stem ? normMcq(s, MCQ_MODES[kind].letters) : null;
        if (m && isUnique(stem)) questions.push(mcqQuestion(nextId("Q"), stem, m, imgsOf(s.gambarSoal), s.penjelasan));
      }
    }
  }
  questions.splice(GEN_CAP);
  if (!questions.length) throw new Error("AI tidak menghasilkan soal dari materi ini.");
  const title = `${baseName(u.name)} — ${kind === "flash" ? "Flashcards" : kind === "isian" ? "Soal isian" : MCQ_MODES[kind].title}`;
  const rec = await saveBuiltQuiz(title, questions, blobs);
  const msg = `${questions.length} soal dibuat.` + (sampled ? " Soal diambil merata dari seluruh materi." : "");
  return { rec, msg };
}

// ── Jalankan job (satu per waktu), tampilkan progres lewat dropMsg, lalu mainkan kuis hasilnya ──
async function runAi(label, job) {
  if (aiBusy) return;
  aiBusy = true; pickerOpen = true; dropMsg = `[wait] ${label}…`; render();
  try {
    const { rec, msg } = await job((m) => { dropMsg = `[wait] ${m}`; render(); });
    dropMsg = `[ok] ${msg}`;
    await selectPackage(customPkg(rec));
    pickerOpen = msg.includes("[warn]");
  } catch (e) {
    dropMsg = `[err] ${e.message}`;
  } finally {
    aiBusy = false;
    render();
  }
}

// ── Daftar upload (IndexedDB, key "uploads") ──────────────────────────────
function loadUploadsOnce() {
  uploadsReady ??= idb("readonly", (st) => st.get(UPLOADS_KEY))
    .then((list) => { uploads = list || []; })
    .catch(() => {});
  return uploadsReady;
}
const saveUploads = () => idb("readwrite", (st) => st.put(uploads, UPLOADS_KEY));

// Unggah / seret-lepas: simpan file asli, deteksi jenis (soal / materi), pilih file itu.
async function handleUpload(fileList) {
  const files = [...fileList].filter((f) => /\.(docx|pdf)$/i.test(f.name));
  pickerOpen = true;
  if (!files.length) { dropMsg = "[warn] Pilih file Word (.docx) atau PDF (.pdf)."; render(); return; }
  await loadUploadsOnce();
  const msgs = [];
  for (const file of files) {
    dropMsg = [...msgs, `[wait] Membaca ${file.name}…`].join("\n"); render();
    try {
      const buf = await file.arrayBuffer();
      const dump = await dumpSource(buf);
      if (!dump.lines.length) throw new Error("isi file kosong.");
      const kind = classifyDump(dump.lines);
      const item = { id: aiUid(), name: file.name, kind, ext: file.name.split(".").pop().toLowerCase(), savedAt: Date.now(), blob: new Blob([buf], { type: file.type }) };
      uploads.unshift(item);
      uploadSel = item.id;
      msgs.push(`[ok] ${file.name}: terdeteksi sebagai ${kind === "soal" ? "file soal" : "materi"}`);
    } catch (e) {
      msgs.push(`[err] ${file.name}: ${e.message}`);
    }
  }
  await saveUploads().catch(() => {});
  dropMsg = msgs.join("\n");
  render();
}

function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Blok dokumen dari baris teks (materi). Gambar placeholder [[IMG:k]] jadi gambar sungguhan.
async function dumpBlocks(lines, images, blocks, cache) {
  for (const line of lines) {
    const parts = line.split(/\[\[IMG:(\d+)\]\]/);
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 0) { if (parts[i].trim()) blocks.push({ type: "p", text: parts[i] }); continue; }
      const im = await cachedPng(images, Number(parts[i]), cache);
      if (im) blocks.push({ type: "img", ...im });
    }
  }
}

async function cachedPng(list, i, cache) {
  if (!cache.has(i)) cache.set(i, list[i] ? await docxPngFromBlob(list[i]) : null);
  return cache.get(i);
}

// Kuis → .docx dengan format template Soalin (Bagian 1 / 2 / 3).
async function quizDocxBlob(rec) {
  const blocks = [], cache = new Map();
  const normal = rec.questions.filter((q) => !q.isBroken && !q.isIsian);
  const broken = rec.questions.filter((q) => q.isBroken);
  const isian = rec.questions.filter((q) => q.isIsian);
  let n = 0;
  blocks.push({ type: "p", text: "Bagian 1", bold: true });
  for (const q of normal) {
    n++;
    blocks.push({ type: "p", text: `${n}. ${q.question}` });
    for (const i of q.questionImages || []) {
      const im = await cachedPng(rec.blobs, i, cache);
      if (im) blocks.push({ type: "img", ...im });
    }
    for (const L of Object.keys(q.options || {}).sort()) {
      const e = q.optionExplanations?.[L];
      blocks.push({ type: "p", text: `${L}. ${q.options[L]}${e ? ` {${e}}` : ""}` });
    }
    blocks.push({ type: "p", text: `Kunci: ${q.answer}` });
    if (q.explanation) blocks.push({ type: "p", text: `Penjelasan: ${q.explanation}` });
    blocks.push({ type: "p", text: "" });
  }
  if (broken.length) {
    blocks.push({ type: "p", text: "Bagian 2", bold: true });
    blocks.push({ type: "table", header: ["No", "Soal Asli", "Penjelasan"], rows: broken.map((q) => [++n, q.question, q.explanation]) });
  }
  if (isian.length) {
    blocks.push({ type: "p", text: "Bagian 3", bold: true });
    blocks.push({ type: "table", header: ["No", "Soal", "Jawaban"], rows: isian.map((q) => [++n, q.question, q.answer]) });
  }
  return buildDocx(blocks);
}

async function downloadQuizById(recId) {
  return downloadSoalinById(recId);
}

// Semua unduhan dari Soalin diubah menjadi .soalin (bukan .docx / .csv).
async function downloadUpload(u) {
  try {
    const title = baseName(u.name || "soalin");
    const password = promptSoalinExportPassword(title);
    if (password === null) return;
    let rec;
    if (u.ext === "soalin") {
      const buf = await u.blob.arrayBuffer();
      if (!password && !isSoalinPasswordProtected(buf)) {
        return triggerSoalinDownload(u.blob, title);
      }
      const decoded = await decodeSoalinFile(buf);
      rec = { title: decoded.title || title, tag: decoded.tag || "", questions: decoded.questions, blobs: decoded.blobs };
    } else {
      const converted = await convertDocx(await u.blob.arrayBuffer());
      if (!converted.questions || !converted.questions.length) {
        throw new Error("Tidak ada soal terdeteksi untuk dikonversi ke .soalin.");
      }
      rec = { title, tag: "", questions: converted.questions, blobs: converted.blobs || [] };
    }
    const blob = await encodeSoalinFile(rec, { password });
    triggerSoalinDownload(blob, title);
  } catch (e) {
    dropMsg = `[err] Unduh gagal: ${e.message}`; pickerOpen = true; render();
  }
}

async function deleteUpload(id) {
  const u = uploads.find((x) => x.id === id);
  if (!u || !confirm(`Hapus "${u.name}" dari daftar?`)) return;
  uploads = uploads.filter((x) => x.id !== id);
  if (uploadSel === id) uploadSel = null;
  await saveUploads().catch(() => {});
  render();
}

// ── Penilaian isian oleh AI ──────────────────────────────────────────────
async function gradeIsian(q, answer) {
  const user = `Soal: ${q.question}\nKunci jawaban: ${q.answer}\nJawaban peserta: ${answer}\n\n${ISIAN_RULES}`;
  const j = aiJson(await aiCall(`Penilai isian kedokteran. Nilai makna inti (terima parafrase/poin yang benar). ${AI_SYS_JSON}`, user, 200, "grade"));
  const verdict = String(j.verdict || "").toLowerCase();
  if (!["benar", "hampir", "salah"].includes(verdict)) throw new Error("Penilaian AI tidak valid.");
  return { verdict, alasan: String(j.alasan || "").trim() };
}

const isianKey = (qid) => `${activePackage?.id || ""}::${qid}`;
const isianVerdictOf = (qid) => isianVerdicts[isianKey(qid)] || null;
function setIsianVerdict(qid, v) {
  isianVerdicts[isianKey(qid)] = v;
  try { localStorage.setItem(ISIAN_VERDICT_KEY, JSON.stringify(isianVerdicts)); } catch { /* noop */ }
}

const ISIAN_TAG = { benar: ["ok", "check", "Benar"], hampir: ["warn", "warning", "Hampir benar"], salah: ["bad", "close", "Salah"] };
// Label hasil kartu isian. Isian tanpa AI (flashcards) tetap "Benar" seperti sebelumnya.
function isianVerdictTag(q) {
  const v = isianVerdictOf(q.id);
  const ai = typeof isAiGradedIsian === "function" ? isAiGradedIsian(q) : !!(q && q.aiGrade);
  if (!v) return ai ? "" : `<span class="icon ok">${svgIcon("check")}</span> <span class="isianCorrectLabel">Benar</span>`;
  const [cls, icon, label] = ISIAN_TAG[v.verdict] || ISIAN_TAG.salah;
  return `<span class="icon ${cls}">${svgIcon(icon)}</span> <span class="isianCorrectLabel">${label}</span>${v.alasan ? ` <span class="isianWhy">${escapeHtml(v.alasan)}</span>` : ""}`;
}

// ── UI: area upload + panel spec (tombol, bukan chat) ─────────────────────
function renderUploadPanel() {
  if (!uploadsReady) loadUploadsOnce().then(() => render());
  const cur = uploads.find((u) => u.id === uploadSel);
  const rows = uploads.map((u) => `
      <div class="aiUploadRow${u.id === uploadSel ? " active" : ""}">
        <button class="aiUploadPick" data-ai="pick" data-id="${escapeAttr(u.id)}">
          <span class="aiKind ${u.kind}">${u.kind === "soal" ? "Soal" : "Materi"}</span>
          <span class="pkgTitle">${escapeHtml(u.name)}</span>
        </button>
        <button class="resetBtn" data-ai="dl" data-id="${escapeAttr(u.id)}" title="Unduh .docx">${AI_DL_ICON}</button>
        <button class="resetBtn customDelBtn" data-ai="del" data-id="${escapeAttr(u.id)}" title="Hapus">${svgIcon("trash")}</button>
      </div>`).join("");
  return `
      ${rows ? `<div class="aiUploads">${rows}</div>` : ""}
      ${cur ? renderSpecPanel(cur) : ""}`;
}

function renderAiDropZone() {
  return `
        <input type="file" id="docxInput" accept=".docx,.pdf" multiple hidden>
        <label class="dropZone aiDropZone" for="docxInput" data-drop="ai">
          <span class="dropIcon">${svgIcon("sparkle")}</span>
          <span class="dropTitle">Buat/perbaiki soal pakai AI</span>
          <span class="dropSub">Drag &amp; drop</span>
          <span class="dropFormats"><code>.docx</code><code>.pdf</code></span>
          <span class="dropGuide">Masukan soal atau materi yang <strong>belum</strong> sesuai template</span>
        </label>`;
}

function renderSpecPanel(u) {
  const dis = aiBusy ? " disabled" : "";
  if (u.kind === "soal") {
    return `
      <div class="aiSpec">
        <div class="aiSpecRow">
          <button class="aiSpecBtn primary" data-ai="rekon" data-id="${escapeAttr(u.id)}"${dis}>Buat dan Rekonstruksi kuis</button>
          <button class="aiSpecBtn" disabled>Pemilihan opsi</button>
          <button class="aiSpecBtn" disabled>Flashcards</button>
          <button class="aiSpecBtn" disabled>Soal isian</button>
        </div>
        <p class="aiLocked">File ini adalah file soal, opsi yang tersedia hanyalah buat dan rekonstruksi.</p>
      </div>`;
  }
  const gen = (kind, label) => `<button class="aiSpecBtn" data-ai="gen" data-kind="${kind}" data-id="${escapeAttr(u.id)}"${dis}>${label}</button>`;
  return `
      <div class="aiSpec">
        <div class="aiSpecRow">
          <span class="aiSpecLabel">Pemilihan opsi:</span>
          ${gen("5", "5 opsi (A–E)")}${gen("4", "4 opsi (A–D)")}${gen("tf", "Benar / Salah")}
        </div>
        <div class="aiSpecRow">
          ${gen("flash", "Flashcards")}${gen("isian", "Soal isian")}
        </div>
      </div>`;
}

// Delegasi klik / ganti file (panel dirender ulang, jadi tidak pakai listener per elemen).
document.addEventListener("change", (e) => {
  const run = { docxInput: handleUpload, customInput: handleDocx }[e.target.id];
  if (!run) return;
  const files = [...e.target.files];
  e.target.value = "";
  if (files.length) run(files);
});

document.addEventListener("click", (e) => {
  const dl = e.target.closest?.("[data-dl-quiz]");
  if (dl) { downloadQuizById(dl.dataset.dlQuiz); return; }
  const dlS = e.target.closest?.("[data-dl-soalin]");
  if (dlS) { downloadSoalinById(dlS.dataset.dlSoalin); return; }
  const b = e.target.closest?.("[data-ai]");
  if (!b || b.disabled) return;
  const u = uploads.find((x) => x.id === b.dataset.id);
  switch (b.dataset.ai) {
    case "pick": uploadSel = b.dataset.id; render(); break;
    case "dl": if (u) downloadUpload(u); break;
    case "del": deleteUpload(b.dataset.id); break;
    case "rekon": if (u) runAi("Merekonstruksi soal", (p) => jobRekon(u, p)); break;
    case "gen": if (u) runAi(GEN_LABEL[b.dataset.kind], (p) => jobMateri(u, b.dataset.kind, p)); break;
  }
});

// ── Tanya AI: interface chat hemat token per kartu soal ───────────────────
const AI_EXPLAIN_KEY = "soalin_ai_explain_v1";
const AI_SUGGEST_EXPLAIN = "Jelaskan pertanyaan ini";
let aiExplainCache = {};
try { aiExplainCache = JSON.parse(localStorage.getItem(AI_EXPLAIN_KEY)) || {}; } catch { aiExplainCache = {}; }
const aiExplainBusy = new Set();
const aiChatOpen = new Set();
const aiExplainErrors = {};

const aiExplainKey = (qid) => `${activePackage?.id || ""}::${qid}`;
function aiExplainThreadOf(qid) {
  const raw = aiExplainCache[aiExplainKey(qid)];
  if (!raw) return [];
  if (typeof raw === "string") return raw.trim() ? [{ role: "assistant", text: raw.trim() }] : [];
  return Array.isArray(raw) ? raw.filter((m) => m && typeof m.text === "string" && m.text.trim()) : [];
}
const aiExplainOf = (qid) => {
  const t = aiExplainThreadOf(qid);
  return t.length ? t[0].text : "";
};

function saveAiExplainCache() {
  const keys = Object.keys(aiExplainCache);
  while (keys.length > 60) delete aiExplainCache[keys.shift()];
  try { localStorage.setItem(AI_EXPLAIN_KEY, JSON.stringify(aiExplainCache)); } catch { /* noop */ }
}

function openAiChat(qid) {
  if (!qid) return;
  aiChatOpen.add(qid);
  render();
}

function aiQuestionContext(q, qid) {
  const opts = Object.entries(q.options || {}).map(([k, v]) => `${k}. ${v}`).join("\n");
  let chosen = "";
  if (typeof quizMode !== "undefined" && quizMode === "tentamen" && Array.isArray(tentamenQuestions) && Array.isArray(tentamenAnswers)) {
    const tIdx = tentamenQuestions.findIndex((x) => x && x.id === qid);
    if (tIdx >= 0 && typeof tentamenAnswers[tIdx] === "string" && tentamenAnswers[tIdx] !== "skipped") chosen = tentamenAnswers[tIdx];
  } else if (typeof biasaAnswersMap === "object" && biasaAnswersMap) {
    chosen = biasaAnswersMap[qid] || "";
  }
  const shortExp = q.explanation ? String(q.explanation).slice(0, 220) : "";
  const ctx = `Soal: ${q.question}\n${opts ? `Opsi:\n${opts}\n` : ""}Kunci: ${q.answer}${chosen ? ` | Jawab: ${chosen}` : ""}${shortExp ? `\nNote: ${shortExp}` : ""}`;
  return { ctx, hasOpts: !!opts };
}

function askAiExplain(qid) {
  // Tidak otomatis memanggil API tutor; hanya buka chat.
  openAiChat(qid);
}

async function sendAiChat(qid, userText) {
  const msg = String(userText || "").trim();
  const q = allQuestions.find((x) => x.id === qid);
  if (!q || !msg || aiExplainBusy.has(qid)) return;
  const key = aiExplainKey(qid);
  const prev = aiExplainThreadOf(qid);
  delete aiExplainErrors[key];
  aiChatOpen.add(qid);
  aiExplainCache[key] = [...prev, { role: "user", text: msg }].slice(-20);
  aiExplainBusy.add(qid);
  render();
  try {
    const { ctx } = aiQuestionContext(q, qid);
    const history = prev.slice(-4).map((m) => `${m.role === "user" ? "U" : "A"}: ${String(m.text).slice(0, 300)}`).join("\n");
    const prompt = `${ctx}${history ? `\n\nChat:\n${history}` : ""}\n\nU: ${msg}\nJawab singkat (maks 120 kata).`;
    const updateStreamBubble = (partial) => {
      if (typeof document === "undefined") return;
      const wrap = Array.from(document.querySelectorAll("[data-ai-msgs-qid]")).find((el) => el.getAttribute("data-ai-msgs-qid") === String(qid));
      if (!wrap) return;
      const typing = wrap.querySelector(".aiChatTyping");
      if (typing) typing.remove();
      let bubble = wrap.querySelector(".aiChatBubble.assistant.streaming");
      if (!bubble) {
        bubble = document.createElement("div");
        bubble.className = "aiChatBubble assistant streaming";
        wrap.appendChild(bubble);
      }
      bubble.innerHTML = typeof formatAiTextHtml === "function" ? formatAiTextHtml(partial) : partial;
    };
    const text = await aiCallStream("Tutor kedokteran. Jawab singkat, akurat, bahasa Indonesia. Tanpa heading besar.", prompt, 350, "chat", updateStreamBubble);
    const clean = String(text || "").trim();
    if (!clean) throw new Error("Balasan AI kosong.");
    aiExplainCache[key] = [...aiExplainThreadOf(qid), { role: "assistant", text: clean }].slice(-20);
    saveAiExplainCache();
  } catch (e) {
    aiExplainCache[key] = prev;
    aiExplainErrors[key] = `Gagal mengirim pesan: ${e.message}`;
  } finally {
    aiExplainBusy.delete(qid);
    render();
  }
}
