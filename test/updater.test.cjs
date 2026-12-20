const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const Module = require("node:module");
const os = require("node:os");
const path = require("node:path");

// Stub modul "electron" agar helper desktop/updater.js bisa dites di Node biasa.
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "electron") {
    return {
      app: { getPath: () => os.tmpdir(), getVersion: () => "1.0.0", quit: () => {} },
      dialog: { showMessageBox: async () => ({ response: 3 }) },
      shell: { openExternal: () => {} },
    };
  }
  return origLoad.apply(this, arguments);
};

const { isAllowedHost, isNewerVersion, parseExpectedSha256, verifyFileSha256 } = require("../desktop/updater.js");

test("updater: isAllowedHost hanya izinkan host GitHub resmi", () => {
  assert.equal(isAllowedHost("api.github.com"), true);
  assert.equal(isAllowedHost("github.com"), true);
  assert.equal(isAllowedHost("objects.githubusercontent.com"), true);
  assert.equal(isAllowedHost("release-assets.githubusercontent.com"), true);
  assert.equal(isAllowedHost("localhost"), false);
  assert.equal(isAllowedHost("invalid-host"), false);
});

test("updater: isNewerVersion membandingkan tag semver dengan prefix v/pc-v", () => {
  assert.equal(isNewerVersion("pc-v1.2.0", "1.1.9"), true);
  assert.equal(isNewerVersion("v2.0.0", "1.9.9"), true);
  assert.equal(isNewerVersion("v1.2.0", "1.2.0"), false);
  assert.equal(isNewerVersion("pc-v1.1.0", "1.2.0"), false);
});

test("updater: parseExpectedSha256 dan verifyFileSha256 validasi hash file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "soalin-test-"));
  const file = path.join(dir, "dummy.exe");
  const content = Buffer.from("soalin-installer-test-bytes");
  fs.writeFileSync(file, content);
  const sha = crypto.createHash("sha256").update(content).digest("hex");

  assert.equal(parseExpectedSha256(`sha256:${sha.toUpperCase()}`), sha);
  assert.equal(parseExpectedSha256(`${sha}  Soalin-Setup.exe`), sha);
  assert.equal(parseExpectedSha256("not-a-hash"), "");

  assert.equal(verifyFileSha256(file, sha), true);
  assert.equal(verifyFileSha256(file, `sha256:${sha}`), true);
  assert.equal(verifyFileSha256(file, "0".repeat(64)), false);

  fs.rmSync(dir, { recursive: true, force: true });
});
