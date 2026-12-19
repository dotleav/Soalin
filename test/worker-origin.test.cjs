// Uji gate Origin dan rate-limit worker/ai.js. Jalankan: node --test test/worker-origin.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const workerUrl = pathToFileURL(path.join(__dirname, "..", "worker", "ai.js")).href;

test("worker/ai.js POST menolak request tanpa Origin dan Origin ilegal dengan 403", async () => {
  const { default: worker } = await import(workerUrl);
  const noOrigin = new Request("https://example.workers.dev/", {
    method: "POST",
    headers: { "Content-Type": "application/json", "cf-connecting-ip": "10.0.0.1" },
    body: JSON.stringify({ user: "halo" }),
  });
  assert.equal((await worker.fetch(noOrigin, {})).status, 403);

  const badOrigin = new Request("https://example.workers.dev/", {
    method: "POST",
    headers: { Origin: "https://evil.example", "Content-Type": "application/json", "cf-connecting-ip": "10.0.0.2" },
    body: JSON.stringify({ user: "halo" }),
  });
  assert.equal((await worker.fetch(badOrigin, {})).status, 403);
});

test("worker/ai.js POST dengan Origin valid lolos gate Origin", async () => {
  const { default: worker } = await import(workerUrl);
  const okOrigin = new Request("https://example.workers.dev/", {
    method: "POST",
    headers: { Origin: "https://dotleav.github.io", "Content-Type": "application/json", "cf-connecting-ip": "10.0.0.3" },
    body: JSON.stringify({ user: "halo" }),
  });
  // Tanpa CLASSAI_KEY di env, status 500 membuktikan request sudah melewati cek Origin 403.
  assert.equal((await worker.fetch(okOrigin, {})).status, 500);
});
