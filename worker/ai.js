const CLASSAI_URL = "https://router.classai.id/v1/chat/completions";
const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const DEFAULT_TASK = "chat";
const TASK_CONFIG = {
  // Hemat maksimal untuk chat tanya AI & grading isian
  chat:     { model: "claude-haiku-4.5",  maxTokens: 1000,  timeoutMs: 30000, temperature: 0.2, maxInputChars: 12000 },
  explain:  { model: "claude-haiku-4.5",  maxTokens: 1000,  timeoutMs: 30000, temperature: 0.2, maxInputChars: 12000 },
  grade:    { model: "claude-haiku-4.5",  maxTokens: 350,   timeoutMs: 30000, temperature: 0.1, maxInputChars: 8000 },
  // Kualitas maksimal untuk rekonstruksi & pembuatan soal (token lega)
  recon:    { model: "claude-sonnet-5.5", maxTokens: 16000, timeoutMs: 90000, temperature: 0.2, maxInputChars: 100000 },
  generate: { model: "claude-sonnet-5.5", maxTokens: 16000, timeoutMs: 90000, temperature: 0.2, maxInputChars: 100000 },
};
const BANK_RAW_BASE = "https://raw.githubusercontent.com/dotleav/soalin-bank/main/";
const ALLOWED = [
  "https://dotleav.github.io",
  "https://soalin.onrender.com",
  "https://appassets.androidplatform.net",
  "app://soalin",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "http://localhost:3000",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
];
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 90;
const ipHits = new Map();

function checkRateLimitMemory(ip) {
  const now = Date.now();
  const hits = (ipHits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_MAX_REQ) return false;
  hits.push(now);
  ipHits.set(ip, hits);
  if (ipHits.size > 500) {
    for (const [k, v] of ipHits) if (!v.length || now - v[v.length - 1] >= RATE_WINDOW_MS) ipHits.delete(k);
  }
  return true;
}

async function checkRateLimit(ip, env) {
  if (env && env.RATE_LIMIT && typeof env.RATE_LIMIT.get === "function" && typeof env.RATE_LIMIT.put === "function") {
    const bucket = Math.floor(Date.now() / RATE_WINDOW_MS);
    const key = `rl:${ip}:${bucket}`;
    try {
      const current = parseInt((await env.RATE_LIMIT.get(key)) || "0", 10) || 0;
      if (current >= RATE_MAX_REQ) return false;
      await env.RATE_LIMIT.put(key, String(current + 1), { expirationTtl: 120 });
      return true;
    } catch (err) {
      console.warn("KV rate limit error, fallback ke memory:", err);
    }
  }
  return checkRateLimitMemory(ip);
}

async function verifyTurnstile(token, ip, origin, env) {
  // Jika secret belum dikonfigurasi, atau panggilan berasal dari desktop Electron (app://soalin), lewati Turnstile.
  if (!env || !env.TURNSTILE_SECRET || origin === "app://soalin") return true;
  if (!token || typeof token !== "string") return false;
  try {
    const body = new URLSearchParams({
      secret: env.TURNSTILE_SECRET,
      response: token,
      ...(ip && ip !== "unknown" ? { remoteip: ip } : {}),
    });
    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => ({}));
    return data && data.success === true;
  } catch {
    return false;
  }
}

const BANK_MIME_BY_EXT = {
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
  ".avif": "image/avif",
};

export function isValidBankPath(subpath) {
  if (!subpath || typeof subpath !== "string") return false;
  if (subpath.includes("..") || subpath.startsWith("/") || /[\\\r\n\0?#]/.test(subpath)) return false;
  return subpath === "index.json" || subpath === "stacks.json" || /^(packages|images)\/[^?#\r\n\\]+$/.test(subpath);
}

async function handleBankProxy(subpath, env, cors) {
  if (!isValidBankPath(subpath)) {
    return new Response(JSON.stringify({ error: "Path bank tidak valid." }), {
      status: 400,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }
  const headers = { "User-Agent": "soalin-worker" };
  if (env.BANK_TOKEN) headers.Authorization = `Bearer ${env.BANK_TOKEN}`;
  const encodedPath = subpath.split("/").map(encodeURIComponent).join("/");
  const ghRes = await fetch(BANK_RAW_BASE + encodedPath, { headers, signal: AbortSignal.timeout(15000) });
  if (!ghRes.ok) {
    return new Response(JSON.stringify({ error: `Bank error ${ghRes.status}` }), {
      status: ghRes.status === 404 ? 404 : 502,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }
  const isJson = subpath.endsWith(".json");
  const extMatch = subpath.toLowerCase().match(/\.[a-z0-9]+$/);
  const contentType = (extMatch && BANK_MIME_BY_EXT[extMatch[0]])
    || ghRes.headers.get("content-type")
    || "application/octet-stream";
  return new Response(ghRes.body, {
    status: 200,
    headers: {
      ...cors,
      "Content-Type": contentType,
      "Cache-Control": isJson ? "public, max-age=60" : "public, max-age=86400",
    },
  });
}

async function callClassaiWithRetry(apiKey, payload, timeoutMs = 45000) {
  let lastRes = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(CLASSAI_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    lastRes = r;
    if (r.ok || (r.status !== 429 && r.status < 500) || attempt === 1) return r;
    const ra = Number(r.headers.get("retry-after"));
    const waitMs = r.status === 429 && Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 3000) : 800;
    await new Promise((res) => setTimeout(res, waitMs));
  }
  return lastRes;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get("origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED.includes(origin) ? origin : "https://dotleav.github.io",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Turnstile-Token",
    };
    const json = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    if (req.method === "GET" && url.pathname.startsWith("/bank/")) {
      const ip = req.headers.get("cf-connecting-ip") || "unknown";
      if (!(await checkRateLimit(ip, env))) {
        return new Response(JSON.stringify({ error: "Terlalu banyak permintaan, tunggu sebentar." }), {
          status: 429, headers: { ...cors, "Content-Type": "application/json", "Retry-After": "10" },
        });
      }
      const subpath = decodeURIComponent(url.pathname.slice("/bank/".length));
      return handleBankProxy(subpath, env, cors);
    }

    if (req.method === "GET") {
      return json({
        ok: true,
        model: TASK_CONFIG[DEFAULT_TASK].model,
        models: Object.fromEntries(Object.entries(TASK_CONFIG).map(([k, v]) => [k, v.model])),
      });
    }
    // Hanya menyaring akses browser lintas-origin; verifikasi Turnstile menjaga kuota AI dari skrip otomatis.
    if (!ALLOWED.includes(origin)) return json({ error: "Origin tidak diizinkan." }, 403);
    if (req.method !== "POST") return json({ error: "Method tidak diizinkan." }, 405);

    const ip = req.headers.get("cf-connecting-ip") || "unknown";
    if (!(await checkRateLimit(ip, env))) {
      return new Response(JSON.stringify({ error: "Terlalu banyak permintaan, tunggu sebentar." }), {
        status: 429,
        headers: { ...cors, "Content-Type": "application/json", "Retry-After": "10" },
      });
    }
    if (!env.CLASSAI_KEY) return json({ error: "Konfigurasi kunci AI di server belum lengkap." }, 500);

    const payloadIn = await req.json().catch(() => ({}));
    const turnstileToken = payloadIn.turnstileToken || req.headers.get("x-turnstile-token") || "";
    if (!(await verifyTurnstile(turnstileToken, ip, origin, env))) {
      return json({ error: "Verifikasi anti-bot gagal. Muat ulang halaman lalu coba lagi." }, 403);
    }

    const { system = "", user = "", maxTokens, task = DEFAULT_TASK, stream = false } = payloadIn;
    const taskKey = typeof task === "string" && Object.prototype.hasOwnProperty.call(TASK_CONFIG, task) ? task : DEFAULT_TASK;
    const cfg = TASK_CONFIG[taskKey];

    if (typeof user !== "string" || !user.trim() || user.length > cfg.maxInputChars || typeof system !== "string") {
      return json({ error: "Input tidak valid atau terlalu panjang." }, 400);
    }

    const reqMaxTokens = Math.max(1, Math.min(Math.floor(Number(maxTokens)) || cfg.maxTokens, cfg.maxTokens));

    try {
      const r = await callClassaiWithRetry(
        env.CLASSAI_KEY,
        {
          model: cfg.model,
          messages: [...(system ? [{ role: "system", content: system }] : []), { role: "user", content: user }],
          max_tokens: reqMaxTokens,
          temperature: cfg.temperature,
          ...(stream ? { stream: true } : {}),
        },
        cfg.timeoutMs
      );
      if (stream && r.ok && r.body) {
        return new Response(r.body, {
          status: 200,
          headers: { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
        });
      }
      const data = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: data?.error?.message || `Router AI error ${r.status}` }, 502);
      return json({ text: data?.choices?.[0]?.message?.content || "" });
    } catch (err) {
      const isTimeout = err && err.name === "TimeoutError";
      return json({ error: isTimeout ? "Permintaan AI timeout, coba lagi." : "Gagal menghubungi AI." }, isTimeout ? 504 : 502);
    }
  },
};
