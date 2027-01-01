// ── Format .soalin — bundle kuis khusus Soalin (terkompresi + terenkripsi) ──
// Tanpa password: pakai CompressionStream("deflate-raw") + Web Crypto AES-256-GCM.
// Struktur biner: [8 byte magic "SOALIN\x01\x00"] [12 byte IV acak] [ciphertext + 16 byte tag GCM].
// Word, PDF viewer, ZIP, dan Notepad tidak bisa membuka file ini.
const SOALIN_MAGIC = new Uint8Array([0x53, 0x4f, 0x41, 0x4c, 0x49, 0x4e, 0x01, 0x00]); // "SOALIN\x01\x00"
const SOALIN_IV_LEN = 12;
const SOALIN_HEADER_LEN = SOALIN_MAGIC.byteLength + SOALIN_IV_LEN;
const SOALIN_SEED = new Uint8Array([
  0x53, 0x6f, 0x61, 0x6c, 0x69, 0x6e, 0x2d, 0x42,
  0x61, 0x6e, 0x6b, 0x2d, 0x56, 0x31, 0x2d, 0x50,
  0x72, 0x69, 0x76, 0x61, 0x74, 0x65, 0x2d, 0x53,
  0x63, 0x72, 0x61, 0x6d, 0x62, 0x6c, 0x65, 0x21,
]);

let _soalinKeyPromise = null;

function _getSoalinKey() {
  if (!_soalinKeyPromise) {
    _soalinKeyPromise = crypto.subtle
      .digest("SHA-256", SOALIN_SEED)
      .then((raw) => crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]));
  }
  return _soalinKeyPromise;
}

function isSoalinBuffer(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8.byteLength < SOALIN_HEADER_LEN + 16) return false;
  for (let i = 0; i < SOALIN_MAGIC.byteLength; i++) {
    if (u8[i] !== SOALIN_MAGIC[i]) return false;
  }
  return true;
}

function _bytesToBase64(u8) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode(...u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function _base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function _readAllStreamBytes(stream) {
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out;
}

async function _deflateBytes(u8) {
  const stream = new Blob([u8]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return _readAllStreamBytes(stream);
}

async function _inflateBytes(u8) {
  const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return _readAllStreamBytes(stream);
}

async function encodeSoalinFile(rec) {
  if (!rec || !Array.isArray(rec.questions)) {
    throw new Error("Data kuis tidak valid untuk diekspor ke .soalin.");
  }
  const serializedBlobs = [];
  for (const b of (rec.blobs || [])) {
    if (!b) { serializedBlobs.push(null); continue; }
    const u8 = new Uint8Array(await b.arrayBuffer());
    serializedBlobs.push({ type: b.type || "application/octet-stream", data: _bytesToBase64(u8) });
  }
  const payload = {
    v: 1,
    title: rec.title || "Soalin Quiz",
    savedAt: rec.savedAt || Date.now(),
    tag: rec.tag || "",
    questions: rec.questions.map((q) => {
      const copy = { ...q };
      delete copy.sources;
      return copy;
    }),
    blobs: serializedBlobs,
  };
  const plain = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = await _deflateBytes(plain);
  const iv = crypto.getRandomValues(new Uint8Array(SOALIN_IV_LEN));
  const key = await _getSoalinKey();
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: SOALIN_MAGIC }, key, compressed);
  const cipher = new Uint8Array(cipherBuf);
  const out = new Uint8Array(SOALIN_HEADER_LEN + cipher.byteLength);
  out.set(SOALIN_MAGIC, 0);
  out.set(iv, SOALIN_MAGIC.byteLength);
  out.set(cipher, SOALIN_HEADER_LEN);
  return new Blob([out], { type: "application/octet-stream" });
}

async function decodeSoalinFile(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (!isSoalinBuffer(u8)) {
    throw new Error("File bukan format .soalin yang valid.");
  }
  const iv = u8.subarray(SOALIN_MAGIC.byteLength, SOALIN_HEADER_LEN);
  const cipher = u8.subarray(SOALIN_HEADER_LEN);
  const key = await _getSoalinKey();
  let compressed;
  try {
    compressed = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: SOALIN_MAGIC }, key, cipher));
  } catch {
    throw new Error("File .soalin rusak atau sudah dimodifikasi.");
  }
  let plain;
  try {
    plain = await _inflateBytes(compressed);
  } catch {
    throw new Error("Isi file .soalin tidak bisa dibaca.");
  }
  const data = JSON.parse(new TextDecoder().decode(plain));
  if (!data || data.v !== 1 || !Array.isArray(data.questions)) {
    throw new Error("Versi atau isi file .soalin tidak didukung.");
  }
  const blobs = (data.blobs || []).map((b) =>
    b && b.data ? new Blob([_base64ToBytes(b.data)], { type: b.type || "application/octet-stream" }) : null
  );
  const questions = data.questions;
  let normal = 0, rusak = 0, isian = 0;
  for (const q of questions) {
    if (q.isBroken) rusak++;
    else if (q.isIsian) isian++;
    else normal++;
  }
  return {
    title: data.title || "",
    tag: data.tag || "",
    questions,
    blobs,
    stats: {
      normal,
      rusak,
      isian,
      images: blobs.filter(Boolean).length,
      skippedExt: [],
    },
  };
}

async function downloadSoalinById(recId) {
  const rec = await loadCustomFull(recId);
  if (!rec) { dropMsg = "[err] Kuis tidak ditemukan."; render(); return; }
  try {
    const blob = await encodeSoalinFile(rec);
    const slug = String(rec.title || "soalin").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "soalin";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${slug}.soalin`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  } catch (e) {
    dropMsg = `[err] Gagal ekspor .soalin: ${e.message}`;
    render();
  }
}
