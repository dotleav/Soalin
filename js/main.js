function attachBiasaFilterHandlers(root = app) {
  if (!root) return;
  root.querySelectorAll(".typeFilterChip[data-type-filter]").forEach(btn => {
    btn.addEventListener("click", () => {
      biasaTypeFilter = btn.dataset.typeFilter || "all";
      biasaVisibleCount = LOAD_BATCH;
      render();
    });
  });
  root.querySelectorAll(".statusFilterChip[data-status-filter]").forEach(btn => {
    btn.addEventListener("click", () => {
      biasaStatusFilter = btn.dataset.statusFilter || "all";
      biasaVisibleCount = LOAD_BATCH;
      render();
    });
  });
}

// ── Render utama ───────────────────────────────────────────────────────────
function render() {
  syncThemeClass();

  if (mpScreen) {
    app.innerHTML = renderMultiplayerScreen();
    attachMultiplayerHandlers();
    return;
  }

  if (pickerOpen || !allQuestions || allQuestions.length === 0) {
    app.innerHTML = renderPickerScreen();
    attachPickerHandlers();
    if (theme === "p5") requestAnimationFrame(p5ApplyRansom);
    return;
  }

  let html = renderHeaderZone();
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    html += `<div class="offlineBar">Offline — kuis tersimpan tetap bisa dipakai</div>`;
  }
  html += `<main class="wrap">`;

  if (quizMode === "biasa") {
    html += biasaLoaded ? renderBiasaMode() : `<div class="empty">Memuat soal\u2026</div>`;
  } else {
    if (tentamenState === "setup") html += renderTentamenSetup();
    else if (tentamenState === "running") html += (cbtActive() ? renderCbtRunning() : renderTentamenRunning());
    else html += renderTentamenResults();
  }

  html += `</main>`;
  if (quizMode === "biasa") {
    html += `<button class="scrollTopBtn" id="scrollTopBtn" aria-label="Kembali ke atas" title="Kembali ke atas">${svgIcon("chevron-up")}</button>`;
  }
  // Simpen posisi scroll sebelum innerHTML diganti — app.innerHTML = html
  // ngganti seluruh subtree, dan browser bisa "lompat" balik ke atas
  // sesaat. Ini salah satu sumber "blink" paling kerasa di Mode Latihan
  // (daftar soal panjang, tiba-tiba serasa nge-jump tiap jawab).
  const prevScrollY = window.scrollY;
  app.innerHTML = html;
  window.scrollTo(0, prevScrollY);
  attachHandlers();
  fitPkgTitle();
  if (theme === "p5") requestAnimationFrame(p5ApplyRansom);
}

// ── Pasang semua event listener setelah tiap render ───────────────────────
function attachHandlers() {
  // Soal rusak — tap untuk toggle reveal
  app.querySelectorAll(".brokenCard[data-broken-id]").forEach(card => {
    const toggleBroken = () => {
      const id = card.dataset.brokenId;
      if (brokenRevealed.has(id)) brokenRevealed.delete(id);
      else brokenRevealed.add(id);
      render();
    };
    card.addEventListener("click", toggleBroken);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggleBroken();
      }
    });
  });

  app.querySelectorAll("[data-broken-nav]").forEach(btn => {
    btn.addEventListener("click", () => {
      brokenIdx += Number(btn.dataset.brokenNav);
      render();
    });
  });

  app.querySelectorAll(".option[data-letter]").forEach(btn => {
    btn.addEventListener("click", () => onOptionClick(btn.dataset.qid, btn.dataset.letter, btn));
  });

  // Soal isian — tombol segitiga atau Enter (tanpa Shift) di textarea buat submit
  app.querySelectorAll(".isianSubmitBtn[data-qid]").forEach(btn => {
    btn.addEventListener("click", () => {
      const wrap = btn.closest(".isianInputRow");
      const ta = wrap ? wrap.querySelector("textarea.isianInput") : null;
      onIsianSubmit(btn.dataset.qid, ta ? ta.value : "");
    });
  });
  app.querySelectorAll("textarea.isianInput[data-qid]").forEach(ta => {
    ta.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.shiftKey) return;
      e.preventDefault();
      onIsianSubmit(ta.dataset.qid, ta.value);
    });
  });

  const hideBtn = document.getElementById("hideHeaderBtn");
  if (hideBtn) hideBtn.addEventListener("click", () => { headerHidden = !headerHidden; render(); });

  const muteBtn = document.getElementById("muteBtn");
  if (muteBtn) muteBtn.addEventListener("click", toggleMute);

  app.querySelectorAll(".pillBtn[data-mode]").forEach(btn => {
    btn.addEventListener("click", () => handleModeChange(btn.dataset.mode));
  });

  const resetBtn = document.getElementById("resetBtn");
  if (resetBtn) resetBtn.addEventListener("click", () => {
    if (quizMode === "biasa") handleResetBiasa();
    else handleResetTentamen();
  });

  const shuffleBtnEl = document.getElementById("shuffleBtn");
  if (shuffleBtnEl) shuffleBtnEl.addEventListener("click", () => {
    if (quizMode === "biasa") handleBiasaShuffleToggle();
    else { tentamenShuffleOn = !tentamenShuffleOn; render(); }
  });

  const loadMoreBtn = document.getElementById("loadMoreBtn");
  if (loadMoreBtn) loadMoreBtn.addEventListener("click", handleBiasaLoadMore);

  app.querySelectorAll(".modeTile[data-diff]").forEach(btn => {
    btn.addEventListener("click", () => { tentamenDifficulty = btn.dataset.diff; render(); });
  });

  const startBtn = document.getElementById("startTentamenBtn");
  if (startBtn) startBtn.addEventListener("click", handleStartTentamen);

  const nextBtn = document.getElementById("nextTentamenBtn");
  if (nextBtn) nextBtn.addEventListener("click", advanceOrFinish);

  const restartTentamenBtn = document.getElementById("restartTentamenBtn");
  if (restartTentamenBtn) restartTentamenBtn.addEventListener("click", handleResetTentamen);

  const retryWrongBtn = document.getElementById("retryWrongTentamenBtn");
  if (retryWrongBtn) retryWrongBtn.addEventListener("click", () => {
    const wrongQs = tentamenQuestions.filter((_, i) => !tentamenIsCorrect(i));
    if (!wrongQs.length) return;
    if (cbtActive()) { cbtStartSession(wrongQs); return; }
    tentamenQuestions = wrongQs;
    tentamenAnswers = new Array(wrongQs.length).fill(null);
    currentIdx = 0;
    timeLeft = DIFFICULTY_CONFIG[tentamenDifficulty].timerSeconds;
    qPhase = "answering";
    tentamenState = "running";
    tentamenFadeKey = null;
    render();
    startTentamenTimerLoop();
    window.scrollTo(0, 0);
  });

  attachBiasaFilterHandlers(app);
  app.querySelectorAll(".qBookmarkBtn[data-bookmark-qid]").forEach(btn => {
    btn.addEventListener("click", () => toggleBiasaBookmark(btn.dataset.bookmarkQid));
  });

  const latihanSearch = document.getElementById("latihanSearchInput");
  if (latihanSearch) {
    latihanSearch.addEventListener("input", () => {
      const pos = latihanSearch.selectionStart;
      biasaSearchQuery = latihanSearch.value;
      biasaVisibleCount = LOAD_BATCH;
      render();
      const next = document.getElementById("latihanSearchInput");
      if (next) {
        next.focus();
        if (pos !== null) {
          try { next.setSelectionRange(pos, pos); } catch {}
        }
      }
    });
  }

  const jumpInput = document.getElementById("latihanJumpInput");
  const jumpBtn = document.getElementById("latihanJumpBtn");
  const doJump = () => {
    if (!jumpInput) return;
    const allQ = computeBiasaAll();
    const n = parseInt(jumpInput.value, 10);
    if (!n || n < 1 || n > allQ.length) return;
    const targetQ = allQ[n - 1];
    if (!targetQ) return;
    biasaTypeFilter = "all";
    biasaStatusFilter = "all";
    biasaSearchQuery = "";
    if (n > biasaVisibleCount) biasaVisibleCount = Math.min(allQ.length, Math.ceil(n / LOAD_BATCH) * LOAD_BATCH);
    render();
    requestAnimationFrame(() => {
      const el = app.querySelector(`.qCard[data-qid="${CSS.escape(targetQ.id)}"]`) || app.querySelectorAll(".qCard")[n - 1];
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        el.classList.add("jumpHighlight");
        setTimeout(() => el.classList.remove("jumpHighlight"), 1400);
      }
    });
  };
  if (jumpBtn) jumpBtn.addEventListener("click", doJump);
  const exportDocxBtn = document.getElementById("exportBiasaDocxBtn");
  if (exportDocxBtn) exportDocxBtn.addEventListener("click", () => exportBiasaDocx(biasaStatusFilter));
  const resetWrongBtn = document.getElementById("resetWrongBiasaBtn");
  if (resetWrongBtn) resetWrongBtn.addEventListener("click", handleResetWrongBiasa);
  app.querySelectorAll("[data-note-qid]").forEach(el => {
    el.addEventListener("click", () => {
      const qId = el.dataset.noteQid;
      openNoteQid = (openNoteQid === qId) ? null : qId;
      render();
      if (openNoteQid) {
        requestAnimationFrame(() => {
          const ta = app.querySelector(`textarea[data-note-input="${CSS.escape(qId)}"]`);
          if (ta) ta.focus();
        });
      }
    });
  });
  app.querySelectorAll("[data-note-save]").forEach(btn => {
    btn.addEventListener("click", () => {
      const qId = btn.dataset.noteSave;
      const ta = app.querySelector(`textarea[data-note-input="${CSS.escape(qId)}"]`);
      saveQuestionNote(qId, ta ? ta.value : "");
    });
  });
  app.querySelectorAll("[data-note-del]").forEach(btn => {
    btn.addEventListener("click", () => saveQuestionNote(btn.dataset.noteDel, ""));
  });
  app.querySelectorAll("[data-note-cancel]").forEach(btn => {
    btn.addEventListener("click", () => { openNoteQid = null; render(); });
  });

  const bmToggle = document.getElementById("tentamenBookmarkToggle");
  if (bmToggle) bmToggle.addEventListener("click", () => { tentamenBookmarkedOnly = !tentamenBookmarkedOnly; render(); });
  app.querySelectorAll(".tentamenResultFilterChip[data-tentamen-result-filter]").forEach(btn => {
    btn.addEventListener("click", () => {
      tentamenResultFilter = btn.dataset.tentamenResultFilter || "all";
      render();
    });
  });
  if (jumpInput) jumpInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doJump(); } });



  const cbtFlagBtn = document.getElementById("cbtFlagBtn");
  if (cbtFlagBtn) cbtFlagBtn.addEventListener("click", () => {
    if (cbtFlagged.has(currentIdx)) cbtFlagged.delete(currentIdx);
    else cbtFlagged.add(currentIdx);
    render();
  });

  const scrollTopBtn = document.getElementById("scrollTopBtn");
  if (scrollTopBtn) {
    scrollTopBtn.classList.toggle("visible", window.scrollY > 420);
    scrollTopBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  }

  const pkgSwitchBtn = document.getElementById("pkgSwitchBtn");
  if (pkgSwitchBtn) pkgSwitchBtn.addEventListener("click", () => { pickerOpen = true; dropMsg = ""; render(); });
}

// ── Keyboard shortcuts untuk belajar di desktop ───────────────────────────
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (e.target && e.target.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (pickerOpen || mpScreen) return;

  if (cbtActive() && tentamenState === "running") {
    if (e.key === "ArrowLeft") { const b = document.getElementById("cbtPrevBtn"); if (b && !b.disabled) b.click(); return; }
    if (e.key === "ArrowRight") { const b = document.getElementById("cbtNextBtn"); if (b && !b.disabled) b.click(); return; }
    if ((e.key || "").toLowerCase() === "f") { const b = document.getElementById("cbtFlagBtn"); if (b) b.click(); return; }
  }
  if (quizMode === "biasa" && !document.body.classList.contains("imgZoomOpen")) {
    if (app.querySelector(".brokenDeck")) {
      if (e.key === "ArrowLeft") { const b = app.querySelector('[data-broken-nav="-1"]'); if (b && !b.disabled) { e.preventDefault(); b.click(); } return; }
      if (e.key === "ArrowRight") { const b = app.querySelector('[data-broken-nav="1"]'); if (b && !b.disabled) { e.preventDefault(); b.click(); } return; }
    }
    const idxMap = { "1": "A", "2": "B", "3": "C", "4": "D", "5": "E", a: "A", b: "B", c: "C", d: "D", e: "E" };
    const letter = idxMap[(e.key || "").toLowerCase()];
    if (letter) {
      const cards = Array.from(app.querySelectorAll(".qCard[data-qid]"));
      const targetCard = cards.find(c => {
        const r = c.getBoundingClientRect();
        return r.bottom > 80 && c.querySelector(`.option[data-letter="${letter}"]:not(.locked)`);
      }) || cards.find(c => c.querySelector(`.option[data-letter="${letter}"]:not(.locked)`));
      const opt = targetCard && targetCard.querySelector(`.option[data-letter="${letter}"]:not(.locked)`);
      if (opt) opt.click();
    }
    return;
  }
  if (quizMode === "tentamen" && tentamenState === "running") {
    if (e.key === "Enter" && qPhase !== "answering" && !cbtActive()) {
      const nextBtn = document.getElementById("nextTentamenBtn");
      if (nextBtn) nextBtn.click();
      return;
    }
    const idxMap = { "1": "A", "2": "B", "3": "C", "4": "D", "5": "E", a: "A", b: "B", c: "C", d: "D", e: "E" };
    const letter = idxMap[(e.key || "").toLowerCase()];
    if (letter) {
      const opt = app.querySelector(`.option[data-letter="${letter}"]`);
      if (opt && !opt.classList.contains("locked")) opt.click();
    }
  }
});

// ── Boot ───────────────────────────────────────────────────────────────────
async function boot() {
  await Promise.all([loadManifest(), loadCustom()]);

  let savedId;
  try { savedId = localStorage.getItem(ACTIVE_PKG_KEY); } catch { savedId = null; }
  const saved = isCustomId(savedId) ? customPkg(customRec(savedId.slice(CUSTOM_PREFIX.length))) : packageManifest.find((p) => p.id === savedId);
  if (saved) {
    await selectPackage(saved);
  } else {
    pickerOpen = true; // belum pilih paket (atau bank belum termuat) — tampilkan pemilih
  }

  render();
}
window.addEventListener("online", render);
window.addEventListener("offline", render);
window.addEventListener("scroll", () => {
  const btn = document.getElementById("scrollTopBtn");
  if (btn) btn.classList.toggle("visible", window.scrollY > 420);
}, { passive: true });
boot();
