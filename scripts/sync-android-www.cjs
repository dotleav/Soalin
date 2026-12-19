const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const dist = path.join(root, "dist");
const www = path.join(root, "android", "app", "src", "main", "assets", "www");

// Reuse the existing zero-dependency bundler so web and APK always ship the same bundle.
execFileSync(process.execPath, [path.join(__dirname, "bundle-pages.cjs")], {
  cwd: root,
  stdio: "inherit",
});

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });
fs.cpSync(dist, www, { recursive: true });

console.log(`Synced dist/ -> ${path.relative(root, www)}`);
