const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

test("CSV import/export mendukung soal pilihan ganda dan flashcards (dengan kutip)", () => {
  const src = fs.readFileSync(path.join(root, "js/state.js"), "utf8");
  const start = src.indexOf("// ── Impor / Ekspor CSV");
  const end = src.indexOf("// ── Folder / Tag Custom Quiz");
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(src.slice(start, end), ctx);

  const mcqCsv = 'question,A,B,C,D,E,answer,explanation\n"Pasien 40 th, nyeri dada",AMI,GERD,Pneumotoraks,Emboli,Perikarditis,A,"ST elevasi"';
  const parsed = ctx.parseCsvQuestions(mcqCsv);
  assert.equal(parsed.stats.normal, 1);
  assert.equal(parsed.questions[0].question, "Pasien 40 th, nyeri dada");
  assert.equal(parsed.questions[0].answer, "A");

  const flashCsv = "depan,belakang\nTroponin,Marker infark miokard";
  const parsedFlash = ctx.parseCsvQuestions(flashCsv);
  assert.equal(parsedFlash.stats.isian, 1);
  assert.equal(parsedFlash.questions[0].isIsian, true);

  const exported = ctx.quizToCsv({ questions: parsed.questions });
  assert.ok(exported.includes('"Pasien 40 th, nyeri dada"'));
});

test("Confidence Tagging menghitung Blind Spots (Yakin tapi Salah) dan kalibrasi", () => {
  const src = fs.readFileSync(path.join(root, "js/state.js"), "utf8");
  const start = src.indexOf("// ── Confidence Tagging");
  const end = src.indexOf("// ── Timer Pomodoro");
  const ctx = {
    tentamenQuestions: [{ answer: "A" }, { answer: "B" }, { answer: "C" }],
    tentamenAnswers: ["A", "D", "C"],
    tentamenConfidence: [null, null, null],
  };
  vm.createContext(ctx);
  vm.runInContext(src.slice(start, end), ctx);

  ctx.setTentamenConfidence(0, "sure");
  ctx.setTentamenConfidence(1, "sure"); // yakin tapi salah -> blind spot!
  ctx.setTentamenConfidence(2, "guess");
  const sum = ctx.getConfidenceSummary();
  assert.equal(sum.sureRight, 1);
  assert.equal(sum.sureWrong, 1);
  assert.equal(sum.guessRight, 1);
  assert.deepEqual([...sum.blindSpots], [1]);
});

test("mpLeaderboard Mode Adu Cepat memberi poin bonus lebih besar ke pemain yang menjawab lebih cepat", () => {
  const src = fs.readFileSync(path.join(root, "js/multiplayer.js"), "utf8");
  const start = src.indexOf("function mpCurrentPicks(");
  const end = src.indexOf("function mpAllAnswered(");
  const lbStart = src.indexOf("function mpLeaderboard(");
  const lbEnd = src.indexOf("// ── Dispatcher aksi UI");
  const ctx = {
    mpRoom: {
      meta: { fastMode: true, timerSeconds: 30 },
      players: { u1: { name: "Cepat" }, u2: { name: "Lambat" }, u3: { name: "Salah" } },
      reveal: { 0: { answer: "A" } },
      answers: { 0: { u1: "A", u2: "A", u3: "B" } },
      answerTimes: { 0: { u1: 1000, u2: 5000, u3: 500 } },
    },
    mpLocalQs: [{ answer: "A" }],
  };
  vm.createContext(ctx);
  vm.runInContext(src.slice(start, end) + "\n" + src.slice(lbStart, lbEnd), ctx);

  const board = ctx.mpLeaderboard();
  assert.equal(board[0].name, "Cepat");
  assert.ok(board[0].score > board[1].score);
  assert.equal(board[2].score, 0);
});
