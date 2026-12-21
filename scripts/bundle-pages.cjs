const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const dist = path.join(root, "dist");
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

let html = fs.readFileSync(path.join(root, "index.html"), "utf8");

// Safe zero-dependency CSS minifier (keeps strings & calc() spaces intact)
function minifyCss(css) {
  let out = "";
  let i = 0;
  let quote = "";
  while (i < css.length) {
    const ch = css[i];
    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < css.length) { out += css[++i]; }
      else if (ch === quote) quote = "";
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i++;
      continue;
    }
    if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end === -1 ? css.length : end + 2;
      continue;
    }
    if (ch === "\n" || ch === "\r" || ch === "\t" || ch === " ") {
      let j = i + 1;
      while (j < css.length && /\s/.test(css[j])) j++;
      const prev = out[out.length - 1] || "";
      const next = css[j] || "";
      const dropAfter = "{};,";
      const dropBefore = "{};,";
      if (prev && next && !dropAfter.includes(prev) && !dropBefore.includes(next)) {
        out += " ";
      }
      i = j;
      continue;
    }
    out += ch;
    i++;
  }
  return out.replace(/;\}/g, "}").trim();
}

// Bundle local CSS in exact cascade order
const cssMatches = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="\.\/(css\/[^"]+)">\s*/g)];
const rawCss = cssMatches.map((m) => fs.readFileSync(path.join(root, m[1]), "utf8")).join("\n");
const cssBundle = minifyCss(rawCss);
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
