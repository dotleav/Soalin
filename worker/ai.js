const CLASSAI_URL = "https://router.classai.id/v1/chat/completions";
const AI_MODEL = "claude-haiku-5.5";
const BANK_RAW_BASE = "https://raw.githubusercontent.com/dotleav/soalin-bank/main/";
const ALLOWED = [
  "https://dotleav.github.io",
  "https://soalin.onrender.com",
  "https://appassets.androidplatform.net",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "http://localhost:3000",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
];
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 90;
const ipHits = new Map();

function checkRateLimit(ip) {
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

async function callClassaiWithRetry(apiKey, payload) {
  let lastRes = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(CLASSAI_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45000),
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
      "Access-Control-Allow-Headers": "Content-Type",
    };
    const json = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    if (req.method === "GET" && url.pathname.startsWith("/bank/")) {
      const subpath = decodeURIComponent(url.pathname.slice("/bank/".length));
      return handleBankProxy(subpath, env, cors);
    }

    if (req.method === "GET") return json({ ok: true, model: AI_MODEL });
    if (origin && !ALLOWED.includes(origin)) return json({ error: "Origin tidak diizinkan." }, 403);
    if (req.method !== "POST") return json({ error: "Method tidak diizinkan." }, 405);

    const ip = req.headers.get("cf-connecting-ip") || "unknown";
    if (!checkRateLimit(ip)) {
      return new Response(JSON.stringify({ error: "Terlalu banyak permintaan, tunggu sebentar." }), {
        status: 429,
        headers: { ...cors, "Content-Type": "application/json", "Retry-After": "10" },
      });
    }
    if (!env.CLASSAI_KEY) return json({ error: "Konfigurasi kunci AI di server belum lengkap." }, 500);

    const { system = "", user = "", maxTokens = 4000, stream = false } = await req.json().catch(() => ({}));
    if (typeof user !== "string" || !user.trim() || user.length > 60000 || typeof system !== "string") {
      return json({ error: "Input tidak valid atau terlalu panjang." }, 400);
    }

    try {
      const r = await callClassaiWithRetry(env.CLASSAI_KEY, {
        model: AI_MODEL,
        messages: [...(system ? [{ role: "system", content: system }] : []), { role: "user", content: user }],
        max_tokens: Math.max(1, Math.min(Math.floor(Number(maxTokens)) || 4000, 8000)),
        temperature: 0.2,
        ...(stream ? { stream: true } : {}),
      });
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
