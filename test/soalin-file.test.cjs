const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadSoalinFileModule() {
  const code = fs.readFileSync(path.join(__dirname, "..", "js", "soalin-file.js"), "utf8");
  const ctx = {
    Uint8Array,
    Array,
    JSON,
    TextEncoder,
    TextDecoder,
    Blob,
    CompressionStream,
    DecompressionStream,
    crypto: globalThis.crypto,
    btoa: globalThis.btoa,
    atob: globalThis.atob,
    Date,
    Error,
    Promise,
    String,
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: "js/soalin-file.js" });
  return ctx;
}

test(".soalin round-trips questions, metadata, and images without password", async () => {
  const m = loadSoalinFileModule();
  const imgBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
  const rec = {
    title: "Blok 2J Kardiologi",
    tag: "Blok 2J",
    savedAt: 1700000000000,
    questions: [
      {
        id: "Q1",
        category: "Kardiologi",
        question: "Pasien nyeri dada substernal?",
        options: { A: "SKA", B: "GERD", C: "Asthma", D: "Otitis", E: "Tinea" },
        answer: "A",
        explanation: "Khas SKA.",
        questionImages: [0],
      },
      { id: "QI1", question: "Sebutkan definisi angina", answer: "Nyeri iskemia", isIsian: true },
    ],
    blobs: [new Blob([imgBytes], { type: "image/png" })],
  };

  const blob1 = await m.encodeSoalinFile(rec);
  const bytes1 = new Uint8Array(await blob1.arrayBuffer());
  assert.equal(m.isSoalinBuffer(bytes1), true);
  assert.equal(m.isSoalinPasswordProtected(bytes1), false);
  assert.equal(String.fromCharCode(...bytes1.subarray(0, 6)), "SOALIN");
  assert.equal(bytes1[6], 0x02);

  // Fresh random IV means re-encoding gives different ciphertext
  const blob2 = await m.encodeSoalinFile(rec);
  const bytes2 = new Uint8Array(await blob2.arrayBuffer());
  assert.notDeepEqual(bytes1, bytes2);

  const decoded = await m.decodeSoalinFile(bytes1.buffer);
  assert.equal(decoded.title, "Blok 2J Kardiologi");
  assert.equal(decoded.tag, "Blok 2J");
  assert.equal(decoded.questions.length, 2);
  assert.equal(decoded.questions[0].answer, "A");
  assert.equal(decoded.stats.normal, 1);
  assert.equal(decoded.stats.isian, 1);
  assert.equal(decoded.stats.rusak, 0);
  assert.equal(decoded.stats.images, 1);
  assert.equal(decoded.blobs[0].type, "image/png");
  const outImg = new Uint8Array(await decoded.blobs[0].arrayBuffer());
  assert.deepEqual(outImg, imgBytes);
});

test(".soalin password-protected round-trip and wrong password rejection", async () => {
  const m = loadSoalinFileModule();
  const rec = {
    title: "Bank Ujian Rahasia",
    tag: "Rahasia",
    questions: [
      { id: "Q1", question: "Contoh soal fiksi", options: { A: "1", B: "2", C: "3", D: "4", E: "5" }, answer: "B" },
    ],
    blobs: [],
  };

  const blob = await m.encodeSoalinFile(rec, { password: "kunci-rahasia-123" });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.equal(m.isSoalinBuffer(bytes), true);
  assert.equal(m.isSoalinPasswordProtected(bytes), true);

  await assert.rejects(
    () => m.decodeSoalinFile(bytes),
    (err) => err.code === "SOALIN_PASSWORD_REQUIRED"
  );
  await assert.rejects(
    () => m.decodeSoalinFile(bytes, { password: "salah" }),
    (err) => err.code === "SOALIN_WRONG_PASSWORD"
  );

  const decoded = await m.decodeSoalinFile(bytes, { password: "kunci-rahasia-123" });
  assert.equal(decoded.title, "Bank Ujian Rahasia");
  assert.equal(decoded.questions.length, 1);
  assert.equal(decoded.questions[0].answer, "B");
});

test(".soalin rejects non-soalin and tampered files", async () => {
  const m = loadSoalinFileModule();
  const fake = new TextEncoder().encode("PK\x03\x04this is definitely a docx file, not soalin");
  assert.equal(m.isSoalinBuffer(fake), false);
  await assert.rejects(() => m.decodeSoalinFile(fake), /bukan format \.soalin/i);

  const blob = await m.encodeSoalinFile({ title: "Test", questions: [{ id: "Q1", question: "Hi", answer: "A" }], blobs: [] });
  const tampered = new Uint8Array(await blob.arrayBuffer());
  tampered[tampered.length - 1] ^= 0xff;
  await assert.rejects(() => m.decodeSoalinFile(tampered), /rusak atau sudah dimodifikasi/i);
});
