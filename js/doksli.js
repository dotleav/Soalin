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
      resSticker.src = window._dkImg();
      resSticker.dataset.dkStickerTheme = activeTheme;
      resSticker.setAttribute("aria-hidden", "true");
      hero.prepend(resSticker);
    });
    const _dkApp = document.getElementById("app");
    if (typeof _doksliMutObs !== "undefined" && _dkApp) {
      _doksliMutObs.observe(_dkApp, { childList: true, subtree: true });
    }

    // Scroll fade: when sticker scrolls to within 56px of top of viewport, fade it
    doksliUpdateStickerOpacity();
  }

  function doksliUpdateStickerOpacity() {
    document.querySelectorAll(".doksli-sticker").forEach(sticker => {
      const rect = sticker.closest(".option")?.getBoundingClientRect();
      if (!rect) return;
      const headerH = document.querySelector(".headerZone")?.offsetHeight || 56;
      const clearance = rect.top - headerH;
      const opacity = clearance < 80
        ? Math.max(0.08, clearance / 80)
        : 1;
      sticker.style.opacity = String(opacity);
    });
  }

  // Scroll listener for fade
  document.addEventListener("scroll", doksliUpdateStickerOpacity, { passive: true, capture: true });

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
