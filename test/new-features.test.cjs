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
