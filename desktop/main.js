const { app, BrowserWindow, Menu, protocol, session, shell } = require("electron");
const fs = require("fs");
const path = require("path");
const { checkForUpdates } = require("./updater");

const APP_SCHEME = "app";
const APP_HOST = "soalin";
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

// Persistent origin so localStorage, IndexedDB, stats, and SM-2 progress survive restarts.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function resolveWebRoot() {
  const packaged = path.join(__dirname, "www");
  if (fs.existsSync(path.join(packaged, "index.html"))) {
    return packaged;
  }
  return path.resolve(__dirname, "..", "dist");
}

function getWindowStatePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(getWindowStatePath(), "utf8");
    const parsed = JSON.parse(raw);
    if (typeof parsed.width === "number" && typeof parsed.height === "number") {
      return parsed;
    }
  } catch {
    // Ignore missing or corrupt state file.
  }
  return { width: 1280, height: 820, isMaximized: false };
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    fs.mkdirSync(path.dirname(getWindowStatePath()), { recursive: true });
    fs.writeFileSync(
      getWindowStatePath(),
      JSON.stringify({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        isMaximized,
      }),
      "utf8"
    );
  } catch {
    // Best-effort persistence.
  }
}

function registerAppProtocol(webRoot) {
  const resolvedRoot = path.resolve(webRoot);
  const indexFallback = path.join(resolvedRoot, "index.html");
  // In-memory cache untuk aset statis agar Electron tidak baca disk berulang kali.
  const assetCache = new Map();
  const MAX_CACHE_BYTES = 24 * 1024 * 1024;
  let cachedBytes = 0;

  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.hostname !== APP_HOST) {
      return new Response("Not Found", { status: 404 });
    }

    let relPath = decodeURIComponent(url.pathname);
    if (relPath === "/" || relPath === "") {
      relPath = "/index.html";
    }

    const hit = assetCache.get(relPath);
    if (hit) {
      return new Response(hit.data, { status: 200, headers: hit.headers });
    }

    const candidate = path.resolve(resolvedRoot, "." + relPath);
    if (candidate !== resolvedRoot && !candidate.startsWith(resolvedRoot + path.sep)) {
      return new Response("Forbidden", { status: 403 });
    }

    let targetFile = candidate;
    let st = null;
    try { st = await fs.promises.stat(targetFile); } catch { st = null; }
    if (!st || st.isDirectory()) {
      if (!path.extname(relPath)) {
        try {
          const fbStat = await fs.promises.stat(indexFallback);
          if (fbStat.isFile()) targetFile = indexFallback;
          else return new Response("Not Found", { status: 404 });
        } catch {
          return new Response("Not Found", { status: 404 });
        }
      } else {
        return new Response("Not Found", { status: 404 });
      }
    }

    const ext = path.extname(targetFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const isDynamic = targetFile === indexFallback || relPath === "/sw.js" || relPath.endsWith("/manifest.js");
    const headers = {
      "Content-Type": contentType,
      "Cache-Control": isDynamic ? "no-cache" : "public, max-age=31536000, immutable",
    };
    const data = await fs.promises.readFile(targetFile);
    if (!isDynamic && data.byteLength <= 4 * 1024 * 1024 && cachedBytes + data.byteLength <= MAX_CACHE_BYTES) {
      assetCache.set(relPath, { data, headers });
      cachedBytes += data.byteLength;
    }
    return new Response(data, { status: 200, headers });
  });
}

function buildMenu(win) {
  const template = [
    {
      label: "Soalin",
      submenu: [
        {
          label: "Cek Update",
          click: () => checkForUpdates(win, { manual: true }),
        },
        { type: "separator" },
        { role: "reload", accelerator: "CmdOrCtrl+R" },
        { role: "forceReload", accelerator: "CmdOrCtrl+Shift+R" },
        { type: "separator" },
        {
          label: "Toggle DevTools",
          accelerator: "F12",
          click: () => win.webContents.toggleDevTools(),
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const state = loadWindowState();
  const iconPath = path.join(resolveWebRoot(), "icon-512.png");

  const win = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: Math.max(state.width || 1280, 480),
    height: Math.max(state.height || 820, 480),
    minWidth: 420,
    minHeight: 520,
    backgroundColor: "#150f2b",
    title: "Soalin",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: true,
    },
  });

  buildMenu(win);

  win.once("ready-to-show", () => {
    if (state.isMaximized) win.maximize();
    win.show();
  });

  win.on("close", () => saveWindowState(win));

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      shell.openExternal(url);
      return { action: "deny" };
    }
    if (url.startsWith(APP_ORIGIN)) {
      return { action: "allow" };
    }
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event, targetUrl) => {
    if (
      !targetUrl.startsWith(APP_ORIGIN) &&
      (targetUrl.startsWith("http://") || targetUrl.startsWith("https://"))
    ) {
      event.preventDefault();
      shell.openExternal(targetUrl);
    }
  });

  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F5") {
      event.preventDefault();
      win.webContents.reload();
    }
  });

  win.loadURL(`${APP_ORIGIN}/index.html`);
  return win;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  let mainWindow = null;

  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    const webRoot = resolveWebRoot();
    registerAppProtocol(webRoot);

    // Allow app://soalin to call the Cloudflare Worker API & bank proxy without CORS block.
    session.defaultSession.webRequest.onHeadersReceived(
      { urls: ["https://soalin.whyutakethisusername.workers.dev/*"] },
      (details, callback) => {
        const responseHeaders = { ...(details.responseHeaders || {}) };
        for (const key of Object.keys(responseHeaders)) {
          if (key.toLowerCase() === "access-control-allow-origin") {
            delete responseHeaders[key];
          }
        }
        responseHeaders["Access-Control-Allow-Origin"] = [APP_ORIGIN];
        callback({ responseHeaders });
      }
    );

    mainWindow = createWindow();

    // Check for newer Windows releases on GitHub shortly after launch.
    setTimeout(() => checkForUpdates(mainWindow, { manual: false }), 4000);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createWindow();
      }
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
