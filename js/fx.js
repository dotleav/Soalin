// ── P5 sword stab: diagonal, nancep tepat di tombol jawaban & ikut bergerak saat layout berubah ──
function resolveP5TargetBtn() {
  if (window.p5LastQid != null && window.p5LastLetter) {
    const qidSel = String(window.p5LastQid).replace(/"/g, '\"');
    const letSel = String(window.p5LastLetter).replace(/"/g, '\"');
    const live = document.querySelector('.option[data-qid="' + qidSel + '"][data-letter="' + letSel + '"]');
    if (live) return live;
  }
  if (window.p5LastOptionEl && document.body.contains(window.p5LastOptionEl)) {
    return window.p5LastOptionEl;
  }
  if (window.p5LastLetter) {
    const letSel = String(window.p5LastLetter).replace(/"/g, '\"');
    return document.querySelector('.option[data-letter="' + letSel + '"]');
  }
  return null;
}

function playSwordStab(swordEl, initialBtn) {
  if (swordEl._swordAnim) {
    try { swordEl._swordAnim.cancel(); } catch (e) {}
    swordEl._swordAnim = null;
  }
  if (swordEl._cleanup) {
    swordEl._cleanup();
    swordEl._cleanup = null;
  }
  if (swordEl._trackRaf) {
    cancelAnimationFrame(swordEl._trackRaf);
    swordEl._trackRaf = null;
  }
  if (swordEl._launchRaf) {
    cancelAnimationFrame(swordEl._launchRaf);
    swordEl._launchRaf = null;
  }

  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  // Tunggu 1 animation frame agar DOM hasil render() + ekspansi penjelasan selesai di-layout
  swordEl._launchRaf = requestAnimationFrame(() => {
    swordEl._launchRaf = null;
    const SWORD_TIP_OFFSET_X = 38.4;
    const SWORD_TIP_OFFSET_Y = 148.5;

    const getTargetPoint = () => {
      const btn = resolveP5TargetBtn() || initialBtn;
      if (btn && document.body.contains(btn)) {
        const rect = btn.getBoundingClientRect();
        return {
          x: rect.left + Math.min(rect.width * 0.74, Math.max(rect.width * 0.55, rect.width - 52)),
          y: rect.top + Math.min(rect.height * 0.5, 42),
        };
      }
      return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    };

    const flashEl = document.getElementById("p5SwordFlash");
    const syncPosition = () => {
      const pt = getTargetPoint();
      swordEl.style.left = (pt.x - SWORD_TIP_OFFSET_X) + "px";
      swordEl.style.top = (pt.y - SWORD_TIP_OFFSET_Y) + "px";
      if (flashEl && flashEl._flashAnim) {
        flashEl.style.left = pt.x + "px";
        flashEl.style.top = pt.y + "px";
      }
      return pt;
    };

    const pt0 = syncPosition();
    const jitter = (Math.random() - 0.5) * 14;
    const travelDeg = 135 + jitter;
    const dist = Math.max(360, Math.min(540, window.innerWidth * 0.45));
    const rad = (travelDeg * Math.PI) / 180;
    const startOffsetX = -Math.cos(rad) * dist;
    const startOffsetY = -Math.sin(rad) * dist;
    const rotateDeg = travelDeg - 90;
    const TOTAL_DURATION = 1150;
    const exitX = startOffsetX * 0.22;
    const exitY = startOffsetY * 0.22;

    const keyframes = [
      { opacity: 0.25, transform: `translate(${startOffsetX}px, ${startOffsetY}px) rotate(${rotateDeg}deg) scale(0.92)`, offset: 0, easing: "cubic-bezier(0.08, 0.96, 0.2, 1)" },
      { opacity: 1, transform: `translate(4px, 4px) rotate(${rotateDeg}deg) scale(1.18)`, offset: 0.10, easing: "ease-out" },
      { opacity: 1, transform: `translate(0px, 0px) rotate(${rotateDeg - 3.5}deg) scale(0.95)`, offset: 0.16, easing: "ease-out" },
      { opacity: 1, transform: `translate(0px, 0px) rotate(${rotateDeg + 1.5}deg) scale(1.02)`, offset: 0.21, easing: "ease-out" },
      { opacity: 1, transform: `translate(0px, 0px) rotate(${rotateDeg}deg) scale(1)`, offset: 0.26, easing: "linear" },
      { opacity: 1, transform: `translate(0px, 0px) rotate(${rotateDeg}deg) scale(1)`, offset: 0.78, easing: "cubic-bezier(0.55, 0, 1, 0.45)" },
      { opacity: 0, transform: `translate(${exitX}px, ${exitY}px) rotate(${rotateDeg}deg) scale(0.88)`, offset: 1 }
    ];

    try {
      swordEl._swordAnim = swordEl.animate(keyframes, {
        duration: TOTAL_DURATION,
        easing: "linear",
        fill: "forwards",
      });
      // Re-sync hanya saat scroll/resize (bukan getBoundingClientRect tiap frame 60fps).
      const onMove = () => {
        if (!swordEl._swordAnim) return;
        if (swordEl._trackRaf) return;
        swordEl._trackRaf = requestAnimationFrame(() => {
          swordEl._trackRaf = null;
          if (swordEl._swordAnim) syncPosition();
        });
      };
      const cleanup = () => {
        window.removeEventListener("scroll", onMove);
        window.removeEventListener("resize", onMove);
        if (swordEl._trackRaf) {
          cancelAnimationFrame(swordEl._trackRaf);
          swordEl._trackRaf = null;
        }
      };
      swordEl._cleanup = cleanup;
      window.addEventListener("scroll", onMove, { passive: true });
      window.addEventListener("resize", onMove, { passive: true });
      swordEl._swordAnim.onfinish = () => {
        swordEl._swordAnim = null;
        cleanup();
      };
      swordEl._swordAnim.oncancel = cleanup;
    } catch (e) {}

    playSwordFlash(pt0.x, pt0.y, TOTAL_DURATION * 0.10);
  });
}

function playSwordFlash(x, y, delayMs) {
  const flashEl = document.getElementById("p5SwordFlash");
  if (!flashEl) return;
  if (flashEl._flashAnim) {
    try { flashEl._flashAnim.cancel(); } catch (e) {}
    flashEl._flashAnim = null;
  }
  flashEl.style.left = x + "px";
  flashEl.style.top = y + "px";
  const flashKeyframes = [
    { opacity: 0, transform: "scale(0.25)", offset: 0 },
    { opacity: 1, transform: "scale(1.35)", offset: 0.22 },
    { opacity: 0.85, transform: "scale(1.05)", offset: 0.45 },
    { opacity: 0, transform: "scale(1.45)", offset: 1 }
  ];
  try {
    flashEl._flashAnim = flashEl.animate(flashKeyframes, {
      duration: 340,
      delay: Math.max(0, delayMs),
      easing: "ease-out",
      fill: "forwards",
    });
    flashEl._flashAnim.onfinish = () => { flashEl._flashAnim = null; };
  } catch (e) { /* noop */ }
}

function playSound(correct) {
  if (!isMuted) answertonePlay(correct); // pilihan suara ada di js/answertone.js
  // ── SxF Mode: character reaction ──
  if (theme === "sxf") {
    const sxfNotifEl = document.getElementById("sxfNotif");
    if (sxfNotifEl) {
      const SXF_CORRECT_VARIANTS = [
        { img: "./images/theme/sxf/donebanner.png", text: "WAKU WAKU!", icon: "sparkle", cls: "sxfV-anya" },
        { img: "./images/theme/sxf/donebanner.png", text: "Anya senang!", icon: "star", cls: "sxfV-anya" },
        { img: "./images/theme/sxf/option-correct.png", text: "Bond setuju!", icon: "paw", cls: "sxfV-bond" },
        { img: "./images/theme/sxf/donebanner.png", text: "Anya bangga!", icon: "star", cls: "sxfV-anya" },
        { img: "./images/theme/sxf/category-catname.png", text: "Becky terkesan!", icon: "sparkle", cls: "sxfV-becky" },
        { img: "./images/theme/sxf/donebanner.png", text: "Hebat! anya tahu!", icon: "star", cls: "sxfV-anya" },
      ];
      const SXF_WRONG_VARIANTS = [
        { img: "./images/theme/sxf/notif-anya-sad.png", text: "Anya sedih...", icon: "heart", cls: "sxfV-anya" },
        { img: "./images/theme/sxf/sectionlabel.png", text: "Yor kecewa...", icon: "sword", cls: "sxfV-yor" },
        { img: "./images/theme/sxf/notif-anya-sad.png", text: "Heh? salah ya?", icon: "heart", cls: "sxfV-anya" },
        { img: "./images/theme/sxf/sectionlabel.png", text: "Yor tidak setuju!", icon: "sword", cls: "sxfV-yor" },
        { img: "./images/theme/sxf/notif-anya-sad.png", text: "Anya kaget!", icon: "sparkle", cls: "sxfV-anya" },
        { img: "./images/theme/sxf/option-wrong.png", text: "Bond geleng kepala", icon: "paw", cls: "sxfV-bond" },
      ];
      const pool = correct ? SXF_CORRECT_VARIANTS : SXF_WRONG_VARIANTS;
      const lastIdx = sxfNotifEl._lastIdx ?? -1;
      let idx;
      do { idx = Math.floor(Math.random() * pool.length); } while (idx === lastIdx && pool.length > 1);
      sxfNotifEl._lastIdx = idx;
      const v = pool[idx];
      // Update img and text
      const imgEl = sxfNotifEl.querySelector(".sxfNotifAnya");
      const txtEl = sxfNotifEl.querySelector(".sxfNotifText");
      if (imgEl) imgEl.src = v.img;
      if (txtEl) txtEl.innerHTML = (v.icon ? svgIcon(v.icon) + " " : "") + escapeHtml(v.text);
      // Clear old variant classes
      sxfNotifEl.classList.remove("sxfV-anya","sxfV-bond","sxfV-yor","sxfV-becky");
      sxfNotifEl.className = "sxfNotif " + (correct ? "sxfCorrect" : "sxfWrong") + " " + v.cls;
      sxfNotifEl.classList.add("show");
      if (sxfNotifEl._hideTimer) clearTimeout(sxfNotifEl._hideTimer);
      sxfNotifEl._hideTimer = setTimeout(() => sxfNotifEl.classList.remove("show"), 2200);
    }
  }
  // ── P5 Mode: sword slash + notification banner ──
  if (theme === "p5") {
    const swordEl = document.getElementById("p5Sword");
    const notifEl = document.getElementById("p5Notif");
    // Sword — nusuk diagonal tepat ke jawaban yang baru diklik.
    // Prioritaskan referensi elemen asli (window.p5LastOptionEl) — cuma
    // fallback ke query by-letter kalau elemen itu udah gak ada di DOM lagi
    // (misal kena rebuild render() duluan sebelum sempet dipakai).
    if (swordEl) {
      playSwordStab(swordEl, resolveP5TargetBtn());
    }
    // Notification banner — gambar CLEAR/FAILED-nya sendiri udah lengkap
    // (nama & teks baked-in), jadi di sini cuma ganti class buat milih
    // gambar mana yang tampil + munculin, tanpa overlay teks apapun.
    if (notifEl) {
      notifEl.className = "p5Notif" + (correct ? " p5NotifCorrect" : " p5NotifWrong");
      notifEl.classList.add("show");
      if (notifEl._hideTimer) clearTimeout(notifEl._hideTimer);
      notifEl._hideTimer = setTimeout(() => notifEl.classList.remove("show"), 2200);
    }
  }
}
function toggleMute() {
  isMuted = !isMuted;
  localStorage.setItem(MUTE_KEY, String(isMuted));
  if (isMuted) {
    // Berhenti LANGSUNG, bukan nunggu suara yang lagi jalan selesai duluan.
    if (typeof answertoneStop === "function") answertoneStop();
    else {
      try { currentAudio?.pause(); if (currentAudio && currentAudio.readyState > 0) currentAudio.currentTime = 0; } catch { /* noop */ }
      currentAudio = null;
    }
  }
  render();
}
function setVolume(v) {
  volume = Math.min(1, Math.max(0, v));
  soundCatalog.forEach((s) => { s.audio.volume = volume; });
  try { localStorage.setItem(VOLUME_KEY, String(volume)); } catch { /* noop */ }
}

// ── Tema (dark/light/p5) ──────────────────────────────────────────────────
const THEME_VALUES = ["dark", "light", "p5", "sxf", "doksli", "koceng", "capy", "darkv2", "lightv2"];
let theme = THEME_VALUES.includes(localStorage.getItem(THEME_KEY)) ? localStorage.getItem(THEME_KEY) : "dark";
function setTheme(t) {
  theme = THEME_VALUES.includes(t) ? t : "dark";
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* noop */ }
}
const TEXT_SIZE_KEY = "soalin_text_size";
const TEXT_SIZES = ["sm", "md", "lg"];
let textSize = (() => {
  try { const v = localStorage.getItem(TEXT_SIZE_KEY); return TEXT_SIZES.includes(v) ? v : "md"; }
  catch { return "md"; }
})();
function setTextSize(s) {
  textSize = TEXT_SIZES.includes(s) ? s : "md";
  try { localStorage.setItem(TEXT_SIZE_KEY, textSize); } catch {}
}
function syncThemeClass() {
  document.body.classList.toggle("light", theme === "light");
  document.body.classList.toggle("p5", theme === "p5");
  document.body.classList.toggle("sxf", theme === "sxf");
  document.body.classList.toggle("doksli", theme === "doksli");
  document.body.classList.toggle("koceng", theme === "koceng");
  document.body.classList.toggle("capy", theme === "capy");
  document.body.classList.toggle("darkv2", theme === "darkv2");
  document.body.classList.toggle("lightv2", theme === "lightv2");
  document.body.dataset.textSize = textSize;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    const map = {
      light: "#fbf7ff", lightv2: "#fbf7ef", darkv2: "#161b24",
      p5: "#0a0a0a", sxf: "#fff5f8", doksli: "#f7f3eb",
      koceng: "#fff4e0", capy: "#eef2e3"
    };
    metaTheme.setAttribute("content", map[theme] || "#150f2b");
  }
}

// ── P5 Mode: Ransom/cutout letter effect ──────────────────────────────────
// Called after render() in P5 mode. Wraps heading/label text in per-char
// spans. Chars at positions determined by a lightweight hash get the
// red-box invert treatment — looks like cut-out ransom note letters.
// NEVER applied to question text, option text, or image containers.
function p5RansomifyEl(el) {
  if (!el || el.dataset.p5r === "1") return; // already done
  const text = el.textContent;
  if (!text.trim()) return;
  // Deterministic "random" selection: pick ~1 in 3 chars using char code sum
  let out = "";
  let charIdx = 0;
  for (const ch of text) {
    if (ch === " " || ch === "\n") {
      out += '<span class="p5rc p5rc-space"> </span>';
    } else {
      // Use char code + position hash to decide invert — not every Nth, more organic
      const hash = (ch.charCodeAt(0) * 13 + charIdx * 7) % 11;
      const isInv = hash < 3; // ~27% of chars get inverted
      out += isInv
        ? `<span class="p5rc p5rc-inv" aria-hidden="true">${ch}</span>`
        : `<span class="p5rc">${ch}</span>`;
      charIdx++;
    }
  }
  el.innerHTML = out;
  el.dataset.p5r = "1";
}

function p5ApplyRansom() {
  if (theme !== "p5") return;
  // Only target decorative headings — NOT question text or answer options
  const selectors = [
    ".sectionLabel",
    ".catName",
    ".pickerHeader h1",
    ".doneBanner .title",
    ".scoreHero .gradeLabel",
    ".reviewLabel",
    ".pkgSubtitle",
  ];
  selectors.forEach(sel => {
    document.querySelectorAll(sel).forEach(el => {
      el.classList.add("p5-ransom");
      p5RansomifyEl(el);
    });
  });
}
