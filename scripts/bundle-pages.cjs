const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const dist = path.join(root, "dist");
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

let html = fs.readFileSync(path.join(root, "index.html"), "utf8");

// Bundle local CSS in exact cascade order
const cssMatches = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="\.\/(css\/[^"]+)">\s*/g)];
const cssBundle = cssMatches.map((m) => `/* ${m[1]} */\n` + fs.readFileSync(path.join(root, m[1]), "utf8")).join("\n");
fs.writeFileSync(path.join(dist, "bundle.css"), cssBundle);
cssMatches.forEach((m, i) => {
  html = html.replace(m[0], i === 0 ? '<link rel="stylesheet" href="./bundle.css">\n' : "");
});

// Bundle local JS in exact execution order (keep external CDN scripts untouched)
const jsMatches = [...html.matchAll(/<script\s+src="\.\/(js\/[^"]+)"><\/script>\s*/g)];
const jsBundle = jsMatches.map((m) => `;/* ${m[1]} */\n` + fs.readFileSync(path.join(root, m[1]), "utf8")).join("\n");
fs.writeFileSync(path.join(dist, "bundle.js"), jsBundle);
jsMatches.forEach((m, i) => {
  html = html.replace(m[0], i === 0 ? '<script src="./bundle.js"></script>\n' : "");
});

fs.writeFileSync(path.join(dist, "index.html"), html);

const copyEntries = ["audio", "fonts", "images", "manifest.webmanifest", "favicon.ico", "favicon-tab.ico", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"];
const missing = copyEntries.filter((entry) => !fs.existsSync(path.join(root, entry)));
if (missing.length) {
  throw new Error(`Asset wajib tidak ditemukan: ${missing.join(", ")}`);
}
for (const entry of copyEntries) {
  fs.cpSync(path.join(root, entry), path.join(dist, entry), { recursive: true });
}

// Derive service worker cache version from build hash (avoids manual CACHE bump).
const buildHash = crypto
  .createHash("sha256")
  .update(cssBundle)
  .update(jsBundle)
  .update(html)
  .digest("hex")
  .slice(0, 10);
const swPath = path.join(root, "sw.js");
if (!fs.existsSync(swPath)) throw new Error("Asset wajib tidak ditemukan: sw.js");
const swSrc = fs.readFileSync(swPath, "utf8");
const swBuilt = swSrc.replace(/const CACHE = "[^"]+";/, `const CACHE = "soalin-${buildHash}";`);
fs.writeFileSync(path.join(dist, "sw.js"), swBuilt);

console.log(`Bundled ${cssMatches.length} CSS + ${jsMatches.length} JS -> dist/ (cache: soalin-${buildHash})`);
