const CLASSAI_URL = "https://router.classai.id/v1/chat/completions";
const AI_MODEL = "claude-haiku-5.5";
const ALLOWED = [
  "https://dotleav.github.io",
  "https://soalin.onrender.com",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "http://localhost:3000",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
];
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 30;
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
    await new Promise((res) => setTimeout(res, 600));
  }
  return lastRes;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED.includes(origin) ? origin : "https://dotleav.github.io",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };
    const json = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (req.method === "GET") return json({ ok: true, model: AI_MODEL });
    if (origin && !ALLOWED.includes(origin)) return json({ error: "Origin tidak diizinkan." }, 403);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return json({ error: "Method tidak diizinkan." }, 405);

    const ip = req.headers.get("cf-connecting-ip") || "unknown";
    if (!checkRateLimit(ip)) return json({ error: "Terlalu banyak permintaan, tunggu sebentar." }, 429);

    const { system = "", user = "", maxTokens = 4000, stream = false } = await req.json().catch(() => ({}));
    if (typeof user !== "string" || !user.trim() || user.length > 60000 || typeof system !== "string") {
      return json({ error: "Input tidak valid atau terlalu panjang." }, 400);
    }

    try {
      const r = await callClassaiWithRetry(env.CLASSAI_KEY, {
        model: AI_MODEL,
        messages: [...(system ? [{ role: "system", content: system }] : []), { role: "user", content: user }],
        max_tokens: Math.min(Number(maxTokens) || 4000, 8000),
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
