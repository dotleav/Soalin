const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadCore(verdictMap = {}) {
  const code = fs.readFileSync(path.join(__dirname, "..", "js", "core.js"), "utf8");
  const ctx = {
    localStorage: { getItem: () => null, setItem: () => {} },
    document: {
      body: { classList: { toggle: () => {} } },
      documentElement: { setAttribute: () => {}, classList: { toggle: () => {} } },
      getElementById: () => null,
      querySelector: () => null,
    },
    window: {},
    isianVerdictOf: (id) => verdictMap[id] || null,
    Math,
    Object,
    Array,
    String,
    Number,
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx;
}

test("isAiGradedIsian aktif untuk semua soal isian kecuali Flashcards", () => {
  const ctx = loadCore();
  assert.equal(ctx.isAiGradedIsian({ id: "QI1", isIsian: true, aiGrade: true, category: "Soal Isian" }), true);
  assert.equal(ctx.isAiGradedIsian({ id: "QI2", isIsian: true, category: "Soal Isian" }), true);
  assert.equal(ctx.isAiGradedIsian({ id: "QI3", isIsian: true, aiGrade: false, category: "Flashcards" }), false);
  assert.equal(ctx.isAiGradedIsian({ id: "QI4", isIsian: true, category: "Flashcards" }), false);
  assert.equal(ctx.isAiGradedIsian({ id: "Q1", isIsian: false }), false);
});

test("isIsianAnswerCorrect membaca verdict AI untuk soal essay dan self-graded untuk Flashcards", () => {
  const ctx = loadCore({
    QI_OK: { verdict: "benar", alasan: "Inti sama." },
    QI_NEAR: { verdict: "hampir", alasan: "Kurang lengkap." },
    QI_BAD: { verdict: "salah", alasan: "Konsep keliru." },
  });
  assert.equal(ctx.isIsianAnswerCorrect({ id: "QI_OK", isIsian: true, aiGrade: true }), true);
  assert.equal(ctx.isIsianAnswerCorrect({ id: "QI_NEAR", isIsian: true, aiGrade: true }), false);
  assert.equal(ctx.isIsianAnswerCorrect({ id: "QI_BAD", isIsian: true, aiGrade: true }), false);
  assert.equal(ctx.isIsianAnswerCorrect({ id: "QI_NONE", isIsian: true, aiGrade: true }), false);
  assert.equal(ctx.isIsianAnswerCorrect({ id: "QF1", isIsian: true, aiGrade: false, category: "Flashcards" }), true);
});

test("applyEssayAutoList mengubah '- ' di awal baris menjadi '• ' tanpa mengganggu tanda hubung di tengah kalimat", () => {
  const ctx = loadCore();

  const r1 = ctx.applyEssayAutoList("- ", 2, 2);
  assert.deepStrictEqual({ ...r1 }, { value: "• ", cursor: 2, handled: true });

  const r2 = ctx.applyEssayAutoList("Poin:\n  - ", 10, 10);
  assert.deepStrictEqual({ ...r2 }, { value: "Poin:\n  • ", cursor: 10, handled: true });

  const rMid = ctx.applyEssayAutoList("Obat anti - inflamasi", 12, 12);
  assert.equal(rMid, null);
});

test("applyEssayAutoList melanjutkan dan mengakhiri list pada baris baru (desktop & mobile)", () => {
  const ctx = loadCore();

  const cont = ctx.applyEssayAutoList("• Menghambat ACE", 18, 18, { onNewline: true });
  assert.deepStrictEqual({ ...cont }, { value: "• Menghambat ACE\n• ", cursor: 21, handled: true });

  const exit = ctx.applyEssayAutoList("• Menghambat ACE\n• ", 21, 21, { onNewline: true });
  assert.deepStrictEqual({ ...exit }, { value: "• Menghambat ACE\n", cursor: 17, handled: true });

  const mobileCont = ctx.applyEssayAutoList("• Poin 1\n", 9, 9, { inputType: "insertLineBreak" });
  assert.deepStrictEqual({ ...mobileCont }, { value: "• Poin 1\n• ", cursor: 11, handled: true });
});

test("js/convert.js parsePart3 menyertakan aiGrade: true untuk soal Bagian 3", () => {
  const convertSrc = fs.readFileSync(path.join(__dirname, "..", "js", "convert.js"), "utf8");
  assert.match(convertSrc, /isBroken:\s*false,\s*isIsian:\s*true,\s*aiGrade:\s*true/);
});

test("renderIsianCard tidak melempar ReferenceError (cardId) saat merender soal isian belum dijawab", () => {
  const cardsSrc = fs.readFileSync(path.join(__dirname, "..", "js", "render-cards.js"), "utf8");
  const ctx = {
    escapeAttr: (v) => String(v ?? ""),
    escapeHtml: (v) => String(v ?? ""),
    svgIcon: () => "",
    isianBusyIds: new Set(),
    qBookmarkBtnHtml: () => "",
    cardImageHtml: () => "",
    srsBarHtml: () => "",
    qNoteBoxHtml: () => "",
    isianVerdictTag: () => "",
    cbtActive: () => false,
    String,
    Set,
  };
  vm.createContext(ctx);
  vm.runInContext(cardsSrc, ctx);
  const html = ctx.renderIsianCard({ id: "QI1", question: "Apa fungsi ACE?", answer: "Mengubah angiotensin I", isIsian: true }, 1, undefined);
  assert.match(html, /data-qid="QI1"/);
});
