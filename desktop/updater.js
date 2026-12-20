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

function createProgressWindow(parentWin, versionTag) {
  try {
    const { BrowserWindow } = require("electron");
    if (!BrowserWindow) return null;
    const progressWin = new BrowserWindow({
      parent: parentWin && !parentWin.isDestroyed() ? parentWin : undefined,
      modal: false,
      width: 420,
      height: 175,
      resizable: false,
      minimizable: true,
      maximizable: false,
      autoHideMenuBar: true,
      backgroundColor: "#150f2b",
      title: `Update Soalin ${versionTag}`,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    const html = `<!doctype html>
<html lang="id"><head><meta charset="utf-8">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px 22px; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #150f2b; color: #f3f4f6; display: flex; flex-direction: column; justify-content: center; height: 100vh; }
  h1 { margin: 0 0 8px; font-size: 15px; font-weight: 600; }
  #status { margin: 0 0 14px; font-size: 13px; color: #cbd5e1; }
  .track { width: 100%; height: 10px; border-radius: 999px; background: rgba(255,255,255,0.12); overflow: hidden; }
  .fill { height: 100%; width: 0%; border-radius: 999px; background: linear-gradient(90deg, #60a5fa, #34d399); transition: width 160ms ease; }
  .fill.indeterminate { width: 35%; animation: slide 1.1s infinite ease-in-out; }
  @keyframes slide { 0% { transform: translateX(-110%); } 100% { transform: translateX(320%); } }
</style></head><body>
  <h1>Mengunduh Update ${String(versionTag || "").replace(/[&<>"']/g, "")}</h1>
  <p id="status">Menyiapkan unduhan...</p>
  <div class="track"><div id="fill" class="fill indeterminate"></div></div>
</body></html>`;
    progressWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return progressWin;
  } catch {
    return null;
  }
}

function updateProgressUI(parentWin, progressWin, { ratio = -1, text = "" } = {}) {
  if (parentWin && !parentWin.isDestroyed() && typeof parentWin.setProgressBar === "function") {
    parentWin.setProgressBar(ratio);
  }
  if (!progressWin || progressWin.isDestroyed()) return;
  const safeText = JSON.stringify(String(text || ""));
  const hasPercent = ratio >= 0 && ratio <= 1;
  const pct = hasPercent ? Math.round(ratio * 100) : 0;
  const js = `(() => {
    const s = document.getElementById("status");
    const f = document.getElementById("fill");
    if (s) s.textContent = ${safeText};
    if (f) {
      if (${hasPercent}) { f.classList.remove("indeterminate"); f.style.width = "${pct}%"; }
      else { f.classList.add("indeterminate"); }
    }
  })()`;
  progressWin.webContents.executeJavaScript(js).catch(() => {});
}

function downloadFile(targetUrl, destPath, onProgress, redirectCount = 0) {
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
          return downloadFile(next, destPath, onProgress, redirectCount + 1).then(resolve, reject);
        }
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        const totalBytes = parseInt(res.headers["content-length"] || "0", 10) || 0;
        let receivedBytes = 0;
        let lastEmit = 0;
        if (onProgress) onProgress(0, totalBytes);
        const file = fs.createWriteStream(destPath, { mode: 0o600 });
        res.on("data", (chunk) => {
          receivedBytes += chunk.length;
          const now = Date.now();
          if (onProgress && (now - lastEmit >= 120 || (totalBytes && receivedBytes >= totalBytes))) {
            lastEmit = now;
            onProgress(receivedBytes, totalBytes);
          }
        });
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
      const progressWin = createProgressWindow(win, latest.tag_name);
      let tmpDir = "";
      try {
        updateProgressUI(win, progressWin, { ratio: 2, text: "Memeriksa checksum rilis..." });
        const expectedSha = await resolveExpectedSha256(latest, setupAsset);
        if (!expectedSha) {
          updateProgressUI(win, progressWin, { ratio: -1 });
          if (progressWin && !progressWin.isDestroyed()) progressWin.close();
          await dialog.showMessageBox(win, {
            type: "warning",
            title: "Verifikasi Update Gagal",
            message: "Checksum SHA-256 tidak ditemukan pada rilis ini.",
            detail: "Demi keamanan, installer tidak dijalankan otomatis. Silakan unduh manual dari halaman rilis.",
          });
          if (latest.html_url) shell.openExternal(latest.html_url);
          return;
        }
        tmpDir = fs.mkdtempSync(path.join(app.getPath("temp"), "soalin-update-"));
        const dest = path.join(tmpDir, path.basename(setupAsset.name));
        await downloadFile(setupAsset.browser_download_url, dest, (received, total) => {
          const mbDone = (received / (1024 * 1024)).toFixed(1);
          if (total > 0) {
            const ratio = Math.min(1, received / total);
            const mbTotal = (total / (1024 * 1024)).toFixed(1);
            updateProgressUI(win, progressWin, {
              ratio,
              text: `Mengunduh: ${Math.round(ratio * 100)}% (${mbDone} / ${mbTotal} MB)`,
            });
          } else {
            updateProgressUI(win, progressWin, {
              ratio: 2,
              text: `Mengunduh: ${mbDone} MB...`,
            });
          }
        });
        updateProgressUI(win, progressWin, { ratio: 1, text: "Memverifikasi file update..." });
        if (!verifyFileSha256(dest, expectedSha)) {
          fs.unlinkSync(dest);
          throw new Error("Checksum SHA-256 installer tidak cocok. Unduhan dibatalkan.");
        }
        updateProgressUI(win, progressWin, { ratio: 1, text: "Selesai! Menjalankan installer..." });
        await new Promise((r) => setTimeout(r, 800));
        updateProgressUI(win, progressWin, { ratio: -1 });
        if (progressWin && !progressWin.isDestroyed()) progressWin.close();
        spawn(dest, [], { detached: true, stdio: "ignore" }).unref();
        app.quit();
      } catch (err) {
        updateProgressUI(win, progressWin, { ratio: -1 });
        if (progressWin && !progressWin.isDestroyed()) progressWin.close();
        if (tmpDir) {
          try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
        }
        await dialog.showMessageBox(win, {
          type: "warning",
          title: "Update Gagal",
          message: "Gagal mengunduh atau menjalankan update.",
          detail: String((err && err.message) || err),
        });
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
