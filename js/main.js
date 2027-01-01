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
  if (typeof soalinMotionBeforeRender === "function") soalinMotionBeforeRender();
  syncThemeClass();

  const tabBarHtml = typeof renderPkgTabBar === "function" ? renderPkgTabBar() : "";
  const drawerHtml = typeof renderDrawerHtml === "function" ? renderDrawerHtml() : "";
  const busyHtml = typeof renderBusyToast === "function" ? renderBusyToast() : "";

  if (mpScreen) {
    app.innerHTML = renderMultiplayerScreen() + drawerHtml + busyHtml;
    attachMultiplayerHandlers();
    if (typeof attachDrawerHandlers === "function") attachDrawerHandlers();
    if (typeof soalinMotionAfterRender === "function") soalinMotionAfterRender();
    return;
  }

  if (typeof studioOpen !== "undefined" && studioOpen && typeof renderStudioScreen === "function") {
    app.innerHTML = tabBarHtml + renderStudioScreen() + drawerHtml + busyHtml;
    attachStudioHandlers();
    if (typeof attachPkgTabHandlers === "function") attachPkgTabHandlers();
    if (typeof attachDrawerHandlers === "function") attachDrawerHandlers();
    if (typeof soalinMotionAfterRender === "function") soalinMotionAfterRender();
    return;
  }

  if (typeof settingsOpen !== "undefined" && settingsOpen && typeof renderSettingsScreen === "function") {
    app.innerHTML = tabBarHtml + renderSettingsScreen() + drawerHtml + busyHtml;
    attachSettingsScreenHandlers();
    if (typeof attachPkgTabHandlers === "function") attachPkgTabHandlers();
    if (typeof attachDrawerHandlers === "function") attachDrawerHandlers();
    if (typeof soalinMotionAfterRender === "function") soalinMotionAfterRender();
    return;
  }

  if (pickerOpen || !allQuestions || allQuestions.length === 0) {
    app.innerHTML = tabBarHtml + renderPickerScreen() + drawerHtml + busyHtml;
    attachPickerHandlers();
    if (typeof attachPkgTabHandlers === "function") attachPkgTabHandlers();
    if (typeof attachDrawerHandlers === "function") attachDrawerHandlers();
    if (theme === "p5") requestAnimationFrame(p5ApplyRansom);
    if (typeof soalinMotionAfterRender === "function") soalinMotionAfterRender();
    return;
  }

  let html = renderHeaderZone(tabBarHtml);
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    html += `<div class="offlineBar">Offline — kuis tersimpan tetap bisa dipakai</div>`;
  }
  html += `<main class="wrap" id="mainContent" tabindex="-1">`;

  if (quizMode === "biasa") {
    html += biasaLoaded ? renderBiasaMode() : (typeof renderQuestionSkeletonHtml === "function" ? renderQuestionSkeletonHtml(3) : `<div class="empty"><span class="soalinSpinner lg"></span><br>Memuat soal\u2026</div>`);
  } else {
    if (tentamenState === "setup") html += renderTentamenSetup();
    else if (tentamenState === "running") html += (cbtActive() ? renderCbtRunning() : renderTentamenRunning());
    else html += renderTentamenResults();
  }

  html += `</main>`;
  if (quizMode === "biasa") {
    html += `<button class="scrollTopBtn" id="scrollTopBtn" data-tip="Kembali ke atas" aria-label="Kembali ke atas" title="Kembali ke atas">${svgIcon("chevron-up")}</button>`;
  }
  html += drawerHtml + busyHtml;
  // Simpen posisi scroll sebelum innerHTML diganti — app.innerHTML = html
  // ngganti seluruh subtree, dan browser bisa "lompat" balik ke atas
  // sesaat. Ini salah satu sumber "blink" paling kerasa di Mode Latihan
  // (daftar soal panjang, tiba-tiba serasa nge-jump tiap jawab).
  const prevScrollY = window.scrollY;
  app.innerHTML = html;
  if (window.scrollY !== prevScrollY) window.scrollTo(0, prevScrollY);
  attachHandlers();
  if (typeof attachPkgTabHandlers === "function") attachPkgTabHandlers();
  if (typeof attachDrawerHandlers === "function") attachDrawerHandlers();
  fitPkgTitle();
  if (theme === "p5") requestAnimationFrame(p5ApplyRansom);
  if (typeof soalinMotionAfterRender === "function") soalinMotionAfterRender();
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

  const drawerOpenBtn = document.getElementById("drawerOpenBtn");
  if (drawerOpenBtn) drawerOpenBtn.addEventListener("click", () => { drawerOpen = true; render(); });
  const hideBtn = document.getElementById("hideHeaderBtn");
  if (hideBtn) {
    let hideHoldTimer = null;
    let hideWasHeld = false;
    const clearHideHold = () => {
      clearTimeout(hideHoldTimer);
      hideHoldTimer = null;
      hideBtn.classList.remove("isHolding");
    };
    hideBtn.addEventListener("pointerdown", () => {
      hideWasHeld = false;
      if (headerCollapseState !== 0) return;
      hideBtn.classList.add("isHolding");
      hideHoldTimer = setTimeout(() => {
        hideWasHeld = true;
        clearHideHold();
        quizMoreOpen = false;
        setHeaderCollapse(2);
        render();
      }, 450);
    });
    hideBtn.addEventListener("pointerup", clearHideHold);
    hideBtn.addEventListener("pointerleave", clearHideHold);
    hideBtn.addEventListener("pointercancel", clearHideHold);
    hideBtn.addEventListener("contextmenu", (e) => { if (headerCollapseState === 0) e.preventDefault(); });
    hideBtn.addEventListener("click", (e) => {
      if (hideWasHeld) {
        hideWasHeld = false;
        e.preventDefault();
        return;
      }
      quizMoreOpen = false;
      cycleHeaderCollapse();
      render();
    });
  }

  const quizMoreBtn = document.getElementById("quizMoreBtn");
  if (quizMoreBtn) quizMoreBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    quizMoreOpen = !quizMoreOpen;
    window._quizMoreFresh = quizMoreOpen;
    window._quizMoreScrollY = window.scrollY || 0;
    render();
  });
  const pomoMoreTime = document.getElementById("pomoMoreTime");
  if (pomoMoreTime && typeof pomoSetDuration === "function") {
    const startInlineEdit = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (pomoMoreTime.querySelector("input")) return;
      const curSec = typeof pomoLeftSec === "number" ? pomoLeftSec : 1500;
      const initialVal = curSec % 60 === 0 ? String(Math.round(curSec / 60)) : pomoFmt(curSec);
      const input = document.createElement("input");
      input.type = "text";
      input.className = "pomoTimeInput mono";
      input.value = initialVal;
      input.inputMode = "numeric";
      input.setAttribute("aria-label", "Durasi fokus (menit atau MM:SS)");
      input.placeholder = "25";
      pomoMoreTime.textContent = "";
      pomoMoreTime.appendChild(input);
      let done = false;
      const finish = (save) => {
        if (done) return;
        done = true;
        if (save) pomoSetDuration(input.value);
        if (pomoMoreTime.contains(input)) pomoMoreTime.removeChild(input);
        pomoMoreTime.textContent = pomoFmt(pomoLeftSec);
        pomoUpdateDom();
      };
      input.addEventListener("click", (ev) => ev.stopPropagation());
      input.addEventListener("keydown", (ev) => {
        ev.stopPropagation();
        if (ev.key === "Enter") { ev.preventDefault(); finish(true); }
        else if (ev.key === "Escape") { ev.preventDefault(); finish(false); }
      });
      input.addEventListener("blur", () => finish(true));
      input.focus();
      input.select();
    };
    pomoMoreTime.addEventListener("click", startInlineEdit);
    pomoMoreTime.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") startInlineEdit(e);
    });
  }

  app.querySelectorAll("[data-more-proxy]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.target.closest?.("#pomoMoreTime")) return;
      const targetId = btn.dataset.moreProxy;
      const keepOpen = targetId === "shuffleBtn" || targetId === "optShuffleBtn" || targetId === "pomoBtn" || targetId === "pomoResetBtn" || targetId === "muteBtn";
      quizMoreOpen = keepOpen;
      window._quizMoreFresh = false;
      if (keepOpen) window._quizMoreScrollY = window.scrollY || 0;
      if (targetId === "shuffleBtn") {
        if (quizMode === "biasa") handleBiasaShuffleToggle();
        else { tentamenShuffleOn = !tentamenShuffleOn; render(); }
      } else if (targetId === "optShuffleBtn" && typeof setOptShuffle === "function") {
        setOptShuffle(!optShuffleOn);
        render();
      } else if (targetId === "pomoBtn" && typeof pomoToggle === "function") {
        pomoToggle();
      } else if (targetId === "pomoResetBtn" && typeof pomoReset === "function") {
        pomoReset();
      } else if (targetId === "muteBtn" && typeof toggleMute === "function") {
        toggleMute();
      } else if (targetId === "hideHeaderBtn") {
        cycleHeaderCollapse();
        render();
      } else if (targetId === "kbdHelpBtn") {
        render();
        toggleKbdHelpModal();
      } else {
        render();
      }
      if (keepOpen) window._quizMoreScrollY = window.scrollY || 0;
    });
  });
  const quizMoreResetBtn = document.getElementById("quizMoreResetBtn");
  if (quizMoreResetBtn) {
    let moreResetArmTimer = null;
    quizMoreResetBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!quizMoreResetBtn.classList.contains("armed")) {
        quizMoreResetBtn.classList.add("armed");
        const txt = quizMoreResetBtn.querySelector(".quizMoreItemText");
        const ico = quizMoreResetBtn.querySelector(".quizMoreItemIcon");
        if (txt) txt.textContent = "Yakin reset progres?";
        if (ico) ico.innerHTML = svgIcon("hdr-reset-armed");
        clearTimeout(moreResetArmTimer);
        moreResetArmTimer = setTimeout(() => {
          quizMoreResetBtn.classList.remove("armed");
          if (txt) txt.textContent = "Reset Progress";
          if (ico) ico.innerHTML = svgIcon("hdr-reset");
        }, 3000);
        return;
      }
      clearTimeout(moreResetArmTimer);
      quizMoreOpen = false;
      if (quizMode === "biasa") handleResetBiasa();
      else handleResetTentamen();
    });
  }

  const muteBtn = document.getElementById("muteBtn");
  if (muteBtn) muteBtn.addEventListener("click", toggleMute);

  app.querySelectorAll(".pillBtn[data-mode]").forEach(btn => {
    btn.addEventListener("click", () => handleModeChange(btn.dataset.mode));
  });

  const resetBtn = document.getElementById("resetBtn");
  if (resetBtn) {
    let resetArmTimer = null;
    resetBtn.addEventListener("click", () => {
      if (!resetBtn.classList.contains("armed")) {
        resetBtn.classList.add("armed");
        resetBtn.innerHTML = svgIcon("hdr-reset-armed");
        resetBtn.setAttribute("data-tip", "Yakin? Klik lagi");
        resetBtn.setAttribute("aria-label", "Konfirmasi reset");
        clearTimeout(resetArmTimer);
        resetArmTimer = setTimeout(() => {
          resetBtn.classList.remove("armed");
          resetBtn.innerHTML = svgIcon("hdr-reset");
          resetBtn.setAttribute("data-tip", "Reset Progress");
          resetBtn.setAttribute("aria-label", "Reset Progress");
        }, 3000);
        return;
      }
      clearTimeout(resetArmTimer);
      if (quizMode === "biasa") handleResetBiasa();
      else handleResetTentamen();
    });
  }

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
  const pomoFloatBtn = document.getElementById("pomoFloatBtn");
  if (pomoFloatBtn && typeof pomoToggle === "function") {
    pomoFloatBtn.addEventListener("click", () => pomoToggle());
    pomoFloatBtn.addEventListener("contextmenu", (e) => { e.preventDefault(); pomoReset(); });
  }
  const pomoResetBtn = document.getElementById("pomoResetBtn");
  if (pomoResetBtn && typeof pomoReset === "function") {
    pomoResetBtn.addEventListener("click", () => pomoReset());
  }
  const optShuffleBtn = document.getElementById("optShuffleBtn");
  if (optShuffleBtn && typeof setOptShuffle === "function") optShuffleBtn.addEventListener("click", () => {
    setOptShuffle(!optShuffleOn);
    render();
  });

  const loadMoreBtn = document.getElementById("loadMoreBtn");
  if (loadMoreBtn) loadMoreBtn.addEventListener("click", handleBiasaLoadMore);

  app.querySelectorAll(".modeTile[data-diff]").forEach(btn => {
    btn.addEventListener("click", () => {
      const nextDiff = btn.dataset.diff;
      if (!nextDiff || !DIFFICULTY_CONFIG[nextDiff]) return;
      if (nextDiff === tentamenDifficulty) return;
      tentamenDifficulty = nextDiff;

      // Update selection in place so mode stickers never blink or unmount.
      app.querySelectorAll(".modeTile[data-diff]").forEach(tile => {
        const isActive = tile.dataset.diff === nextDiff;
        tile.classList.toggle("active", isActive);
        tile.setAttribute("aria-pressed", String(isActive));
      });

      const cfg = DIFFICULTY_CONFIG[nextDiff];
      const cbt = !!cfg.cbt;
      const allQuizzable = allQuestions.filter(q => !q.isBroken);
      const bmSet = new Set(Array.isArray(biasaBookmarks) ? biasaBookmarks : []);
      const qCount = tentamenBookmarkedOnly ? allQuizzable.filter(q => bmSet.has(q.id)).length : allQuizzable.length;
      const timerSec = cfg.timerSeconds;
      const estLabel = timerSec === 0 ? "\u221E" : ((qCount * timerSec) < 60 ? `${qCount * timerSec} dtk` : `${Math.ceil((qCount * timerSec) / 60)} menit`);
      const timerLabel = timerSec === 0 ? "\u221E" : `${timerSec}s`;

      const s2Val = document.getElementById("cbtStatTime");
      const s2Lbl = document.getElementById("tentStat2Lbl");
      const s3Val = document.getElementById("tentStat3Val");
      const s3Lbl = document.getElementById("tentStat3Lbl");
      if (s2Val && s2Lbl && s3Val && s3Lbl) {
        s2Val.textContent = cbt ? cbtFmtDurasi(cbtTimeLimitSec) : timerLabel;
        s2Lbl.textContent = cbt ? "Batas paket" : "Timer/soal";
        s3Val.textContent = cbt ? "Bebas" : estLabel;
        s3Lbl.textContent = cbt ? "Navigasi" : "Estimasi";
      }

      const cbtSlot = document.getElementById("cbtTimeSlot");
      if (cbtSlot) {
        cbtSlot.classList.toggle("is-open", cbt);
        if (cbt) {
          cbtSlot.removeAttribute("aria-hidden");
          cbtSlot.removeAttribute("inert");
        } else {
          cbtSlot.setAttribute("aria-hidden", "true");
          cbtSlot.setAttribute("inert", "");
        }
      }

      const startBtnEl = document.getElementById("startTentamenBtn");
      if (startBtnEl) {
        startBtnEl.style.background = cfg.color;
        const sticker = startBtnEl.querySelector(".startSticker");
        if (sticker && sticker.getAttribute("src") !== cfg.sticker) {
          sticker.setAttribute("src", cfg.sticker);
        }
      }
    });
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
    let searchTimer = null;
    latihanSearch.addEventListener("input", () => {
      biasaSearchQuery = latihanSearch.value;
      biasaVisibleCount = LOAD_BATCH;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        const tmp = document.createElement("div");
        tmp.innerHTML = renderBiasaMode();
        const curMain = app.querySelector("main.wrap");
        if (!curMain) { render(); return; }
        const curList = curMain.querySelector(".qList, .empty");
        const nextList = tmp.querySelector(".qList, .empty");
        if (curList && nextList) curList.replaceWith(nextList);
        const curMore = curMain.querySelector("#loadMoreBtn");
        const nextMore = tmp.querySelector("#loadMoreBtn");
        if (curMore && nextMore) curMore.replaceWith(nextMore);
        else if (curMore) curMore.remove();
        else if (nextMore) curMain.appendChild(nextMore);
        const newList = curMain.querySelector(".qList");
        if (newList) {
          newList.querySelectorAll(".brokenCard[data-broken-id]").forEach(card => {
            const toggleBroken = () => {
              const id = card.dataset.brokenId;
              if (brokenRevealed.has(id)) brokenRevealed.delete(id);
              else brokenRevealed.add(id);
              render();
            };
            card.addEventListener("click", toggleBroken);
            card.addEventListener("keydown", (e) => {
              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleBroken(); }
            });
          });
          newList.querySelectorAll("[data-broken-nav]").forEach(btn => {
            btn.addEventListener("click", () => { brokenIdx += Number(btn.dataset.brokenNav); render(); });
          });
          newList.querySelectorAll(".option[data-letter]").forEach(btn => {
            btn.addEventListener("click", () => onOptionClick(btn.dataset.qid, btn.dataset.letter, btn));
          });
          newList.querySelectorAll(".isianSubmitBtn[data-qid]").forEach(btn => {
            btn.addEventListener("click", () => {
              const wrap = btn.closest(".isianInputRow");
              const ta = wrap ? wrap.querySelector("textarea.isianInput") : null;
              onIsianSubmit(btn.dataset.qid, ta ? ta.value : "");
            });
          });
          newList.querySelectorAll("textarea.isianInput[data-qid]").forEach(ta => {
            ta.addEventListener("keydown", (e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onIsianSubmit(ta.dataset.qid, ta.value);
              }
            });
          });
          newList.querySelectorAll(".qBookmarkBtn[data-bookmark-qid]").forEach(btn => {
            btn.addEventListener("click", () => toggleBiasaBookmark(btn.dataset.bookmarkQid));
          });
          newList.querySelectorAll("[data-note-qid]").forEach(el => {
            el.addEventListener("click", () => {
              const qId = el.dataset.noteQid;
              openNoteQid = (openNoteQid === qId) ? null : qId;
              render();
            });
          });
        }
        const newLoadMore = curMain.querySelector("#loadMoreBtn");
        if (newLoadMore) newLoadMore.addEventListener("click", handleBiasaLoadMore);
        const newResetFilter = curMain.querySelector("#resetBiasaFilterBtn");
        if (newResetFilter) newResetFilter.addEventListener("click", () => {
          biasaTypeFilter = "all";
          biasaStatusFilter = "all";
          biasaSearchQuery = "";
          biasaVisibleCount = LOAD_BATCH;
          render();
        });
      }, 120);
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
    const openNote = () => {
      const qId = el.dataset.noteQid;
      openNoteQid = (openNoteQid === qId) ? null : qId;
      render();
      if (openNoteQid) {
        requestAnimationFrame(() => {
          const ta = app.querySelector(`textarea[data-note-input="${CSS.escape(qId)}"]`);
          if (ta) ta.focus();
        });
      }
    };
    el.addEventListener("click", openNote);
    if (el.classList.contains("qNotePreview")) {
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openNote(); }
      });
    }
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



  const resetFilterBtn = document.getElementById("resetBiasaFilterBtn");
  if (resetFilterBtn) resetFilterBtn.addEventListener("click", () => {
    biasaTypeFilter = "all";
    biasaStatusFilter = "all";
    biasaSearchQuery = "";
    biasaVisibleCount = LOAD_BATCH;
    render();
  });

  const cbtFlagJumpBtn = document.getElementById("cbtFlagJumpBtn");
  if (cbtFlagJumpBtn) cbtFlagJumpBtn.addEventListener("click", () => {
    if (!cbtFlagged.size) return;
    const sorted = Array.from(cbtFlagged).sort((a, b) => a - b);
    const next = sorted.find((idx) => idx > currentIdx);
    currentIdx = next !== undefined ? next : sorted[0];
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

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

// ── Focus Trap & Scroll Lock untuk semua modal ─────────────────────────────
let _modalReturnEl = null;
let _modalReturnId = null;
let _activeModalEl = null;
function getModalFocusables(root) {
  if (!root) return [];
  return Array.from(root.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'))
    .filter((el) => el.offsetParent !== null || el === document.activeElement);
}
function trapModalFocus(modalEl, initialFocusEl) {
  if (!modalEl) return;
  if (!_activeModalEl) {
    const cur = document.activeElement;
    if (cur && cur !== document.body && !modalEl.contains(cur)) {
      _modalReturnEl = cur;
      _modalReturnId = cur.id || null;
    }
  }
  _activeModalEl = modalEl;
  document.body.classList.add("modalOpen");
  const focusables = getModalFocusables(modalEl);
  const target = (initialFocusEl && !initialFocusEl.disabled) ? initialFocusEl : focusables[0];
  if (target && typeof target.focus === "function") {
    requestAnimationFrame(() => target.focus());
  }
}
function releaseModalFocus() {
  _activeModalEl = null;
  document.body.classList.remove("modalOpen");
  const byId = _modalReturnId ? document.getElementById(_modalReturnId) : null;
  const target = (byId && byId.isConnected) ? byId : (_modalReturnEl && _modalReturnEl.isConnected ? _modalReturnEl : null);
  _modalReturnEl = null;
  _modalReturnId = null;
  if (target && typeof target.focus === "function") {
    requestAnimationFrame(() => target.focus());
  }
}
document.addEventListener("keydown", (e) => {
  if (e.key !== "Tab" || !_activeModalEl || !_activeModalEl.isConnected) return;
  const list = getModalFocusables(_activeModalEl);
  if (!list.length) { e.preventDefault(); return; }
  const first = list[0];
  const last = list[list.length - 1];
  if (e.shiftKey) {
    if (document.activeElement === first || !_activeModalEl.contains(document.activeElement)) {
      e.preventDefault();
      last.focus();
    }
  } else {
    if (document.activeElement === last || !_activeModalEl.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  }
}, true);

// ── Overlay Pintasan Keyboard (?) & Eliminasi Opsi (Strike-out) ──────────
function toggleKbdHelpModal(forceClose) {
  const existing = document.getElementById("kbdHelpModal");
  if (existing) {
    existing.remove();
    releaseModalFocus();
    return;
  }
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
        <div class="kbdModalRow"><span><kbd>Shift</kbd>+<kbd>1–5</kbd> / <kbd>A–E</kbd></span><span>Coret opsi (eliminasi)</span></div>
        <div class="kbdModalRow"><span><kbd>Geser kanan</kbd></span><span>Coret opsi di HP (tap batal)</span></div>
        <div class="kbdModalRow"><span><kbd>←</kbd> <kbd>→</kbd></span><span>Navigasi CBT &amp; Soal Rusak</span></div>
        <div class="kbdModalRow"><span><kbd>F</kbd></span><span>Tandai ragu-ragu (CBT)</span></div>
        <div class="kbdModalRow"><span><kbd>Enter</kbd></span><span>Lanjut soal (Tentamen)</span></div>
        <div class="kbdModalRow"><span><kbd>?</kbd></span><span>Buka / tutup bantuan ini</span></div>
        <div class="kbdModalRow"><span><kbd>Esc</kbd></span><span>Tutup overlay / zoom gambar</span></div>
      </div>
    </div>`;
  bd.addEventListener("click", (ev) => {
    if (ev.target === bd || ev.target.closest(".kbdModalClose")) toggleKbdHelpModal(true);
  });
  document.body.appendChild(bd);
  const dialog = bd.querySelector(".kbdModal");
  const closeBtn = bd.querySelector(".kbdModalClose");
  trapModalFocus(dialog || bd, closeBtn);
}

function setOptionEliminated(opt, shouldEliminate) {
  if (!opt || opt.classList.contains("locked")) return;
  const qid = opt.dataset.qid, letter = opt.dataset.letter;
  const current = isOptEliminated(qid, letter);
  const struck = current === shouldEliminate ? current : toggleOptEliminated(qid, letter);
  const row = opt.closest(".optRow");
  if (row) row.classList.toggle("eliminated", struck);
  opt.classList.toggle("eliminated", struck);
}

function toggleOptionStrike(opt) {
  if (!opt || opt.classList.contains("locked")) return;
  const row = opt.closest(".optRow");
  const struck = toggleOptEliminated(opt.dataset.qid, opt.dataset.letter);
  if (row) row.classList.toggle("eliminated", struck);
  opt.classList.toggle("eliminated", struck);
}

// Gestur geser kanan pada opsi untuk coret/eliminasi (gaya Spotify Add to Queue)
const pdfMateriOpen = new Set();
const SWIPE_THRESHOLD_PX = 76;
const SWIPE_MAX_PX = 116;
let swipeState = null;
let lastOptPointerType = "mouse";

function finishSwipe(ev, cancelled) {
  if (!swipeState) return;
  if (ev && ev.pointerId !== undefined && ev.pointerId !== swipeState.id) return;
  const st = swipeState;
  swipeState = null;
  if (st.lockedAxis !== "x") return;

  const { opt, row, bg, dx } = st;
  const crossed = !cancelled && dx >= SWIPE_THRESHOLD_PX;
  opt.dataset.justSwiped = "1";
  setTimeout(() => { delete opt.dataset.justSwiped; }, 400);

  opt.classList.remove("swiping");
  opt.classList.add("swipeBack");
  opt.style.transform = "translateX(0)";
  if (row) row.classList.remove("swipeReady");
  if (bg) bg.style.opacity = "0";
  setTimeout(() => {
    opt.classList.remove("swipeBack");
    opt.style.transform = "";
    if (bg) {
      bg.style.opacity = "";
      const icon = bg.querySelector("svg");
      if (icon) icon.style.transform = "";
    }
  }, 340);

  if (crossed) {
    setOptionEliminated(opt, true);
    if (navigator.vibrate) try { navigator.vibrate(14); } catch {}
  }
}

app.addEventListener("pointerdown", (e) => {
  lastOptPointerType = e.pointerType || "touch";
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (e.isPrimary === false) return;
  if (e.target && e.target.closest && e.target.closest(".optZoom")) return;
  const opt = e.target && e.target.closest ? e.target.closest(".option[data-qid][data-letter]") : null;
  if (!opt || opt.classList.contains("locked")) return;
  const row = opt.closest(".optRow");
  const bg = row ? row.querySelector(".optSwipeBg") : null;
  swipeState = {
    opt, row, bg,
    id: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    dx: 0,
    lockedAxis: null,
    ready: false,
  };
});

app.addEventListener("pointermove", (e) => {
  if (!swipeState || e.pointerId !== swipeState.id) return;
  const rawX = e.clientX - swipeState.startX;
  const rawY = e.clientY - swipeState.startY;
  if (!swipeState.lockedAxis) {
    if (Math.abs(rawX) < 10 && Math.abs(rawY) < 10) return;
    if (Math.abs(rawY) > Math.abs(rawX) * 1.1 || rawX < 0) {
      swipeState = null;
      return;
    }
    swipeState.lockedAxis = "x";
    swipeState.opt.classList.add("swiping");
    if (swipeState.opt.setPointerCapture) {
      try { swipeState.opt.setPointerCapture(e.pointerId); } catch {}
    }
  }
  const dx = rawX <= SWIPE_THRESHOLD_PX
    ? Math.max(0, rawX)
    : Math.min(SWIPE_MAX_PX, SWIPE_THRESHOLD_PX + (rawX - SWIPE_THRESHOLD_PX) * 0.35);
  swipeState.dx = dx;
  swipeState.opt.style.transform = `translateX(${dx}px)`;

  const p = Math.min(1, dx / SWIPE_THRESHOLD_PX);
  if (swipeState.bg) {
    swipeState.bg.style.opacity = String(p);
    const icon = swipeState.bg.querySelector("svg");
    if (icon) icon.style.transform = `scale(${0.65 + p * 0.45})`;
  }
  const ready = dx >= SWIPE_THRESHOLD_PX;
  if (ready !== swipeState.ready) {
    swipeState.ready = ready;
    if (swipeState.row) swipeState.row.classList.toggle("swipeReady", ready);
    if (ready && navigator.vibrate) try { navigator.vibrate(10); } catch {}
  }
});

app.addEventListener("pointerup", (e) => finishSwipe(e, false));
app.addEventListener("pointercancel", (e) => finishSwipe(e, true));

app.addEventListener("click", (e) => {
  const opt = e.target && e.target.closest ? e.target.closest(".option[data-qid][data-letter]") : null;
  if (!opt) return;
  if (opt.dataset.justSwiped) {
    delete opt.dataset.justSwiped;
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  // Tap pertama pada opsi tereliminasi membatalkan coretan tanpa langsung memilih jawaban
  if (opt.classList.contains("eliminated") && !opt.classList.contains("locked")) {
    e.preventDefault();
    e.stopPropagation();
    setOptionEliminated(opt, false);
  }
}, true);

app.addEventListener("contextmenu", (e) => {
  if (lastOptPointerType !== "mouse") return;
  const opt = e.target && e.target.closest ? e.target.closest(".option[data-qid][data-letter]") : null;
  if (!opt || opt.classList.contains("locked")) return;
  e.preventDefault();
  toggleOptionStrike(opt);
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
  if (e.key === "Escape") {
    if (document.getElementById("kbdHelpModal")) { toggleKbdHelpModal(true); return; }
    if (typeof quizMoreOpen !== "undefined" && quizMoreOpen) { quizMoreOpen = false; render(); return; }
    if (typeof adminGateOpen !== "undefined" && adminGateOpen) { adminGateOpen = false; render(); releaseModalFocus(); return; }
    if (typeof mixedCbtOpen !== "undefined" && mixedCbtOpen) { mixedCbtOpen = false; render(); releaseModalFocus(); return; }
    if (typeof statsModalOpen !== "undefined" && statsModalOpen) { statsModalOpen = false; render(); releaseModalFocus(); return; }
    if (typeof tagModalId !== "undefined" && tagModalId) { tagModalId = null; render(); releaseModalFocus(); return; }
    if (typeof drawerOpen !== "undefined" && drawerOpen) { drawerOpen = false; render(); releaseModalFocus(); return; }
  }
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
    const idxMap = { "1": "A", "2": "B", "3": "C", "4": "D", "5": "E", "!": "A", "@": "B", "#": "C", "$": "D", "%": "E", a: "A", b: "B", c: "C", d: "D", e: "E" };
    const letter = idxMap[(e.key || "").toLowerCase()];
    if (letter) {
      const findOpt = (c) => {
        const badge = c.querySelector(`.option:not(.locked) .letter[data-letter="${letter}"]`);
        if (badge) return badge.closest(".option");
        const idx = "ABCDE".indexOf(letter);
        const opts = idx >= 0 ? c.querySelectorAll(".option:not(.locked)") : [];
        return (opts[idx]) || c.querySelector(`.option[data-letter="${letter}"]:not(.locked)`);
      };
      const cards = Array.from(app.querySelectorAll(".qCard[data-qid]"));
      const targetCard = cards.find(c => {
        const r = c.getBoundingClientRect();
        return r.bottom > 80 && findOpt(c);
      }) || cards.find(c => findOpt(c));
      const opt = targetCard && findOpt(targetCard);
      if (opt) {
        if (e.shiftKey) { e.preventDefault(); toggleOptionStrike(opt); }
        else opt.click();
      }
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
      const badge = app.querySelector(`.option:not(.locked) .letter[data-letter="${letter}"]`);
      const idx = "ABCDE".indexOf(letter);
      const opt = (badge && badge.closest(".option"))
        || (idx >= 0 ? app.querySelectorAll(".option:not(.locked)")[idx] : null)
        || app.querySelector(`.option[data-letter="${letter}"]:not(.locked)`);
      if (opt) opt.click();
    }
  }
});

// ── Boot (cache-first, render instan, refresh bank di background) ──────────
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

  // Segarkan index bank soal di latar belakang tanpa menahan layar pertama.
  if (typeof refreshBankIndexInBackground === "function" && typeof filterRemoteIndexPackages === "function") {
    const sig = (list) => list.map((p) => `${p.id}:${p.count}:${p.tier || ""}`).join("|");
    const beforeSig = sig(packageManifest);
    refreshBankIndexInBackground((freshIdx) => {
      const next = filterRemoteIndexPackages(freshIdx).map((p) => ({ ...p, remote: true }));
      if (sig(next) !== beforeSig) {
        packageManifest = next;
        if (pickerOpen && !mpScreen && !studioOpen && !settingsOpen) render();
      }
    });
  }
}
window.addEventListener("online", render);
window.addEventListener("offline", render);
let _scrollRaf = null;
let _scrollBtnShown = false;
window.addEventListener("scroll", () => {
  if (_scrollRaf) return;
  _scrollRaf = requestAnimationFrame(() => {
    _scrollRaf = null;
    const btn = document.getElementById("scrollTopBtn");
    if (!btn) { _scrollBtnShown = false; return; }
    const show = window.scrollY > 420;
    if (show !== _scrollBtnShown) {
      _scrollBtnShown = show;
      btn.classList.toggle("visible", show);
    }
  });
}, { passive: true });

// ── Back button / gestur Back (Android, Web, Windows) ──────────────────────
function isAtAppRoot() {
  return !mpScreen
    && !(typeof studioOpen !== "undefined" && studioOpen)
    && !(typeof settingsOpen !== "undefined" && settingsOpen)
    && !(typeof drawerOpen !== "undefined" && drawerOpen)
    && !(typeof quizMoreOpen !== "undefined" && quizMoreOpen)
    && !(typeof adminGateOpen !== "undefined" && adminGateOpen)
    && !(typeof mixedCbtOpen !== "undefined" && mixedCbtOpen)
    && !(typeof statsModalOpen !== "undefined" && statsModalOpen)
    && !(typeof tagModalId !== "undefined" && tagModalId)
    && !document.getElementById("kbdHelpModal")
    && pickerOpen;
}
function handleAppBack() {
  if (document.getElementById("kbdHelpModal")) { toggleKbdHelpModal(true); return true; }
  if (typeof quizMoreOpen !== "undefined" && quizMoreOpen) { quizMoreOpen = false; render(); return true; }
  if (typeof drawerOpen !== "undefined" && drawerOpen) { drawerOpen = false; render(); releaseModalFocus(); return true; }
  if (typeof adminGateOpen !== "undefined" && adminGateOpen) { adminGateOpen = false; render(); releaseModalFocus(); return true; }
  if (typeof tagModalId !== "undefined" && tagModalId) { tagModalId = null; render(); releaseModalFocus(); return true; }
  if (typeof mixedCbtOpen !== "undefined" && mixedCbtOpen) { mixedCbtOpen = false; render(); releaseModalFocus(); return true; }
  if (typeof statsModalOpen !== "undefined" && statsModalOpen) { statsModalOpen = false; render(); releaseModalFocus(); return true; }
  if (typeof studioOpen !== "undefined" && studioOpen) {
    if (typeof studioEditingIdx !== "undefined" && studioEditingIdx !== null) {
      studioEditingIdx = null;
      render();
      return true;
    }
    if (typeof studioRecId !== "undefined" && studioRecId) {
      openStudioHome();
      return true;
    }
    closeStudio();
    return true;
  }
  if (typeof settingsOpen !== "undefined" && settingsOpen) {
    settingsOpen = false;
    pickerOpen = true;
    render();
    return true;
  }
  if (mpScreen) {
    mpScreen = null;
    pickerOpen = true;
    render();
    return true;
  }
  if (!pickerOpen && allQuestions && allQuestions.length) {
    pickerOpen = true;
    render();
    return true;
  }
  return false;
}
let backGuardArmed = false;
function syncBackGuard() {
  if (typeof history === "undefined" || !history.pushState) return;
  if (!isAtAppRoot() && !backGuardArmed) {
    history.pushState({ soalinGuard: true }, "");
    backGuardArmed = true;
  }
}
window.addEventListener("popstate", () => {
  backGuardArmed = false;
  const handled = handleAppBack();
  if (handled && !isAtAppRoot()) {
    syncBackGuard();
  }
});
document.addEventListener("keydown", (e) => {
  if (e.altKey && e.key === "ArrowLeft") {
    if (handleAppBack()) e.preventDefault();
  }
});
const _origRenderForBack = render;
render = function () {
  _origRenderForBack();
  syncBackGuard();
};

boot();

window.addEventListener("scroll", () => {
  if (typeof quizMoreOpen !== "undefined" && quizMoreOpen) {
    const base = typeof window._quizMoreScrollY === "number" ? window._quizMoreScrollY : 0;
    if (Math.abs((window.scrollY || 0) - base) > 6) {
      quizMoreOpen = false;
      window._quizMoreFresh = false;
      render();
    }
  }
}, { passive: true });

document.addEventListener("click", (e) => {
  // Tutup popover opsi kuis saat klik di luar
  if (typeof quizMoreOpen !== "undefined" && quizMoreOpen && !e.target.closest?.("#quizMoreMenu, #quizMoreBtn")) {
    quizMoreOpen = false;
    window._quizMoreFresh = false;
    render();
    return;
  }
  // Tutup drawer aksi custom quiz saat klik di luar baris terkait
  if (typeof customMenuId !== "undefined" && customMenuId && !e.target.closest?.(".customItemWrap")) {
    customMenuId = null;
    render();
    return;
  }
  const copyBtn = e.target.closest?.("[data-mp-copy]");
  if (copyBtn) {
    const code = copyBtn.dataset.mpCopy || "";
    if (code && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).then(() => {
        copyBtn.textContent = "Tersalin!";
        copyBtn.classList.add("copied");
        setTimeout(() => {
          copyBtn.textContent = "Salin";
          copyBtn.classList.remove("copied");
        }, 1500);
      }).catch(() => {});
    }
    return;
  }
  const pdfToggleBtn = e.target.closest?.("[data-pdf-toggle]");
  if (pdfToggleBtn) {
    const id = pdfToggleBtn.dataset.pdfToggle;
    if (pdfMateriOpen.has(id)) pdfMateriOpen.delete(id);
    else pdfMateriOpen.add(id);
    render();
    return;
  }
  const aiOpenBtn = e.target.closest?.("[data-ai-open]");
  if (aiOpenBtn && typeof openAiChat === "function") {
    openAiChat(aiOpenBtn.dataset.aiOpen);
    return;
  }
  const aiSuggestBtn = e.target.closest?.("[data-ai-suggest]");
  if (aiSuggestBtn && typeof sendAiChat === "function") {
    sendAiChat(aiSuggestBtn.dataset.aiSuggest, aiSuggestBtn.textContent.trim());
    return;
  }
  const aiBtn = e.target.closest?.("[data-ai-explain]");
  if (aiBtn && typeof openAiChat === "function") {
    openAiChat(aiBtn.dataset.aiExplain);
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
