const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

test("getDisplayOptionEntries mengacak urutan tampilan opsi sambil menjaga origLetter", () => {
  const store = new Map();
  const ctx = {
    document: { head: { appendChild() {} }, getElementById: () => null },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, "js/core.js"), "utf8"), ctx);

  const q = { id: "Q1", options: { A: "Satu", B: "Dua", C: "Tiga", D: "Empat", E: "Lima" } };
  ctx.setOptShuffle(false);
  const ordered = ctx.getDisplayOptionEntries(q);
  assert.deepEqual([...ordered.map((x) => x.origLetter)], ["A", "B", "C", "D", "E"]);
  assert.deepEqual([...ordered.map((x) => x.displayLetter)], ["A", "B", "C", "D", "E"]);

  ctx.setOptShuffle(true);
  const shuffled = ctx.getDisplayOptionEntries(q);
  assert.equal(shuffled.length, 5);
  assert.deepEqual([...shuffled.map((x) => x.displayLetter)], ["A", "B", "C", "D", "E"]);
  assert.deepEqual([...shuffled.map((x) => x.origLetter)].sort(), ["A", "B", "C", "D", "E"]);
});

test("SM-2 SRS menghitung interval Lagi (1 mnt), Sulit (1 jam+), dan Mudah (1 hari+)", () => {
  const src = fs.readFileSync(path.join(root, "js/state.js"), "utf8");
  const idx = src.indexOf("// ── Spaced Repetition (SM-2)");
  const end = src.indexOf("// ── Drill Soal Salah", idx);
  const store = new Map();
  const ctx = {
    activePackage: { id: "pkg-1" },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(src.slice(idx, end), ctx);

  const r1 = ctx.srsRate("Q1", 1);
  assert.equal(r1.intervalMin, 1);
  const r3 = ctx.srsRate("Q1", 3);
  assert.equal(r3.intervalMin, 60);
  const r5 = ctx.srsRate("Q1", 5);
  assert.equal(r5.intervalMin, 4320);
  assert.equal(ctx.srsIsDue("Q1", r5.due + 1000), true);
  assert.equal(ctx.srsIsDue("Q1", r5.due - 1000), false);
});

test("mpMostMissedHtml merangkum soal dengan jumlah salah terbanyak di akhir room Mabar", () => {
  const src = fs.readFileSync(path.join(root, "js/render-multiplayer.js"), "utf8");
  const start = src.indexOf("function mpMostMissedHtml(");
  const end = src.indexOf("function renderMpEnded(");
  const ctx = {
    escapeHtml: (s) => String(s),
    mpRoom: {
      players: { u1: { name: "A" }, u2: { name: "B" }, u3: { name: "C" } },
      questions: [{ question: "Soal satu" }, { question: "Soal dua" }],
      reveal: [{ answer: "A" }, { answer: "B" }],
      answers: {
        0: { u1: "A", u2: "B", u3: "C" }, // 2/3 salah
        1: { u1: "B", u2: "B", u3: "B" }, // 0/3 salah
      },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(src.slice(start, end), ctx);
  const html = ctx.mpMostMissedHtml(5);
  assert.ok(html.includes("#1"));
  assert.ok(html.includes("2/3 salah"));
  assert.ok(!html.includes("#2"));
});

test("renderQuestionCard mendukung eliminasi opsi di semua mode (Latihan, Tentamen, CBT, Mabar)", () => {
  const stateSrc = fs.readFileSync(path.join(root, "js/state.js"), "utf8");
  const eStart = stateSrc.indexOf("// ── Eliminasi opsi");
  const eEnd = stateSrc.indexOf("// ── Target Harian", eStart);
  const cardsSrc = fs.readFileSync(path.join(root, "js/render-cards.js"), "utf8");

  const ctx = {
    window: { _dkOn: () => false },
    theme: "default",
    quizMode: "biasa",
    tentamenState: "idle",
    mpScreen: null,
    biasaBookmarks: new Set(),
    cbtActive: () => false,
    escapeHtml: (x) => String(x ?? ""),
    escapeAttr: (x) => String(x ?? ""),
    svgIcon: (n) => `<svg data-i="${n}"></svg>`,
    srsBarHtml: () => "",
    aiExplainBoxHtml: () => "",
    cardImageHtml: () => "",
    optionImageHtml: () => "",
  };
  vm.createContext(ctx);
  vm.runInContext(stateSrc.slice(eStart, eEnd), ctx);
  vm.runInContext(cardsSrc, ctx);

  const q = { id: "Q1", question: "Tes?", options: { A: "Opsi A", B: "Opsi B" }, answer: "A" };
  ctx.toggleOptEliminated("Q1", "B");

  // 1. Latihan: aktif sebelum jawab, nonaktif setelah jawab
  ctx.quizMode = "biasa";
  const latOpen = ctx.renderQuestionCard(q, 1, null, true);
  assert.ok(!latOpen.includes("optStrikeBtn"));
  assert.ok(latOpen.includes("eliminated"));
  const latDone = ctx.renderQuestionCard(q, 1, "A", true);
  assert.ok(!latDone.includes("optStrikeBtn"));

  // 2. Tentamen reguler: aktif saat answering, nonaktif saat locked / done
  ctx.quizMode = "tentamen";
  ctx.tentamenState = "running";
  assert.ok(!ctx.renderQuestionCard(q, 1, null, false, { lock: false }).includes("optStrikeBtn"));
  assert.ok(!ctx.renderQuestionCard(q, 1, null, true, { lock: true }).includes("optStrikeBtn"));
  ctx.tentamenState = "done";
  assert.ok(!ctx.renderQuestionCard(q, 1, "A", true, { lock: true }).includes("optStrikeBtn"));

  // 3. CBT: aktif meski sudah memilih jawaban (free: true), nonaktif saat lock: true
  ctx.tentamenState = "running";
  ctx.cbtActive = () => true;
  assert.ok(!ctx.renderQuestionCard(q, 1, "A", false, { free: true, lock: false }).includes("optStrikeBtn"));
  assert.ok(!ctx.renderQuestionCard(q, 1, "A", false, { free: false, lock: true }).includes("optStrikeBtn"));

  // 4. Multiplayer (tanpa q.id sekalipun tetap dapat cardId fallback & optStrikeBtn)
  ctx.cbtActive = () => false;
  ctx.quizMode = "biasa";
  ctx.mpScreen = "room";
  const qMp = { question: "Soal Mabar?", options: { A: "A1", B: "B1" } };
  const mpOpen = ctx.renderQuestionCard(qMp, 1, undefined, false, { free: false, lock: false });
  assert.ok(!mpOpen.includes("optStrikeBtn"));
  assert.ok(mpOpen.includes('data-qid="__q_1"'));
  assert.ok(!ctx.renderQuestionCard(qMp, 1, "A", false, { free: false, lock: false }).includes("optStrikeBtn"));
  assert.ok(!ctx.renderQuestionCard(qMp, 1, undefined, false, { free: false, lock: true }).includes("optStrikeBtn"));
});

test("formatAiTextHtml merapikan markdown menjadi HTML aman tanpa simbol ** atau *", () => {
  const cardsSrc = fs.readFileSync(path.join(root, "js/render-cards.js"), "utf8");
  const ctx = {
    escapeHtml: (x) => String(x ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    escapeAttr: (x) => String(x ?? ""),
    svgIcon: () => "",
  };
  vm.createContext(ctx);
  vm.runInContext(cardsSrc, ctx);

  const sample = "Kunci **E benar**. Target: **Fe³⁺**.\n\n- **B:** Salah satu\n- **C:** Salah dua\n\n*Tips: ingat A3!* <script>alert(1)</script>";
  const html = ctx.formatAiTextHtml(sample);
  assert.ok(!html.includes("**"));
  assert.ok(!html.includes("*Tips"));
  assert.ok(html.includes("<strong>E benar</strong>"));
  assert.ok(html.includes("<ul><li><strong>B:</strong> Salah satu</li>"));
  assert.ok(html.includes("<em>Tips: ingat A3!</em>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
});

test("aiExplainBoxHtml menampilkan riwayat chat dan form tanya lanjutan", () => {
  const cardsSrc = fs.readFileSync(path.join(root, "js/render-cards.js"), "utf8");
  const ctx = {
    escapeHtml: (x) => String(x ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    escapeAttr: (x) => String(x ?? ""),
    svgIcon: () => "",
    mpScreen: null,
    aiExplainBusy: new Set(),
    aiExplainErrors: {},
    aiExplainKey: (id) => `pkg::${id}`,
    askAiExplain: () => {},
    aiExplainThreadOf: () => [
      { role: "assistant", text: "Kunci **A benar**." },
      { role: "user", text: "Kenapa bukan B?" },
      { role: "assistant", text: "Karena B untuk kasus akut." },
    ],
  };
  vm.createContext(ctx);
  vm.runInContext(cardsSrc, ctx);

  const html = ctx.aiExplainBoxHtml("Q1");
  assert.ok(html.includes("aiChatForm"));
  assert.ok(html.includes("aiChatBubble user"));
  assert.ok(html.includes("Kenapa bukan B?"));
  assert.ok(html.includes("<strong>A benar</strong>"));
});

test("aiExplainBoxHtml tombol Tanya AI hanya membuka chat dengan suggestion prompt Jelaskan pertanyaan ini", () => {
  const cardsSrc = fs.readFileSync(path.join(root, "js/render-cards.js"), "utf8");
  const openSet = new Set();
  const ctx = {
    escapeHtml: (x) => String(x ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    escapeAttr: (x) => String(x ?? ""),
    svgIcon: () => "",
    mpScreen: null,
    AI_SUGGEST_EXPLAIN: "Jelaskan pertanyaan ini",
    aiExplainBusy: new Set(),
    aiChatOpen: openSet,
    aiExplainErrors: {},
    aiExplainKey: (id) => `pkg::${id}`,
    openAiChat: () => {},
    aiExplainThreadOf: () => [],
  };
  vm.createContext(ctx);
  vm.runInContext(cardsSrc, ctx);

  const closedHtml = ctx.aiExplainBoxHtml("Q2");
  assert.ok(closedHtml.includes('data-ai-open="Q2"'));
  assert.ok(!closedHtml.includes("aiChatForm"));

  openSet.add("Q2");
  const openHtml = ctx.aiExplainBoxHtml("Q2");
  assert.ok(openHtml.includes("aiChatForm"));
  assert.ok(openHtml.includes('data-ai-suggest="Q2"'));
  assert.ok(openHtml.includes("Jelaskan pertanyaan ini"));
});

test("renderQuestionCard menyembunyikan halaman PDF di balik tombol Show Materi.pdf", () => {
  const cardsSrc = fs.readFileSync(path.join(root, "js/render-cards.js"), "utf8");
  const openSet = new Set();
  const ctx = {
    escapeHtml: (x) => String(x ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    escapeAttr: (x) => String(x ?? ""),
    svgIcon: () => "",
    zoomIconSvg: () => "",
    cbtActive: () => false,
    theme: "dark",
    window: { _dkOn: () => false },
    mpScreen: null,
    pdfMateriOpen: openSet,
    qNoteBoxHtml: () => "",
    srsBarHtml: () => "",
    aiExplainBoxHtml: () => "",
    isOptEliminated: () => false,
    eliminatedOpts: new Set(),
  };
  vm.createContext(ctx);
  vm.runInContext(cardsSrc, ctx);
  const q = {
    id: "Q9",
    question: "Soal test",
    options: { A: "Opsi A" },
    answer: "A",
    explanation: "Catatan manual",
    explanationImages: ["blob:manual"],
    pdfExplanationImages: ["blob:pdf1", "blob:pdf2"],
  };
  const closed = ctx.renderQuestionCard(q, 1, "A", true, { lock: true });
  assert.ok(closed.includes("Catatan manual"));
  assert.ok(closed.includes("blob:manual"));
  assert.ok(closed.includes("Show Materi.pdf"));
  assert.ok(!closed.includes("blob:pdf1"));

  openSet.add("Q9");
  const opened = ctx.renderQuestionCard(q, 1, "A", true, { lock: true });
  assert.ok(opened.includes("Hide Materi.pdf"));
  assert.ok(opened.includes("blob:pdf1"));
  assert.ok(opened.includes("blob:pdf2"));
});
