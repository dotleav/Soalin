  // ── Doksli / Koceng / Capy images — defined FIRST so render() can use them safely ──
  (function() {
    var _imgs = ["./images/theme/doksli/01.jpg",
    "./images/theme/doksli/02.jpg",
    "./images/theme/doksli/03.jpg",
    "./images/theme/doksli/04.jpg",
    "./images/theme/doksli/05.jpg",
    "./images/theme/doksli/06.jpg",
    "./images/theme/doksli/07.jpg",
    "./images/theme/doksli/08.jpg",
    "./images/theme/doksli/09.jpg",
    "./images/theme/doksli/10.jpg",
    "./images/theme/doksli/11.jpg",
    "./images/theme/doksli/12.jpg",
    "./images/theme/doksli/13.jpg",
    "./images/theme/doksli/14.jpg",
    "./images/theme/doksli/15.jpg",
    "./images/theme/doksli/16.jpg",
    "./images/theme/doksli/17.jpg",
    "./images/theme/doksli/18.jpg",
    "./images/theme/doksli/19.jpg",
    "./images/theme/doksli/20.jpg",
    "./images/theme/doksli/21.jpg",
    "./images/theme/doksli/22.jpg",
    "./images/theme/doksli/23.jpg",
    "./images/theme/doksli/24.jpg",
    "./images/theme/doksli/25.jpg",
    "./images/theme/doksli/26.jpg",
    "./images/theme/doksli/27.jpg",
    "./images/theme/doksli/28.jpg",
    "./images/theme/doksli/29.jpg",
    "./images/theme/doksli/30.jpg",
    "./images/theme/doksli/31.jpg",
    "./images/theme/doksli/32.jpg",
    "./images/theme/doksli/33.jpg",
    "./images/theme/doksli/34.jpg",
    "./images/theme/doksli/35.jpg",
    "./images/theme/doksli/36.jpg",
    "./images/theme/doksli/37.jpg",
    "./images/theme/doksli/38.jpg",
    "./images/theme/doksli/39.jpg",
    "./images/theme/doksli/40.jpg"];
    var _idx = Math.floor(Math.random() * _imgs.length);
    window._dkThemeName = function() {
      if (document.body.classList.contains("koceng")) return "koceng";
      if (document.body.classList.contains("capy")) return "capy";
      if (document.body.classList.contains("doksli")) return "doksli";
      return "";
    };
    window._dkImg = function() {
      const pool = { koceng: ["k", 123], capy: ["c", 90] };
      for (const t in pool) if (document.body.classList.contains(t)) {
        const n = pool[t][1], prev = window._kcLast;
        let i; do { i = 1 + Math.floor(Math.random() * n); } while (i === prev);
        window._kcLast = i;
        return "./images/theme/" + t + "/" + pool[t][0] + String(i).padStart(3, "0") + ".webp";
      }
      _idx = (_idx + 1) % _imgs.length;
      return _imgs[_idx];
    };
    window._dkImgFor = function(seedStr) {
      const s = String(seedStr || "");
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      h = Math.abs(h);
      const t = window._dkThemeName();
      if (t === "koceng") return "./images/theme/koceng/k" + String(1 + (h % 123)).padStart(3, "0") + ".webp";
      if (t === "capy") return "./images/theme/capy/c" + String(1 + (h % 90)).padStart(3, "0") + ".webp";
      return _imgs[h % _imgs.length];
    };
    window._dkOn = function() { return Boolean(window._dkThemeName()); };
  })();

// ── Stiker soal yang sudah dijawab + stiker hasil ──────────────────────────
  function doksliAttachStickers() {
    const activeTheme = window._dkThemeName ? window._dkThemeName() : "";
    if (!activeTheme) return;

    const correctOpts = document.querySelectorAll(".option.correct");
    const wrongOpts   = document.querySelectorAll(".option.wrong");
    const heroes      = document.querySelectorAll(".scoreHero");

    const attach = (opt, corner) => {
      if (opt.dataset.dkStickerTheme !== activeTheme || !opt.dataset.dkStickerSrc) {
        opt.dataset.dkStickerTheme = activeTheme;
        opt.dataset.dkStickerSrc = window._dkImg();
      }
      const existing = opt.querySelector(".doksli-sticker");
      if (existing && existing.getAttribute("src") === opt.dataset.dkStickerSrc && existing.dataset.corner === corner) {
        return;
      }
      if (existing) existing.remove();
      const sticker = document.createElement("img");
      sticker.className = "doksli-sticker";
      sticker.loading = "lazy";
      sticker.decoding = "async";
      sticker.src = opt.dataset.dkStickerSrc;
      sticker.setAttribute("aria-hidden", "true");
      sticker.dataset.corner = corner;
      opt.appendChild(sticker);
    };

    if (typeof _doksliMutObs !== "undefined") _doksliMutObs.disconnect();
    correctOpts.forEach(opt => attach(opt, "tr"));
    wrongOpts.forEach(opt => attach(opt, "br"));
    heroes.forEach(hero => {
      let resSticker = hero.querySelector(".dk-result-sticker");
      if (resSticker && resSticker.dataset.dkStickerTheme === activeTheme) return;
      if (resSticker) resSticker.remove();
      resSticker = document.createElement("img");
      resSticker.className = "dk-result-sticker";
      resSticker.loading = "lazy";
      resSticker.decoding = "async";
      resSticker.src = window._dkImg();
      resSticker.dataset.dkStickerTheme = activeTheme;
      resSticker.setAttribute("aria-hidden", "true");
      hero.prepend(resSticker);
    });
    const _dkApp = document.getElementById("app");
    if (typeof _doksliMutObs !== "undefined" && _dkApp) {
      _doksliMutObs.observe(_dkApp, { childList: true, subtree: true });
    }

  }

  const _doksliMutObs = new MutationObserver(() => {
    if (window._dkOn()) {
      clearTimeout(_doksliMutObs._t);
      _doksliMutObs._t = setTimeout(doksliAttachStickers, 60);
    }
  });
  document.addEventListener("DOMContentLoaded", () => {
    const optionsContainer = document.getElementById("app");
    if (optionsContainer) {
      _doksliMutObs.observe(optionsContainer, { childList: true, subtree: true });
    }
  });
  new MutationObserver(() => {
    if (window._dkOn()) {
      clearTimeout(window._doksliThemeT);
      window._doksliThemeT = setTimeout(doksliAttachStickers, 80);
    } else {
      document.querySelectorAll(".doksli-sticker, .dk-result-sticker").forEach(el => el.remove());
    }
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
