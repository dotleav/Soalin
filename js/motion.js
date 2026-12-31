// ── Soalin Motion System (v1.5.5) ─────────────────────────────────────────
// Zero-dependency controllers for:
//   1. Toggle Squash      (tactile click/tap squash, skipped for keyboard)
//   2. Gliding Tab        (composite-only transform indicator across re-renders)
//   3. Skeleton Handoff   (card skeleton HTML + handoff entrance class)
//   4. Button to Progress (loading -> done/error inline morph helper)
//   5. Search Unroll      (clear button + has-value/focus animated underline)
//   6. Elastic Pull       (rubber-band pull at scroll top, direct transform write)
//   7. Drag Tilt          (swipe drag tilt on options/cards + subtle desktop hover tilt)

(function () {
  const REDUCED_MOTION = () => {
    try { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch { return false; }
  };
  const FINE_POINTER = () => {
    try { return window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches; }
    catch { return false; }
  };

  // ── 1. Toggle Squash ─────────────────────────────────────────────────────
  const SQUASH_SELECTOR = [
    ".hBarBtn",
    ".typeFilterChip",
    ".statusFilterChip",
    ".textSizeBtn",
    ".qBookmarkBtn",
    ".qNoteBtn",
    ".cbtFlagBtn",
    ".themeModeOption",
    ".quizMoreItem[role='menuitemcheckbox']",
  ].join(",");

  document.addEventListener("pointerdown", (e) => {
    if (REDUCED_MOTION() || e.button > 0) return;
    const btn = e.target.closest && e.target.closest(SQUASH_SELECTOR);
    if (!btn || btn.disabled) return;
    btn.classList.remove("is-squashing");
    btn._squashArm = true;
  }, { passive: true });

  document.addEventListener("pointerup", (e) => {
    if (REDUCED_MOTION()) return;
    const btn = e.target.closest && e.target.closest(SQUASH_SELECTOR);
    if (!btn || !btn._squashArm) return;
    btn._squashArm = false;
    btn.classList.add("is-squashing");
    clearTimeout(btn._squashTimer);
    btn._squashTimer = setTimeout(() => btn.classList.remove("is-squashing"), 120);
  }, { passive: true });

  // ── 2. Gliding Tab Indicator ─────────────────────────────────────────────
  const _glidePrev = new Map();
  const GLIDE_CONTAINERS = [
    { key: "pkgTabBar", sel: ".pkgTabBar", item: ".pkgTab.active" },
    { key: "pkgFilterChips", sel: ".pkgFilterChips", item: ".typeFilterChip.active" },
    { key: "textSizeGroup", sel: ".textSizeGroup", item: ".textSizeBtn.active" },
    { key: "customTagBar", sel: ".customTagBar", item: ".typeFilterChip.active" },
    { key: "typeFilterBar", sel: ".typeFilterBar", item: ".typeFilterChip.active:not(.statusFilterChip)" },
  ];

  function captureGlidingTabs() {
    for (const cfg of GLIDE_CONTAINERS) {
      const wrap = document.querySelector(cfg.sel);
      if (!wrap) continue;
      const active = wrap.querySelector(cfg.item);
      if (!active) continue;
      const wr = wrap.getBoundingClientRect();
      const ar = active.getBoundingClientRect();
      if (!ar.width) continue;
      _glidePrev.set(cfg.key, {
        x: ar.left - wr.left + wrap.scrollLeft,
        y: ar.top - wr.top,
        w: ar.width,
        h: ar.height,
      });
    }
  }

  function applyGlidingTabs() {
    const reduce = REDUCED_MOTION();
    for (const cfg of GLIDE_CONTAINERS) {
      const wrap = document.querySelector(cfg.sel);
      if (!wrap) continue;
      const active = wrap.querySelector(cfg.item);
      wrap.classList.add("glideTrack");
      let ind = wrap.querySelector(":scope > .glideIndicator");
      if (!ind) {
        ind = document.createElement("span");
        ind.className = "glideIndicator";
        ind.setAttribute("aria-hidden", "true");
        wrap.insertBefore(ind, wrap.firstChild);
      }
      if (!active) {
        ind.style.opacity = "0";
        continue;
      }
      const wr = wrap.getBoundingClientRect();
      const ar = active.getBoundingClientRect();
      if (!ar.width) continue;
      const isUnderline = cfg.key === "pkgTabBar";
      const target = {
        x: ar.left - wr.left + wrap.scrollLeft,
        y: ar.top - wr.top,
        w: ar.width,
        h: isUnderline ? 2 : ar.height,
      };
      // Set base size once; animate position + horizontal scale only (composite-only).
      ind.style.width = `${target.w}px`;
      ind.style.height = `${target.h}px`;
      const prev = _glidePrev.get(cfg.key);
      const yPos = isUnderline ? 0 : target.y;
      if (prev && !reduce && (Math.abs(prev.x - target.x) > 1 || Math.abs(prev.w - target.w) > 1)) {
        const scaleX = Math.max(0.2, prev.w / target.w);
        ind.style.transition = "none";
        ind.style.opacity = "1";
        ind.style.transform = `translate3d(${prev.x}px, ${isUnderline ? 0 : prev.y}px, 0) scaleX(${scaleX})`;
        void ind.offsetWidth;
        ind.style.transition = "";
      }
      ind.style.opacity = "1";
      ind.style.transform = `translate3d(${target.x}px, ${yPos}px, 0) scaleX(1)`;
      wrap.classList.add("glide-ready");
      _glidePrev.set(cfg.key, target);
    }
  }

  // ── 3. Skeleton Handoff ──────────────────────────────────────────────────
  window.renderQuestionSkeletonHtml = function (count = 3) {
    let items = "";
    for (let i = 0; i < count; i++) {
      items += `
        <div class="soalinSkelCard" aria-hidden="true">
          <div class="soalinSkelBar short"></div>
          <div class="soalinSkelBar wide"></div>
          <div class="soalinSkelBar mid"></div>
          <div class="soalinSkelOpt"></div>
          <div class="soalinSkelOpt"></div>
          <div class="soalinSkelOpt"></div>
          <div class="soalinSkelOpt"></div>
        </div>`;
    }
    return `<div class="soalinSkeletonList" role="status" aria-label="Memuat soal…">${items}</div>`;
  };

  let _lastWasSkeleton = false;
  function markSkeletonHandoff() {
    const hasSkel = !!document.querySelector(".soalinSkeletonList");
    if (_lastWasSkeleton && !hasSkel && !REDUCED_MOTION()) {
      const target = document.querySelector(".qList, .pickerQuickRow, .studioList");
      if (target) target.classList.add("handoffIn");
    }
    _lastWasSkeleton = hasSkel;
  }

  // ── 4. Button to Progress ────────────────────────────────────────────────
  window.setButtonProgress = function (btn, state, label) {
    if (!btn) return;
    if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
    clearTimeout(btn._progTimer);
    btn.classList.remove("btnProgress", "is-loading", "is-done", "is-error");
    if (state === "idle") {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
      return;
    }
    const fill = `<span class="btnProgressFill" aria-hidden="true"></span>`;
    const icon = state === "loading"
      ? `<span class="btnProgressIcon" aria-hidden="true"></span>`
      : state === "done"
        ? `<span class="btnProgressIcon" aria-hidden="true">✓</span>`
        : `<span class="btnProgressIcon" aria-hidden="true">!</span>`;
    const text = label ? `<span>${label}</span>` : btn.textContent.trim();
    btn.classList.add("btnProgress", `is-${state}`);
    btn.innerHTML = `${fill}${icon}${text}`;
    if (state === "done" || state === "error") {
      btn._progTimer = setTimeout(() => window.setButtonProgress(btn, "idle"), 1100);
    }
  };

  // Auto-enhance key async/export buttons with a brief Button-to-Progress pulse on click.
  document.addEventListener("click", (e) => {
    const btn = e.target.closest && e.target.closest("#exportBiasaDocxBtn, #exportBackupBtn, #studioSaveBtn");
    if (!btn || btn.disabled) return;
    if (btn.id === "exportBiasaDocxBtn") {
      window.setButtonProgress(btn, "done", "Terekspor");
    } else if (btn.id === "exportBackupBtn") {
      window.setButtonProgress(btn, "done", "Diunduh");
    } else if (btn.id === "studioSaveBtn") {
      window.setButtonProgress(btn, "loading", "Menyimpan…");
    }
  });

  // ── 5. Search Unroll ─────────────────────────────────────────────────────
  function enhanceSearchInputs() {
    const inputs = document.querySelectorAll("#pkgSearchInput, #latihanSearchInput, .studioSearch");
    inputs.forEach((input) => {
      if (input.dataset.unrollReady) {
        const wrap = input.closest(".searchUnroll");
        if (wrap) wrap.classList.toggle("has-value", !!input.value.trim());
        return;
      }
      input.dataset.unrollReady = "1";
      let wrap = input.parentElement;
      if (!wrap.classList.contains("pkgSearchWrap") && !wrap.classList.contains("searchUnroll")) {
        wrap = document.createElement("div");
        wrap.className = "searchUnroll";
        input.parentNode.insertBefore(wrap, input);
        wrap.appendChild(input);
      } else {
        wrap.classList.add("searchUnroll");
      }
      wrap.classList.toggle("has-value", !!input.value.trim());
      if (!wrap.querySelector(".searchUnrollClear")) {
        const clr = document.createElement("button");
        clr.type = "button";
        clr.className = "searchUnrollClear";
        clr.setAttribute("aria-label", "Bersihkan pencarian");
        clr.textContent = "×";
        clr.addEventListener("click", () => {
          input.value = "";
          wrap.classList.remove("has-value");
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.focus();
        });
        wrap.appendChild(clr);
      }
      input.addEventListener("input", () => {
        wrap.classList.toggle("has-value", !!input.value.trim());
      });
    });
  }

  // ── 6. Elastic Pull (rubber-band overscroll at top) ──────────────────────
  let _pullStartY = 0;
  let _pulling = false;
  let _pullDy = 0;
  let _pullEl = null;
  let _pullInd = null;

  function ensurePullIndicator() {
    if (_pullInd && document.body.contains(_pullInd)) return _pullInd;
    _pullInd = document.createElement("div");
    _pullInd.className = "elasticPullIndicator";
    _pullInd.setAttribute("aria-hidden", "true");
    document.body.appendChild(_pullInd);
    return _pullInd;
  }

  function dampPull(dy) {
    return Math.min(86, Math.sqrt(Math.max(0, dy)) * 6.2);
  }

  document.addEventListener("touchstart", (e) => {
    if (REDUCED_MOTION() || e.touches.length !== 1) return;
    if (window.scrollY > 2) return;
    if (e.target.closest && e.target.closest("input, textarea, select, .modalCard, .drawerPanel, .imgZoomOverlay")) return;
    const target = document.querySelector("main.wrap");
    if (!target) return;
    _pullStartY = e.touches[0].clientY;
    _pullDy = 0;
    _pulling = true;
    _pullEl = target;
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (!_pulling || !_pullEl || e.touches.length !== 1) return;
    const rawDy = e.touches[0].clientY - _pullStartY;
    if (rawDy <= 4 || window.scrollY > 2) {
      if (_pullDy > 0) {
        _pullDy = 0;
        _pullEl.style.transform = "";
        if (_pullInd) { _pullInd.style.opacity = "0"; _pullInd.style.transform = "translate(-50%, -44px) scale(0.92)"; }
      }
      return;
    }
    _pullDy = dampPull(rawDy);
    _pullEl.style.transition = "none";
    _pullEl.style.transform = `translate3d(0, ${_pullDy}px, 0)`;
    if (typeof pickerOpen !== "undefined" && pickerOpen) {
      const ind = ensurePullIndicator();
      const ready = _pullDy >= 58;
      ind.textContent = ready ? "Lepas untuk segarkan" : "Tarik untuk segarkan";
      ind.classList.toggle("is-ready", ready);
      ind.style.opacity = String(Math.min(1, _pullDy / 42));
      ind.style.transform = `translate(-50%, ${Math.min(14, _pullDy - 42)}px) scale(${ready ? 1 : 0.96})`;
    }
  }, { passive: true });

  function finishElasticPull() {
    if (!_pulling || !_pullEl) return;
    const shouldRefresh = _pullDy >= 58 && typeof pickerOpen !== "undefined" && pickerOpen && typeof loadBankIndex === "function";
    const el = _pullEl;
    _pulling = false;
    _pullEl = null;
    if (_pullDy > 0) {
      el.style.transition = "transform 320ms cubic-bezier(0.23, 1, 0.32, 1)";
      el.style.transform = "";
      setTimeout(() => { el.style.transition = ""; }, 340);
    }
    if (_pullInd) {
      _pullInd.style.opacity = "0";
      _pullInd.style.transform = "translate(-50%, -44px) scale(0.92)";
      _pullInd.classList.remove("is-ready");
    }
    _pullDy = 0;
    if (shouldRefresh) {
      try { loadBankIndex({ force: true }); } catch { /* noop */ }
    }
  }
  document.addEventListener("touchend", finishElasticPull, { passive: true });
  document.addEventListener("touchcancel", finishElasticPull, { passive: true });

  // ── 7. Drag Tilt (swipe tilt + subtle desktop pointer tilt) ──────────────
  let _dragTarget = null;
  let _dragStartX = 0;
  let _dragStartY = 0;
  let _dragActive = false;

  document.addEventListener("pointerdown", (e) => {
    if (REDUCED_MOTION() || e.pointerType === "mouse") return;
    const el = e.target.closest && e.target.closest(".option[data-letter], .brokenCard");
    if (!el || el.disabled) return;
    _dragTarget = el;
    _dragStartX = e.clientX;
    _dragStartY = e.clientY;
    _dragActive = false;
  }, { passive: true });

  document.addEventListener("pointermove", (e) => {
    if (!_dragTarget || REDUCED_MOTION()) return;
    const dx = e.clientX - _dragStartX;
    const dy = e.clientY - _dragStartY;
    if (!_dragActive) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
        _dragTarget = null;
        return;
      }
      if (Math.abs(dx) < 10) return;
      _dragActive = true;
      _dragTarget.classList.add("is-dragging-tilt");
    }
    const clampedX = Math.max(-72, Math.min(72, dx));
    const tilt = Math.max(-5, Math.min(5, clampedX * 0.055));
    _dragTarget.style.transform = `translate3d(${clampedX}px, 0, 0) rotate(${tilt}deg)`;
  }, { passive: true });

  function finishDragTilt() {
    if (!_dragTarget) return;
    const el = _dragTarget;
    _dragTarget = null;
    if (_dragActive) {
      _dragActive = false;
      el.classList.remove("is-dragging-tilt");
      el.style.transition = "transform 220ms cubic-bezier(0.23, 1, 0.32, 1)";
      el.style.transform = "";
      setTimeout(() => { el.style.transition = ""; }, 240);
    }
  }
  document.addEventListener("pointerup", finishDragTilt, { passive: true });
  document.addEventListener("pointercancel", finishDragTilt, { passive: true });

  // Subtle 3D tilt on desktop hover for hero quick cards & mode tiles
  document.addEventListener("pointermove", (e) => {
    if (REDUCED_MOTION() || !FINE_POINTER()) return;
    const card = e.target.closest && e.target.closest(".quickActionCard, .modeTile");
    if (!card) return;
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
    const py = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
    card.style.transform = `perspective(700px) rotateX(${(-py * 4.5).toFixed(2)}deg) rotateY(${(px * 5.5).toFixed(2)}deg) translateY(-1px)`;
  }, { passive: true });

  document.addEventListener("pointerout", (e) => {
    const card = e.target.closest && e.target.closest(".quickActionCard, .modeTile");
    if (!card) return;
    if (e.relatedTarget && card.contains(e.relatedTarget)) return;
    card.style.transform = "";
  }, { passive: true });

  // ── Hook into render lifecycle ───────────────────────────────────────────
  window.soalinMotionBeforeRender = captureGlidingTabs;
  window.soalinMotionAfterRender = function () {
    applyGlidingTabs();
    enhanceSearchInputs();
    markSkeletonHandoff();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => window.soalinMotionAfterRender());
  } else {
    requestAnimationFrame(() => window.soalinMotionAfterRender());
  }
  window.addEventListener("resize", () => requestAnimationFrame(applyGlidingTabs), { passive: true });
})();
