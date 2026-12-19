// Tes parser soal (js/convert.js). Jalankan dari folder repo: node --test test/convert.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const conv = fs.readFileSync(path.join(ROOT, "js/convert.js"), "utf8");
const hl = fs.readFileSync(path.join(ROOT, "js/highlight.js"), "utf8");

// Fungsi parser ada di dalam convertDocx, jadi potongan sumbernya diambil lalu dijalankan.
function extract(startMarker, endMarker) {
  const a = conv.indexOf(startMarker), b = conv.indexOf(endMarker);
  assert.ok(a >= 0 && b > a, `marker tidak ketemu: ${startMarker}`);
  return conv.slice(a, b);
}

const parsePart1 = new Function(
  `${hl}\nconst OPT_LETTERS = ["A", "B", "C", "D", "E"];\n` +
  `${extract("  function parseOptionBody(raw) {", "  // ── Bagian 2:")}\nreturn parsePart1;`
)();

const parsePart3 = new Function(`
  const blobs = [];
  const flat = (bl) => bl.flatMap((b) => (b.tbl ? b.tbl.flat().flatMap(flat) : [b]));
  const paraLines = (b) => b.segs.map((s) => ({ text: s.text.trim(), images: [], isHeading: false, isListItem: false }));
  ${extract("  function parsePart3(tables, startingQNumber) {", "  const normal = parsePart1")}
  return parsePart3;
`)();

const L = (text) => ({ text, images: [], isHeading: false, isListItem: false });
const cell = (t) => [{ segs: [{ text: t, imgs: [] }] }];

test("opsi dengan { tanpa } tidak menelan soal berikutnya", () => {
  const q = parsePart1([
    L("1. Soal pertama"), L("A. a"), L("B. Pilihan {penjelasan"), L("2. Soal berikutnya"),
    L("A. x"), L("B. y"), L("C. z"), L("Kunci: A"),
  ]);
  assert.equal(q.length, 2);
  assert.equal(q[1].question, "Soal berikutnya");
});

test("penjelasan yang ditutup di baris berikutnya tetap utuh", () => {
  const q = parsePart1([L("1. Soal"), L("A. a {penjelasan"), L("lanjutan penjelasan}"), L("B. b"), L("Kunci: B")]);
  assert.equal(q.length, 1);
  assert.equal(q[0].optionExplanations.A, "penjelasan lanjutan penjelasan");
});

test("tabel isian dengan 2 kolom tidak membuat konversi gagal", () => {
  const r = parsePart3([[[cell("1"), cell("Apa itu sindrom X?")]]]);
  assert.equal(r.length, 1);
  assert.equal(r[0].question, "Apa itu sindrom X?");
});

test("parseSumberRefs mengurai beberapa PDF dan rentang halaman", () => {
  const vm = require("node:vm");
  const cvSrc = fs.readFileSync(path.join(__dirname, "..", "js", "convert.js"), "utf8").replace(/\r\n/g, "\n");
  const at = cvSrc.indexOf("function parseSumberRefs(");
  const to = cvSrc.indexOf("\n}\n", at) + 3;
  const parseSumberRefs = vm.runInNewContext(cvSrc.slice(at, to) + "\nparseSumberRefs");
  const res = JSON.parse(JSON.stringify(parseSumberRefs("Materi 1 (1, 2, 3, 4) ; Materi 2 (1-4)")));
  assert.deepEqual(res, [
    { name: "Materi 1", pages: [1, 2, 3, 4] },
    { name: "Materi 2", pages: [1, 2, 3, 4] },
  ]);
});

test("baris berawalan desimal (0.9% NaCl) dan tahun (2024.) tidak dianggap soal baru", () => {
  const q = parsePart1([
    L("1. Pasien diberi cairan"), L("0.9% NaCl 500 mL diberikan"),
    L("2024. Pedoman WHO terbaru dipakai"),
    L("A. a"), L("B. b"), L("C. c"), L("Kunci: A"),
  ]);
  assert.equal(q.length, 1);
  assert.match(q[0].question, /0\.9% NaCl/);
  assert.match(q[0].question, /2024\. Pedoman WHO/);
});

test("isPart2Heading dan isPart3Heading menguji fungsi asli js/convert.js", () => {
  const vm = require("node:vm");
  const src = fs.readFileSync(path.join(ROOT, "js/convert.js"), "utf8").replace(/\r\n/g, "\n");
  const grab = (name) => {
    const a = src.indexOf(`function ${name}(`);
    const b = src.indexOf("\n}\n", a) + 3;
    assert.ok(a >= 0 && b > a, `fungsi tidak ketemu: ${name}`);
    return src.slice(a, b);
  };
  const fns = vm.runInNewContext(`${grab("isPart2Heading")}\n${grab("isPart3Heading")}\n({ isPart2Heading, isPart3Heading })`);
  assert.equal(fns.isPart2Heading("Neuro Bagian 2: Stroke"), false);
  assert.equal(fns.isPart2Heading("Pembahasan soal gagal diperbaiki di kelas"), false);
  assert.equal(fns.isPart2Heading("Bagian 2A - Lanjutan"), false);
  assert.equal(fns.isPart2Heading("Bagian 2 - Soal gagal diperbaiki"), true);
  assert.equal(fns.isPart2Heading("2. Bagian 2 - Soal Rusak"), true);
  assert.equal(fns.isPart2Heading("Soal gagal diperbaiki"), true);
  assert.equal(fns.isPart3Heading("Review Soal Isian Minggu Lalu"), false);
  assert.equal(fns.isPart3Heading("Bagian 3 - Soal Isian"), true);
  assert.equal(fns.isPart3Heading("3. Bagian 3: Essay"), true);
});

test("findCellImg menolak null dan undefined, mengembalikan indeks gambar valid", () => {
  const vm = require("node:vm");
  const src = fs.readFileSync(path.join(ROOT, "js/convert.js"), "utf8").replace(/\r\n/g, "\n");
  const a = src.indexOf("function findCellImg(");
  const b = src.indexOf("\n}\n", a) + 3;
  assert.ok(a >= 0 && b > a);
  const findCellImg = vm.runInNewContext(src.slice(a, b) + "\nfindCellImg");
  const cell = [{ segs: [{ imgs: [0, 1, 2] }] }];
  assert.equal(findCellImg(cell, [null, undefined, { ok: true }]), 2);
  assert.equal(findCellImg(cell, [null, undefined]), undefined);
});
