const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const root = path.resolve(__dirname, "..");

function loadRemoteBankContext(mockPackages) {
  const store = new Map();
  let manifestReloads = 0;
  const ctx = {
    ADMIN_MODE_KEY: "soalin_admin_mode",
    ACTIVE_PKG_KEY: "soalin_active_package",
    activePackage: null,
    allQuestions: [],
    crypto: webcrypto,
    TextEncoder,
    Uint8Array,
    AbortController,
    setTimeout,
    clearTimeout,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    idb: async () => null,
    loadManifest: async () => { manifestReloads++; },
    fetch: async () => ({
      ok: true,
      json: async () => ({ packages: mockPackages }),
    }),
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, "js/remote-bank.js"), "utf8"), ctx);
  return { ctx, store, getManifestReloads: () => manifestReloads };
}

test("Admin mode off hanya memuat paket reguler, Admin mode on memuat reguler + premium dengan bintang", async () => {
  const pkgs = [
    { id: "reg-1", title: "Reguler 1", category: "Anatomi", tier: "reguler", file: "packages/reg-1.json" },
    { id: "prem-1", title: "Premium 1", category: "Neuro", tier: "premium", file: "packages/prem-1.json" },
  ];
  const { ctx, getManifestReloads } = loadRemoteBankContext(pkgs);

  assert.equal(ctx.isAdminMode(), false);
  assert.deepEqual([...ctx.getAllowedBankTiers()], ["reguler"]);
  const regList = await ctx.loadRemoteIndex();
  assert.equal(regList.length, 1);
  assert.equal(regList[0].id, "reg-1");

  await ctx.enableAdminMode();
  assert.equal(ctx.isAdminMode(), true);
  assert.equal(getManifestReloads(), 1);
  assert.deepEqual([...ctx.getAllowedBankTiers()], ["reguler", "premium"]);
  const adminList = await ctx.loadRemoteIndex();
  assert.equal(adminList.length, 2);
  assert.equal(adminList[1].id, "prem-1");
  assert.equal(adminList[1].category, "Neuro");
  assert.equal(adminList[1].isDevPkg, true);

  ctx.activePackage = adminList[1];
  ctx.allQuestions = [{ id: "q1" }];
  await ctx.disableAdminMode();
  assert.equal(ctx.isAdminMode(), false);
  assert.equal(ctx.activePackage, null);
  assert.equal(ctx.allQuestions.length, 0);
  assert.equal(getManifestReloads(), 2);
});

test("verifyAdminPassword menolak password salah dan memverifikasi hash PBKDF2-SHA256", async () => {
  const { ctx } = loadRemoteBankContext([]);
  assert.equal(await ctx.verifyAdminPassword("password-salah"), false);
  assert.equal(await ctx.verifyAdminPassword(""), false);

  // Uji fungsi pbkdf2Hex dengan salt & hash yang dibentuk dari input uji
  const testSalt = "00112233445566778899aabbccddeeff";
  const h1 = await ctx.adminPbkdf2Hex("uji-coba", testSalt, 1000);
  const h2 = await ctx.adminPbkdf2Hex("uji-coba", testSalt, 1000);
  const h3 = await ctx.adminPbkdf2Hex("beda", testSalt, 1000);
  assert.equal(ctx.adminSafeEq(h1, h2), true);
  assert.equal(ctx.adminSafeEq(h1, h3), false);
});

test("worker/ai.js isValidBankPath memblokir path traversal dan path di luar whitelist", async () => {
  const mod = await import(pathToFileURL(path.join(root, "worker/ai.js")).href);
  assert.equal(mod.isValidBankPath("index.json"), true);
  assert.equal(mod.isValidBankPath("stacks.json"), true);
  assert.equal(mod.isValidBankPath("packages/neuro-1.json"), true);
  assert.equal(mod.isValidBankPath("images/packages/neuro/q1.png"), true);
  assert.equal(mod.isValidBankPath("../secret.txt"), false);
  assert.equal(mod.isValidBankPath("packages/../secret.json"), false);
  assert.equal(mod.isValidBankPath(".git/config"), false);
  assert.equal(mod.isValidBankPath("/index.json"), false);
});

test("bankAbsolutizeImages default ke proxy dan menormalisasi berbagai format path gambar", () => {
  const { ctx } = loadRemoteBankContext([]);
  const out = ctx.bankAbsolutizeImages({
    questionImages: [
      "images/packages/neuro/q1.png",
      "./images/packages/neuro/q2.png",
      "/images/packages/neuro/q3.png",
      "https://raw.githubusercontent.com/dotleav/soalin-bank/main/images/packages/neuro/q4.png",
    ],
  });
  assert.deepEqual([...out.questionImages], [
    "https://soalin.whyutakethisusername.workers.dev/bank/images/packages/neuro/q1.png",
    "https://soalin.whyutakethisusername.workers.dev/bank/images/packages/neuro/q2.png",
    "https://soalin.whyutakethisusername.workers.dev/bank/images/packages/neuro/q3.png",
    "https://soalin.whyutakethisusername.workers.dev/bank/images/packages/neuro/q4.png",
  ]);
});

test("worker/ai.js isValidBankPath mengizinkan karakter nama file gambar umum namun menolak backslash", async () => {
  const mod = await import(pathToFileURL(path.join(root, "worker/ai.js")).href);
  assert.equal(mod.isValidBankPath("images/packages/neuro/fig & diagram + [1].png"), true);
  assert.equal(mod.isValidBankPath("images\\packages\\q1.png"), false);
});
