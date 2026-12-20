// Uji gate Origin, KV rate-limit, dan Turnstile worker/ai.js.
// Jalankan: node --test test/worker-origin.test.cjs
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

test("worker/ai.js memakai KV RATE_LIMIT dan mengembalikan 429 saat kuota menit habis", async () => {
  const { default: worker } = await import(workerUrl);
  const store = new Map();
  const RATE_LIMIT = {
    get: async (k) => store.get(k) ?? null,
    put: async (k, v) => { store.set(k, v); },
  };
  const makeReq = () => new Request("https://example.workers.dev/", {
    method: "POST",
    headers: { Origin: "https://dotleav.github.io", "Content-Type": "application/json", "cf-connecting-ip": "10.9.9.9" },
    body: JSON.stringify({ user: "halo" }),
  });
  // 90 request pertama lewat (status 500 karena CLASSAI_KEY kosong), request ke-91 diblokir 429.
  for (let i = 0; i < 90; i++) {
    assert.equal((await worker.fetch(makeReq(), { RATE_LIMIT })).status, 500);
  }
  assert.equal((await worker.fetch(makeReq(), { RATE_LIMIT })).status, 429);
});

test("worker/ai.js Turnstile menolak token kosong dari web tapi izinkan Electron app://soalin", async () => {
  const { default: worker } = await import(workerUrl);
  const env = { CLASSAI_KEY: "dummy-key", TURNSTILE_SECRET: "dummy-secret" };

  const webNoToken = new Request("https://example.workers.dev/", {
    method: "POST",
    headers: { Origin: "https://dotleav.github.io", "Content-Type": "application/json", "cf-connecting-ip": "10.8.8.1" },
    body: JSON.stringify({ user: "halo" }),
  });
  assert.equal((await worker.fetch(webNoToken, env)).status, 403);

  const electronNoToken = new Request("https://example.workers.dev/", {
    method: "POST",
    headers: { Origin: "app://soalin", "Content-Type": "application/json", "cf-connecting-ip": "10.8.8.2" },
    body: JSON.stringify({ user: "" }),
  });
  // Lewat Turnstile, tertahan di validasi input (400), bukan 403.
  assert.equal((await worker.fetch(electronNoToken, env)).status, 400);
});

test("worker/ai.js /admin/login dan gate paket premium di /bank/", async () => {
  const { default: worker } = await import(workerUrl);
  const BASE = "https://example.workers.dev";
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith("/index.json")) {
      return new Response(JSON.stringify({
        packages: [
          { id: "reg1", tier: "reguler", file: "packages/reg1.json" },
          { id: "prem1", tier: "premium", file: "packages/prem1.json" },
        ],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (u.endsWith("/packages/prem1.json")) {
      return new Response(JSON.stringify({ questions: [{ id: "Q1" }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const env = { ADMIN_PASSWORD: "secret-test-password" };

    // Login salah -> 403
    const badLogin = new Request(`${BASE}/admin/login`, {
      method: "POST",
      headers: { Origin: "https://dotleav.github.io", "Content-Type": "application/json", "cf-connecting-ip": "10.7.7.1" },
      body: JSON.stringify({ password: "wrong" }),
    });
    assert.equal((await worker.fetch(badLogin, env)).status, 403);

    // Login benar -> 200 + token
    const okLogin = new Request(`${BASE}/admin/login`, {
      method: "POST",
      headers: { Origin: "https://dotleav.github.io", "Content-Type": "application/json", "cf-connecting-ip": "10.7.7.2" },
      body: JSON.stringify({ password: "secret-test-password" }),
    });
    const loginRes = await worker.fetch(okLogin, env);
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();
    assert.ok(token && token.includes("."));

    // index.json tanpa token -> hanya paket reguler
    const pubIdx = await worker.fetch(new Request(`${BASE}/bank/index.json`, {
      headers: { "cf-connecting-ip": "10.7.7.3" },
    }), env);
    assert.equal(pubIdx.status, 200);
    const pubData = await pubIdx.json();
    assert.deepEqual(pubData.packages.map((p) => p.id), ["reg1"]);

    // Paket premium tanpa token -> 403
    const pubPrem = await worker.fetch(new Request(`${BASE}/bank/packages/prem1.json`, {
      headers: { "cf-connecting-ip": "10.7.7.4" },
    }), env);
    assert.equal(pubPrem.status, 403);

    // index.json & paket premium dengan token valid -> 200 penuh
    const admIdx = await worker.fetch(new Request(`${BASE}/bank/index.json`, {
      headers: { "X-Admin-Token": token, "cf-connecting-ip": "10.7.7.5" },
    }), env);
    assert.equal(admIdx.status, 200);
    assert.equal((await admIdx.json()).packages.length, 2);

    const admPrem = await worker.fetch(new Request(`${BASE}/bank/packages/prem1.json`, {
      headers: { "X-Admin-Token": token, "cf-connecting-ip": "10.7.7.6" },
    }), env);
    assert.equal(admPrem.status, 200);
  } finally {
    globalThis.fetch = origFetch;
  }
});
