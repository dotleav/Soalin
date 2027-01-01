// ── Format .soalin — bundle kuis khusus Soalin (terkompresi + terenkripsi) ──
// Mendukung 2 versi:
//   v1 (lama, tanpa password):
//     [8 byte magic "SOALIN\x01\x00"] [12 byte IV] [ciphertext + 16 byte tag GCM]
//   v2 (baru, opsional password):
//     [8 byte magic "SOALIN\x02\x00"] [1 byte flags]
//       flags=0x00 (tanpa password): [12 byte IV] [ciphertext + 16 byte tag GCM]
//       flags=0x01 (dengan password): [4 byte iterations BE] [16 byte salt] [12 byte IV] [ciphertext + 16 byte tag GCM]
// Word, PDF viewer, ZIP, dan Notepad tidak bisa membuka file ini.
const SOALIN_MAGIC_V1 = new Uint8Array([0x53, 0x4f, 0x41, 0x4c, 0x49, 0x4e, 0x01, 0x00]); // "SOALIN\x01\x00"
const SOALIN_MAGIC_V2 = new Uint8Array([0x53, 0x4f, 0x41, 0x4c, 0x49, 0x4e, 0x02, 0x00]); // "SOALIN\x02\x00"
const SOALIN_FLAG_PASSWORD = 0x01;
const SOALIN_SALT_LEN = 16;
const SOALIN_IV_LEN = 12;
const SOALIN_DEFAULT_ITERATIONS = 200000;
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

async function _deriveSoalinPasswordKey(password, salt, iterations) {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(password)),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function _matchMagic(u8, magic) {
  if (u8.byteLength < magic.byteLength) return false;
  for (let i = 0; i < magic.byteLength; i++) {
    if (u8[i] !== magic[i]) return false;
  }
  return true;
}

function _getSoalinVersion(u8) {
  if (_matchMagic(u8, SOALIN_MAGIC_V2)) return 2;
  if (_matchMagic(u8, SOALIN_MAGIC_V1)) return 1;
  return 0;
}

function isSoalinBuffer(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const ver = _getSoalinVersion(u8);
  if (ver === 1) return u8.byteLength >= 8 + SOALIN_IV_LEN + 16;
  if (ver === 2) {
    if (u8.byteLength < 9) return false;
    const flags = u8[8];
    const minHeader = (flags & SOALIN_FLAG_PASSWORD)
      ? 8 + 1 + 4 + SOALIN_SALT_LEN + SOALIN_IV_LEN
      : 8 + 1 + SOALIN_IV_LEN;
    return u8.byteLength >= minHeader + 16;
  }
  return false;
}

function isSoalinPasswordProtected(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return _getSoalinVersion(u8) === 2 && u8.byteLength >= 9 && (u8[8] & SOALIN_FLAG_PASSWORD) !== 0;
}

function _writeUint32BE(arr, offset, val) {
  arr[offset] = (val >>> 24) & 0xff;
  arr[offset + 1] = (val >>> 16) & 0xff;
  arr[offset + 2] = (val >>> 8) & 0xff;
  arr[offset + 3] = val & 0xff;
}

function _readUint32BE(arr, offset) {
  return ((arr[offset] << 24) | (arr[offset + 1] << 16) | (arr[offset + 2] << 8) | arr[offset + 3]) >>> 0;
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

function _soalinError(message, code) {
  const err = new Error(message);
  if (code) err.code = code;
  return err;
}

async function encodeSoalinFile(rec, options = {}) {
  if (!rec || !Array.isArray(rec.questions)) {
    throw new Error("Data kuis tidak valid untuk diekspor ke .soalin.");
  }
  const password = options && typeof options.password === "string" ? options.password : "";
  const usePassword = password.length > 0;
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

  if (usePassword) {
    const iterations = SOALIN_DEFAULT_ITERATIONS;
    const salt = crypto.getRandomValues(new Uint8Array(SOALIN_SALT_LEN));
    const aad = new Uint8Array(8 + 1 + 4 + SOALIN_SALT_LEN);
    aad.set(SOALIN_MAGIC_V2, 0);
    aad[8] = SOALIN_FLAG_PASSWORD;
    _writeUint32BE(aad, 9, iterations);
    aad.set(salt, 13);

    const key = await _deriveSoalinPasswordKey(password, salt, iterations);
    const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, compressed);
    const cipher = new Uint8Array(cipherBuf);
    const out = new Uint8Array(aad.byteLength + SOALIN_IV_LEN + cipher.byteLength);
    out.set(aad, 0);
    out.set(iv, aad.byteLength);
    out.set(cipher, aad.byteLength + SOALIN_IV_LEN);
    return new Blob([out], { type: "application/octet-stream" });
  }

  const aad = new Uint8Array(9);
  aad.set(SOALIN_MAGIC_V2, 0);
  aad[8] = 0x00;

  const key = await _getSoalinKey();
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, compressed);
  const cipher = new Uint8Array(cipherBuf);
  const out = new Uint8Array(aad.byteLength + SOALIN_IV_LEN + cipher.byteLength);
  out.set(aad, 0);
  out.set(iv, aad.byteLength);
  out.set(cipher, aad.byteLength + SOALIN_IV_LEN);
  return new Blob([out], { type: "application/octet-stream" });
}

async function decodeSoalinFile(buf, options = {}) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (!isSoalinBuffer(u8)) {
    throw _soalinError("File bukan format .soalin yang valid.", "SOALIN_INVALID");
  }
  const ver = _getSoalinVersion(u8);
  const password = options && typeof options.password === "string" ? options.password : "";
  let key, iv, cipher, aad;

  if (ver === 1) {
    aad = SOALIN_MAGIC_V1;
    iv = u8.subarray(8, 8 + SOALIN_IV_LEN);
    cipher = u8.subarray(8 + SOALIN_IV_LEN);
    key = await _getSoalinKey();
  } else {
    const flags = u8[8];
    if (flags & SOALIN_FLAG_PASSWORD) {
      if (!password) {
        throw _soalinError("File .soalin ini dikunci password. Masukkan password untuk membukanya.", "SOALIN_PASSWORD_REQUIRED");
      }
      const iterations = _readUint32BE(u8, 9);
      if (iterations < 10000 || iterations > 2000000) {
        throw _soalinError("Parameter keamanan file .soalin tidak valid.", "SOALIN_INVALID");
      }
      const salt = u8.subarray(13, 13 + SOALIN_SALT_LEN);
      aad = u8.subarray(0, 13 + SOALIN_SALT_LEN);
      iv = u8.subarray(13 + SOALIN_SALT_LEN, 13 + SOALIN_SALT_LEN + SOALIN_IV_LEN);
      cipher = u8.subarray(13 + SOALIN_SALT_LEN + SOALIN_IV_LEN);
      key = await _deriveSoalinPasswordKey(password, salt, iterations);
    } else {
      aad = u8.subarray(0, 9);
      iv = u8.subarray(9, 9 + SOALIN_IV_LEN);
      cipher = u8.subarray(9 + SOALIN_IV_LEN);
      key = await _getSoalinKey();
    }
  }

  let compressed;
  try {
    compressed = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, key, cipher));
  } catch {
    if (ver === 2 && (u8[8] & SOALIN_FLAG_PASSWORD)) {
      throw _soalinError("Password salah atau file .soalin rusak.", "SOALIN_WRONG_PASSWORD");
    }
    throw _soalinError("File .soalin rusak atau sudah dimodifikasi.", "SOALIN_CORRUPT");
  }
  let plain;
  try {
    plain = await _inflateBytes(compressed);
  } catch {
    throw _soalinError("Isi file .soalin tidak bisa dibaca.", "SOALIN_CORRUPT");
  }
  const data = JSON.parse(new TextDecoder().decode(plain));
  if (!data || data.v !== 1 || !Array.isArray(data.questions)) {
    throw _soalinError("Versi atau isi file .soalin tidak didukung.", "SOALIN_INVALID");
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

function promptSoalinExportPassword(title) {
  const name = title ? ` "${title}"` : "";
  const input = prompt(`Masukkan password untuk mengunci${name}.soalin (kosongkan jika tanpa password):`, "");
  if (input === null) return null; // dibatalkan
  return input;
}

function triggerSoalinDownload(blob, title) {
  const slug = String(title || "soalin").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "soalin";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${slug}.soalin`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

async function downloadSoalinById(recId) {
  const rec = await loadCustomFull(recId);
  if (!rec) { dropMsg = "[err] Kuis tidak ditemukan."; render(); return; }
  const password = promptSoalinExportPassword(rec.title);
  if (password === null) return;
  try {
    const blob = await encodeSoalinFile(rec, { password });
    triggerSoalinDownload(blob, rec.title);
  } catch (e) {
    dropMsg = `[err] Gagal ekspor .soalin: ${e.message}`;
    render();
  }
}
