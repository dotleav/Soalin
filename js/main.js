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
    const autoResize = () => {
      ta.style.height = "auto";
      ta.style.height = Math.min(220, Math.max(64, ta.scrollHeight)) + "px";
    };
    ta.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      if (!e.shiftKey) {
        e.preventDefault();
        onIsianSubmit(ta.dataset.qid, ta.value);
        return;
      }
      if (typeof applyEssayAutoList === "function") {
        const res = applyEssayAutoList(ta.value, ta.selectionStart, ta.selectionEnd, { onNewline: true });
        if (res && res.handled) {
          e.preventDefault();
          ta.value = res.value;
          ta.selectionStart = ta.selectionEnd = res.cursor;
          autoResize();
        }
      }
    });
    ta.addEventListener("input", (e) => {
      if (typeof applyEssayAutoList === "function") {
        const res = applyEssayAutoList(ta.value, ta.selectionStart, ta.selectionEnd, { inputType: e.inputType });
        if (res) {
          ta.value = res.value;
          ta.selectionStart = ta.selectionEnd = res.cursor;
        }
      }
      autoResize();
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

  const pomoBtn = document.getElementById("pomoBtn");
  if (pomoBtn && typeof pomoToggle === "function") {
    pomoBtn.addEventListener("click", () => pomoToggle());
    pomoBtn.addEventListener("contextmenu", (e) => { e.preventDefault(); pomoReset(); });
  }
  const optShuffleBtn = document.getElementById("optShuffleBtn");
  if (optShuffleBtn && typeof setOptShuffle === "function") optShuffleBtn.addEventListener("click", () => {
    setOptShuffle(!optShuffleOn);
    render();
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
    tentamenStartedAt = Date.now();
    lastExamElapsedSec = 0;
    if (typeof eliminatedOpts !== "undefined") eliminatedOpts.clear();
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
  const nextUnansBtn = document.getElementById("latihanNextUnansweredBtn");
  if (nextUnansBtn) nextUnansBtn.addEventListener("click", () => {
    const allQ = computeBiasaAll();
    const idx = allQ.findIndex(q => !q.isBroken && (biasaAnswersMap[q.id] === undefined || biasaAnswersMap[q.id] === null));
    if (idx < 0) return;
    const targetQ = allQ[idx];
    biasaTypeFilter = "all";
    biasaStatusFilter = "all";
    biasaSearchQuery = "";
    if (idx + 1 > biasaVisibleCount) biasaVisibleCount = Math.min(allQ.length, Math.ceil((idx + 1) / LOAD_BATCH) * LOAD_BATCH);
    render();
    requestAnimationFrame(() => {
      const el = app.querySelector(`.qCard[data-qid="${CSS.escape(targetQ.id)}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        el.classList.add("jumpHighlight");
        setTimeout(() => el.classList.remove("jumpHighlight"), 1400);
      }
    });
  });
  const clearHistBtn = document.getElementById("clearExamHistoryBtn");
  if (clearHistBtn) clearHistBtn.addEventListener("click", () => { if (typeof clearTentamenHistory === "function") clearTentamenHistory(); render(); });
  const kbdHelpBtn = document.getElementById("kbdHelpBtn");
  if (kbdHelpBtn) kbdHelpBtn.addEventListener("click", toggleKbdHelpModal);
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

// ── Overlay Pintasan Keyboard (?) & Eliminasi Opsi (Strike-out) ──────────
function toggleKbdHelpModal(forceClose) {
  const existing = document.getElementById("kbdHelpModal");
  if (existing) { existing.remove(); return; }
  if (forceClose === true) return;
  const bd = document.createElement("div");
  bd.id = "kbdHelpModal";
  bd.className = "kbdModalBackdrop";
  bd.innerHTML = `
    <div class="kbdModal" role="dialog" aria-modal="true" aria-label="Pintasan keyboard">
      <div class="kbdModalHead">
        <span>Pintasan Keyboard</span>
        <button type="button" class="kbdModalClose" aria-label="Tutup">×</button>
      </div>
      <div class="kbdModalList">
        <div class="kbdModalRow"><span><kbd>1</kbd>–<kbd>5</kbd> / <kbd>A</kbd>–<kbd>E</kbd></span><span>Pilih jawaban</span></div>
        <div class="kbdModalRow"><span><kbd>Klik kanan</kbd> / <kbd>×</kbd></span><span>Coret opsi (eliminasi)</span></div>
        <div class="kbdModalRow"><span><kbd>←</kbd> <kbd>→</kbd></span><span>Navigasi CBT &amp; Soal Rusak</span></div>
        <div class="kbdModalRow"><span><kbd>F</kbd></span><span>Tandai ragu-ragu (CBT)</span></div>
        <div class="kbdModalRow"><span><kbd>Enter</kbd></span><span>Lanjut soal (Tentamen)</span></div>
        <div class="kbdModalRow"><span><kbd>?</kbd></span><span>Buka / tutup bantuan ini</span></div>
        <div class="kbdModalRow"><span><kbd>Esc</kbd></span><span>Tutup overlay / zoom gambar</span></div>
      </div>
    </div>`;
  bd.addEventListener("click", (ev) => {
    if (ev.target === bd || ev.target.closest(".kbdModalClose")) bd.remove();
  });
  document.body.appendChild(bd);
}

app.addEventListener("click", (e) => {
  const sb = e.target && e.target.closest ? e.target.closest(".optStrikeBtn") : null;
  if (!sb) return;
  e.preventDefault();
  e.stopPropagation();
  const qId = sb.dataset.strikeQid;
  const letter = sb.dataset.strikeLetter;
  const struck = toggleOptEliminated(qId, letter);
  const opt = sb.closest(".option");
  if (opt) opt.classList.toggle("eliminated", struck);
  sb.title = struck ? "Batal coret opsi" : "Coret opsi (eliminasi)";
}, true);

app.addEventListener("contextmenu", (e) => {
  const opt = e.target && e.target.closest ? e.target.closest(".option[data-qid][data-letter]") : null;
  if (!opt || opt.classList.contains("locked")) return;
  const strikeBtn = opt.querySelector(".optStrikeBtn");
  if (!strikeBtn) return;
  e.preventDefault();
  const struck = toggleOptEliminated(opt.dataset.qid, opt.dataset.letter);
  opt.classList.toggle("eliminated", struck);
  strikeBtn.title = struck ? "Batal coret opsi" : "Coret opsi (eliminasi)";
});

app.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const sb = e.target && e.target.closest ? e.target.closest(".optStrikeBtn") : null;
  if (!sb) return;
  e.preventDefault();
  e.stopPropagation();
  sb.click();
});

app.addEventListener("submit", (e) => {
  const form = e.target && e.target.closest ? e.target.closest(".aiChatForm") : null;
  if (!form) return;
  e.preventDefault();
  const qid = form.dataset.aiChatQid;
  const input = form.querySelector(".aiChatInput");
  const text = input ? input.value.trim() : "";
  if (!qid || !text || typeof sendAiChat !== "function") return;
  input.value = "";
  sendAiChat(qid, text);
});

// ── Keyboard shortcuts untuk belajar di desktop ───────────────────────────
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.getElementById("kbdHelpModal")) { toggleKbdHelpModal(true); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (e.target && e.target.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (e.key === "?" || (e.shiftKey && e.key === "/")) { e.preventDefault(); toggleKbdHelpModal(); return; }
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
  try {
    await Promise.all([loadManifest(), loadCustom()]);

    let savedId;
    try { savedId = localStorage.getItem(ACTIVE_PKG_KEY); } catch { savedId = null; }
    const saved = isCustomId(savedId) ? customPkg(customRec(savedId.slice(CUSTOM_PREFIX.length))) : packageManifest.find((p) => p.id === savedId);
    if (saved) {
      await selectPackage(saved);
    } else {
      pickerOpen = true; // belum pilih paket (atau bank belum termuat) — tampilkan pemilih
    }
  } catch (err) {
    console.error("[boot]", err);
    pickerOpen = true;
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

document.addEventListener("click", (e) => {
  const aiBtn = e.target.closest?.("[data-ai-explain]");
  if (aiBtn && typeof askAiExplain === "function") {
    askAiExplain(aiBtn.dataset.aiExplain);
    return;
  }
  const confBtn = e.target.closest?.("[data-conf-idx]");
  if (confBtn && typeof setTentamenConfidence === "function") {
    setTentamenConfidence(Number(confBtn.dataset.confIdx), confBtn.dataset.confVal);
    render();
    return;
  }
  const srsBtn = e.target.closest?.("[data-srs-qid]");
  if (srsBtn && typeof srsRate === "function") {
    srsRate(srsBtn.dataset.srsQid, Number(srsBtn.dataset.srsQ));
    render();
  }
});
