const { app, dialog, shell } = require("electron");
const crypto = require("crypto");
const fs = require("fs");
const https = require("https");
const path = require("path");
const { spawn } = require("child_process");

const REPO_OWNER = "dotleav";
const REPO_NAME = "Soalin";
const API_HOST = "api.github.com";
const API_PATH = `/repos/${REPO_OWNER}/${REPO_NAME}/releases?per_page=20`;
const ALLOWED_HOSTS = new Set([
  "api.github.com",
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
]);

function isAllowedHost(urlOrHost) {
  try {
    const u = urlOrHost.includes("://") ? new URL(urlOrHost) : new URL(`https://${urlOrHost}`);
    if (u.protocol !== "https:") return false;
    return ALLOWED_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function getUpdateStatePath() {
  return path.join(app.getPath("userData"), "update-state.json");
}

function loadSkippedTag() {
  try {
    return JSON.parse(fs.readFileSync(getUpdateStatePath(), "utf8")).skippedTag || "";
  } catch {
    return "";
  }
}

function saveSkippedTag(tag) {
  try {
    fs.mkdirSync(path.dirname(getUpdateStatePath()), { recursive: true });
    fs.writeFileSync(getUpdateStatePath(), JSON.stringify({ skippedTag: tag }), "utf8");
  } catch {
    // Best-effort persistence.
  }
}

function parseVersion(tag) {
  return String(tag || "")
    .replace(/^(pc-v|v)/i, "")
    .split("-")[0]
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
}

function isNewerVersion(remoteTag, currentVersion) {
  const a = parseVersion(remoteTag);
  const b = parseVersion(currentVersion);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

function parseExpectedSha256(raw) {
  const m = String(raw || "").trim().match(/^(?:sha256:)?([a-f0-9]{64})(?:\s|$)/i);
  return m ? m[1].toLowerCase() : "";
}

function verifyFileSha256(filePath, expectedHex) {
  const want = parseExpectedSha256(expectedHex);
  if (!want) return false;
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  const actual = hash.digest("hex").toLowerCase();
  return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(want, "hex"));
}

function requestText(targetUrl, headers = {}, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    if (redirectCount > 5) return reject(new Error("Terlalu banyak redirect"));
    if (!isAllowedHost(targetUrl)) return reject(new Error(`Host redirect tidak diizinkan: ${targetUrl}`));
    const parsed = new URL(targetUrl);
    const req = https.request(
      {
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        method: "GET",
        headers,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          const next = new URL(res.headers.location, targetUrl).toString();
          return requestText(next, headers, redirectCount + 1).then(resolve, reject);
        }
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => resolve(body));
      }
    );
    req.setTimeout(10000, () => req.destroy(new Error("Timeout memeriksa update")));
    req.on("error", reject);
    req.end();
  });
}

async function requestJson(targetUrl, headers = {}) {
  const body = await requestText(targetUrl, headers);
  return JSON.parse(body);
}

function downloadFile(targetUrl, destPath, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    if (redirectCount > 5) return reject(new Error("Terlalu banyak redirect"));
    if (!isAllowedHost(targetUrl)) return reject(new Error(`Host download tidak diizinkan: ${targetUrl}`));
    const parsed = new URL(targetUrl);
    const req = https.request(
      {
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        method: "GET",
        headers: { "User-Agent": "soalin-desktop" },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          const next = new URL(res.headers.location, targetUrl).toString();
          return downloadFile(next, destPath, redirectCount + 1).then(resolve, reject);
        }
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        const file = fs.createWriteStream(destPath, { mode: 0o600 });
        res.pipe(file);
        file.on("finish", () => file.close(() => resolve(destPath)));
        file.on("error", (err) => {
          fs.unlink(destPath, () => {});
          reject(err);
        });
      }
    );
    req.setTimeout(120000, () => req.destroy(new Error("Download timeout")));
    req.on("error", reject);
    req.end();
  });
}

function findSetupAsset(release) {
  const assets = Array.isArray(release.assets) ? release.assets : [];
  return assets.find((a) => /setup.*\.exe$/i.test(a.name || ""));
}

function findChecksumAsset(release, setupAsset) {
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const exact = `${setupAsset.name}.sha256`.toLowerCase();
  return assets.find((a) => String(a.name || "").toLowerCase() === exact);
}

async function resolveExpectedSha256(release, setupAsset) {
  if (setupAsset && typeof setupAsset.digest === "string") {
    const fromDigest = parseExpectedSha256(setupAsset.digest);
    if (fromDigest) return fromDigest;
  }
  const shaAsset = findChecksumAsset(release, setupAsset);
  if (shaAsset && shaAsset.browser_download_url) {
    const text = await requestText(shaAsset.browser_download_url, { "User-Agent": "soalin-desktop" });
    return parseExpectedSha256(text);
  }
  return "";
}

async function checkForUpdates(win, { manual = false } = {}) {
  try {
    const releases = await requestJson(`https://${API_HOST}${API_PATH}`, {
      "User-Agent": "soalin-desktop",
      Accept: "application/vnd.github+json",
    });

    const pcReleases = (Array.isArray(releases) ? releases : [])
      .filter((r) => !r.draft && !r.prerelease && findSetupAsset(r))
      .sort((a, b) => (isNewerVersion(b.tag_name, a.tag_name) ? 1 : -1));

    const latest = pcReleases[0];
    if (!latest || !isNewerVersion(latest.tag_name, app.getVersion())) {
      if (manual) {
        await dialog.showMessageBox(win, {
          type: "info",
          title: "Soalin Desktop",
          message: `Kamu sudah pakai versi terbaru (v${app.getVersion()}).`,
        });
      }
      return;
    }

    if (!manual && loadSkippedTag() === latest.tag_name) return;

    const setupAsset = findSetupAsset(latest);
    const notes = String(latest.body || "")
      .split("\n")
      .slice(0, 8)
      .join("\n")
      .trim();

    const { response } = await dialog.showMessageBox(win, {
      type: "info",
      title: "Update Soalin Tersedia",
      message: `Versi baru ${latest.tag_name} tersedia (sekarang v${app.getVersion()}).`,
      detail: notes || "Unduh versi terbaru untuk mendapatkan perbaikan dan fitur baru.",
      buttons: ["Unduh & Install", "Buka Halaman Rilis", "Lewati versi ini", "Nanti"],
      defaultId: 0,
      cancelId: 3,
    });

    if (response === 0) {
      const expectedSha = await resolveExpectedSha256(latest, setupAsset);
      if (!expectedSha) {
        await dialog.showMessageBox(win, {
          type: "warning",
          title: "Verifikasi Update Gagal",
          message: "Checksum SHA-256 tidak ditemukan pada rilis ini.",
          detail: "Demi keamanan, installer tidak dijalankan otomatis. Silakan unduh manual dari halaman rilis.",
        });
        if (latest.html_url) shell.openExternal(latest.html_url);
        return;
      }
      const tmpDir = fs.mkdtempSync(path.join(app.getPath("temp"), "soalin-update-"));
      const dest = path.join(tmpDir, path.basename(setupAsset.name));
      try {
        await downloadFile(setupAsset.browser_download_url, dest);
        if (!verifyFileSha256(dest, expectedSha)) {
          fs.unlinkSync(dest);
          throw new Error("Checksum SHA-256 installer tidak cocok. Unduhan dibatalkan.");
        }
        spawn(dest, [], { detached: true, stdio: "ignore" }).unref();
        app.quit();
      } catch (err) {
        try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
        throw err;
      }
    } else if (response === 1 && latest.html_url) {
      shell.openExternal(latest.html_url);
    } else if (response === 2) {
      saveSkippedTag(latest.tag_name);
    }
  } catch (err) {
    if (manual) {
      await dialog.showMessageBox(win, {
        type: "warning",
        title: "Cek Update Gagal",
        message: "Tidak bisa memeriksa update dari GitHub.",
        detail: String((err && err.message) || err),
      });
    }
  }
}

module.exports = {
  checkForUpdates,
  isAllowedHost,
  isNewerVersion,
  parseExpectedSha256,
  verifyFileSha256,
};
