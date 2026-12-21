// ── Render: header + mode bar + filter bar ────────────────────────────────
function renderHeaderZone() {
  const quizzableAll = allQuestions.filter(q => !q.isBroken && !q.isIsian);
  const totalQ = quizzableAll.length; // soal rusak & soal isian tidak dihitung di tracker
  let trackerHtml = "";
  let miniTracker = "";
  if (quizMode === "biasa" && biasaLoaded) {
    const answeredCount = quizzableAll.filter(q => biasaAnswersMap[q.id] !== undefined && biasaAnswersMap[q.id] !== null).length;
    const correctCount = quizzableAll.filter(q => biasaAnswersMap[q.id] === q.answer).length;
    miniTracker = `${answeredCount}/${totalQ}`;
    trackerHtml = `
      <div class="tracker">
        <div class="count mono">${answeredCount}/${totalQ}</div>
        <div class="sub"><span class="ok">${correctCount}</span>/<span class="bad">${answeredCount - correctCount}</span></div>
      </div>
    `;
  } else if (quizMode === "tentamen" && tentamenState === "running") {
    const tentAnswered = tentamenAnswers.filter((a) => a !== null && a !== undefined && a !== "skipped").length;
    const tentCorrect = tentamenAnswers.filter((a, i) => a && a !== "skipped" && (tentamenQuestions[i]?.isIsian ? (typeof isIsianAnswerCorrect === "function" ? isIsianAnswerCorrect(tentamenQuestions[i]) : true) : a === tentamenQuestions[i]?.answer)).length;
    miniTracker = cbtActive() ? `${cbtAnsweredCount()}/${tentamenQuestions.length}` : `${tentAnswered}/${tentamenQuestions.length}`;
    trackerHtml = `
      <div class="tracker">
        <div class="count mono" id="trackerCount">${cbtActive() ? `${cbtAnsweredCount()}/${tentamenQuestions.length}` : `${tentAnswered}/${tentamenQuestions.length}`}</div>
        <div class="sub">${cbtActive() ? "" : `<span class="ok">${tentCorrect}</span>/<span class="bad">${tentAnswered - tentCorrect}</span>`}</div>
      </div>
    `;
  }

  const showFilterBar = quizMode === "biasa" || (quizMode === "tentamen" && tentamenState === "setup");
  const activeShuffle = quizMode === "biasa" ? biasaShuffleOn : tentamenShuffleOn;
  const showReset = (quizMode === "biasa" && biasaLoaded) || (quizMode === "tentamen" && tentamenState !== "setup");
  const optShufOn = typeof optShuffleOn !== "undefined" && optShuffleOn;
  const pomoIsBreak = typeof pomoPhase !== "undefined" && pomoPhase === "break";
  const pomoRunning = typeof pomoActive !== "undefined" && pomoActive;
  const pomoStarted = typeof pomoActive !== "undefined" && (pomoRunning || (typeof pomoLeftSec !== "undefined" && typeof pomoPhase !== "undefined" && pomoLeftSec !== (pomoIsBreak ? 300 : 1500)));
  const pomoTimeStr = typeof pomoFmt === "function" ? pomoFmt(pomoLeftSec) : "25:00";
  const hasActiveMoreOpt = activeShuffle || optShufOn || pomoRunning;

  const collapsedPill = miniTracker;
  return `
    <a href="#mainContent" class="skipLink">Langsung ke soal</a>
    <div class="headerZone">
      ${headerHidden ? "" : `
      <div class="headerCollapse">
        <header>
          <div class="headerInner">
            <div class="titleRow">
              <div>
                <h1${activePackage ? ` class="pkgTitleActive"` : ""}>${activePackage ? escapeHtml(activePackage.title) : "Quiz App"}</h1>
                <button class="pkgSwitchBtn iconBtn" id="pkgSwitchBtn" title="${activePackage ? "Ganti paket" : "Pilih paket soal"}" aria-label="${activePackage ? "Ganti paket" : "Pilih paket soal"}">${svgIcon("folder")} <span class="lbl">${activePackage ? "Ganti paket" : "Pilih paket soal"}</span></button>
                ${activePackage ? `<div class="pkgSubtitle">${escapeHtml(activePackage.category)}</div>` : ""}
              </div>
              ${trackerHtml}
            </div>
          </div>
        </header>
      </div>

      <div class="modeBar">
        <div class="modeBarInner">
          <button type="button" class="menuTriggerBtn" id="drawerOpenBtn" data-tip="Menu" data-tip-pos="bottom" aria-label="Buka menu">${svgIcon("menu")}</button>
          <button class="hideToggleBtn${headerHidden ? " active" : ""}" id="hideHeaderBtn" data-tip="Sembunyikan header" data-tip-pos="bottom" title="Sembunyikan header" aria-label="Sembunyikan header">
            <span class="arrow">${svgIcon("chevron-up")}</span>
          </button>
          <button type="button" class="muteBtn${isMuted ? "" : " on"}" id="muteBtn" aria-pressed="${!isMuted}" aria-label="${isMuted ? "Nyalakan suara" : "Matikan suara"}" title="${isMuted ? "Nyalakan suara" : "Matikan suara"}">${isMuted ? svgIcon("speaker-off") : svgIcon("speaker")}</button>
          <div class="modeSegGroup" role="group" aria-label="Mode belajar">
            <button class="pillBtn${quizMode === "biasa" ? " active" : ""}" data-mode="biasa">Latihan</button>
            <button class="pillBtn${quizMode === "tentamen" ? " active" : ""}" data-mode="tentamen">Mode Ujian</button>
          </div>
          ${showFilterBar ? `<button class="shuffleBtn iconBtn modeBarDesktopTool${activeShuffle ? " active" : ""}" id="shuffleBtn" aria-pressed="${activeShuffle}" aria-label="Acak soal" title="Acak soal: ${activeShuffle ? "ON" : "OFF"}">${svgIcon("shuffle")} <span class="lbl">Acak ${activeShuffle ? "ON" : "OFF"}</span></button><button class="shuffleBtn iconBtn modeBarDesktopTool${optShufOn ? " active" : ""}" id="optShuffleBtn" aria-pressed="${optShufOn}" aria-label="Acak opsi" title="Acak urutan opsi A–E">${svgIcon("list")} <span class="lbl">Opsi ${optShufOn ? "Acak" : "Urut"}</span></button>` : ""}
          ${showReset ? `<button class="resetBtn iconBtn modeBarDesktopTool" id="resetBtn" title="Reset" aria-label="Reset">${svgIcon("reset")} <span class="lbl">Reset</span></button>` : ""}
          <button type="button" class="shuffleBtn iconBtn modeBarDesktopTool${pomoRunning ? " active" : ""}${pomoStarted ? " pomoStarted" : ""}" id="pomoBtn" data-phase="${pomoIsBreak ? "break" : "focus"}" aria-label="Timer Pomodoro" title="Timer Pomodoro (klik mulai/jeda)">${svgIcon("timer")} <span class="lbl mono" id="pomoLabel"><span class="pomoPhase">${pomoIsBreak ? "Istirahat" : "Fokus"}</span> <span class="pomoTime">${pomoTimeStr}</span></span></button>${pomoStarted ? `<button type="button" class="pomoResetBtn modeBarDesktopTool" id="pomoResetBtn" aria-label="Reset timer Pomodoro" title="Reset Pomodoro">${svgIcon("reset")}</button>` : ""}
          <button type="button" class="kbdHelpBtn modeBarDesktopTool" id="kbdHelpBtn" title="Pintasan keyboard (?)" aria-label="Pintasan keyboard">?</button>
          <button type="button" class="quizMoreBtn${hasActiveMoreOpt ? " hasActive" : ""}${typeof quizMoreOpen !== "undefined" && quizMoreOpen ? " open" : ""}" id="quizMoreBtn" aria-expanded="${typeof quizMoreOpen !== "undefined" && quizMoreOpen}" aria-controls="quizMoreMenu" aria-label="Opsi kuis" title="Opsi kuis">${svgIcon("settings")}<span class="quizMoreLbl">Opsi</span>${hasActiveMoreOpt ? `<span class="quizMoreDot" aria-hidden="true"></span>` : ""}</button>
        </div>
        ${typeof quizMoreOpen !== "undefined" && quizMoreOpen ? `
        <div class="quizMorePopover" id="quizMoreMenu" role="menu" aria-label="Opsi kuis">
          ${showFilterBar ? `
          <button type="button" class="quizMoreItem${activeShuffle ? " active" : ""}" role="menuitemcheckbox" aria-checked="${activeShuffle}" data-more-proxy="shuffleBtn">
            <span class="quizMoreItemIcon">${svgIcon("shuffle")}</span>
            <span class="quizMoreItemText">Acak urutan soal</span>
            <span class="quizMoreState">${activeShuffle ? "ON" : "OFF"}</span>
          </button>
          <button type="button" class="quizMoreItem${optShufOn ? " active" : ""}" role="menuitemcheckbox" aria-checked="${optShufOn}" data-more-proxy="optShuffleBtn">
            <span class="quizMoreItemIcon">${svgIcon("list")}</span>
            <span class="quizMoreItemText">Acak urutan opsi (A–E)</span>
            <span class="quizMoreState">${optShufOn ? "ON" : "OFF"}</span>
          </button>` : ""}
          <button type="button" class="quizMoreItem${pomoRunning ? " active" : ""}" role="menuitem" data-more-proxy="pomoBtn">
            <span class="quizMoreItemIcon">${svgIcon("timer")}</span>
            <span class="quizMoreItemText">Pomodoro (${pomoIsBreak ? "Istirahat" : "Fokus"})</span>
            <span class="quizMoreState mono">${pomoTimeStr}</span>
          </button>
          ${pomoStarted ? `
          <button type="button" class="quizMoreItem" role="menuitem" data-more-proxy="pomoResetBtn">
            <span class="quizMoreItemIcon">${svgIcon("reset")}</span>
            <span class="quizMoreItemText">Reset Pomodoro</span>
            <span class="quizMoreState">25:00</span>
          </button>` : ""}
          <button type="button" class="quizMoreItem" role="menuitem" data-more-proxy="hideHeaderBtn">
            <span class="quizMoreItemIcon">${svgIcon("chevron-up")}</span>
            <span class="quizMoreItemText">Sembunyikan header</span>
          </button>
          <button type="button" class="quizMoreItem" role="menuitem" data-more-proxy="kbdHelpBtn">
            <span class="quizMoreItemIcon">${svgIcon("bulb")}</span>
            <span class="quizMoreItemText">Pintasan keyboard</span>
            <span class="quizMoreState">?</span>
          </button>
          ${showReset ? `
          <div class="quizMoreSep"></div>
          <button type="button" class="quizMoreItem danger" role="menuitem" id="quizMoreResetBtn">
            <span class="quizMoreItemIcon">${svgIcon("trash")}</span>
            <span class="quizMoreItemText">Reset progres</span>
          </button>` : ""}
        </div>` : ""}
      </div>`}

      ${headerHidden ? `
      <div class="collapsedToggleWrap">
        <button type="button" class="hideToggleBtn" id="hideHeaderBtn" title="Tampilkan header" aria-label="Tampilkan header">
          <span class="arrow" style="transform:rotate(180deg);">${svgIcon("chevron-up")}</span>
        </button>
        ${collapsedPill ? `<span class="collapsedTrackerPill mono" aria-label="Progres">${collapsedPill}</span>` : ""}
      </div>` : ""}
    </div>
  `;
}

function getBiasaFilterCounts(allQ) {
  let mcqCount = 0, isianCount = 0, brokenCount = 0;
  let unansweredCount = 0, wrongCount = 0, bookmarkCount = 0, dueCount = 0;
  let answeredMcq = 0, correctMcq = 0;
  const bmSet = new Set(Array.isArray(biasaBookmarks) ? biasaBookmarks : []);
  const srsMap = typeof srsLoad === "function" ? srsLoad() : null;
  const srsPid = (typeof activePackage !== "undefined" && activePackage && activePackage.id) || "global";
  const now = Date.now();
  for (let i = 0; i < allQ.length; i++) {
    const q = allQ[i];
    if (q.isBroken) {
      brokenCount++;
      continue;
    }
    const ans = biasaAnswersMap[q.id];
    const hasAns = ans !== undefined && ans !== null;
    if (!hasAns) unansweredCount++;
    if (bmSet.has(q.id)) bookmarkCount++;
    if (srsMap) {
      const rec = srsMap[`${srsPid}::${q.id}`];
      if (rec && rec.due <= now) dueCount++;
    }
    if (q.isIsian) {
      isianCount++;
    } else {
      mcqCount++;
      if (hasAns) {
        answeredMcq++;
        if (ans === q.answer) correctMcq++;
        else wrongCount++;
      }
    }
  }
  const typeCount = (mcqCount > 0 ? 1 : 0) + (isianCount > 0 ? 1 : 0) + (brokenCount > 0 ? 1 : 0);
  return { mcqCount, isianCount, brokenCount, typeCount, unansweredCount, wrongCount, bookmarkCount, dueCount, bmSet, answeredMcq, correctMcq, srsMap };
}

function renderBiasaFilterBarHtml(allQ) {
  const { mcqCount, isianCount, brokenCount, typeCount, unansweredCount, wrongCount, bookmarkCount, dueCount } = getBiasaFilterCounts(allQ);
  const showStatusBar = (mcqCount + isianCount) > 0 && (unansweredCount > 0 || wrongCount > 0 || bookmarkCount > 0 || dueCount > 0);
  if (typeCount <= 1 && !showStatusBar) return "";
  let html = `<div class="typeFilterBar" role="tablist" aria-label="Filter soal">`;
  if (typeCount > 1) {
    html += `
      <button type="button" role="tab" aria-selected="${biasaTypeFilter === "all"}" class="typeFilterChip${biasaTypeFilter === "all" ? " active" : ""}" data-type-filter="all">Semua (${allQ.length})</button>
      ${mcqCount ? `<button type="button" role="tab" aria-selected="${biasaTypeFilter === "mcq"}" class="typeFilterChip${biasaTypeFilter === "mcq" ? " active" : ""}" data-type-filter="mcq">Pilihan Ganda (${mcqCount})</button>` : ""}
      ${isianCount ? `<button type="button" role="tab" aria-selected="${biasaTypeFilter === "isian"}" class="typeFilterChip${biasaTypeFilter === "isian" ? " active" : ""}" data-type-filter="isian">Isian (${isianCount})</button>` : ""}
      ${brokenCount ? `<button type="button" role="tab" aria-selected="${biasaTypeFilter === "broken"}" class="typeFilterChip${biasaTypeFilter === "broken" ? " active" : ""}" data-type-filter="broken">Soal Rusak (${brokenCount})</button>` : ""}
    `;
  }
  if (showStatusBar) {
    html += `
      <button type="button" role="tab" aria-selected="${biasaStatusFilter === "all"}" class="typeFilterChip statusFilterChip${biasaStatusFilter === "all" ? " active" : ""}" data-status-filter="all">Semua Status</button>
      ${unansweredCount ? `<button type="button" role="tab" aria-selected="${biasaStatusFilter === "unanswered"}" class="typeFilterChip statusFilterChip${biasaStatusFilter === "unanswered" ? " active" : ""}" data-status-filter="unanswered">Belum Dijawab (${unansweredCount})</button>` : ""}
      ${wrongCount ? `<button type="button" role="tab" aria-selected="${biasaStatusFilter === "wrong"}" class="typeFilterChip statusFilterChip${biasaStatusFilter === "wrong" ? " active" : ""}" data-status-filter="wrong">Salah (${wrongCount})</button>` : ""}
      ${bookmarkCount ? `<button type="button" role="tab" aria-selected="${biasaStatusFilter === "bookmarked"}" class="typeFilterChip statusFilterChip${biasaStatusFilter === "bookmarked" ? " active" : ""}" data-status-filter="bookmarked">${svgIcon("bookmark")} Ditandai (${bookmarkCount})</button>` : ""}
      ${dueCount ? `<button type="button" role="tab" aria-selected="${biasaStatusFilter === "due"}" class="typeFilterChip statusFilterChip${biasaStatusFilter === "due" ? " active" : ""}" data-status-filter="due">Jatuh tempo (${dueCount})</button>` : ""}
    `;
  }
  html += `</div>`;
  return html;
}

// ── Render: Mode Latihan ──────────────────────────────────────────────────
function renderBiasaMode() {
  const allQ = computeBiasaAll();
  const counts = getBiasaFilterCounts(allQ);
  const { mcqCount, isianCount, brokenCount, unansweredCount, wrongCount, bookmarkCount, dueCount, bmSet, answeredMcq, correctMcq, srsMap } = counts;
  if (biasaTypeFilter === "mcq" && mcqCount === 0) biasaTypeFilter = "all";
  if (biasaTypeFilter === "isian" && isianCount === 0) biasaTypeFilter = "all";
  if (biasaTypeFilter === "broken" && brokenCount === 0) biasaTypeFilter = "all";
  if (biasaStatusFilter === "unanswered" && unansweredCount === 0) biasaStatusFilter = "all";
  if (biasaStatusFilter === "wrong" && wrongCount === 0) biasaStatusFilter = "all";
  if (biasaStatusFilter === "bookmarked" && bookmarkCount === 0) biasaStatusFilter = "all";
  if (biasaStatusFilter === "due" && dueCount === 0) biasaStatusFilter = "all";
  const qQuery = (biasaSearchQuery || "").trim().toLowerCase();
  const now = Date.now();
  const qIndexMap = new Map();
  const filteredQ = [];
  for (let idx = 0; idx < allQ.length; idx++) {
    const q = allQ[idx];
    qIndexMap.set(q, idx + 1);
    if (biasaTypeFilter === "mcq" && (q.isBroken || q.isIsian)) continue;
    if (biasaTypeFilter === "isian" && !q.isIsian) continue;
    if (biasaTypeFilter === "broken" && !q.isBroken) continue;
    if (biasaStatusFilter === "unanswered") {
      if (q.isBroken || (biasaAnswersMap[q.id] !== undefined && biasaAnswersMap[q.id] !== null)) continue;
    } else if (biasaStatusFilter === "wrong") {
      if (q.isBroken || q.isIsian || biasaAnswersMap[q.id] === undefined || biasaAnswersMap[q.id] === null || biasaAnswersMap[q.id] === q.answer) continue;
    } else if (biasaStatusFilter === "bookmarked") {
      if (q.isBroken || !bmSet.has(q.id)) continue;
    } else if (biasaStatusFilter === "due") {
      if (q.isBroken || (typeof srsIsDue === "function" && !srsIsDue(q.id, now, undefined, srsMap))) continue;
    }
    if (qQuery) {
      const hay = `${idx + 1} ${q.question || ""} ${Object.values(q.options || {}).join(" ")} ${q.explanation || ""}`.toLowerCase();
      if (!hay.includes(qQuery)) continue;
    }
    filteredQ.push(q);
  }
  const visible = filteredQ.slice(0, biasaVisibleCount);
  const answeredCount = answeredMcq;
  const correctCount = correctMcq;
  const totalCount = mcqCount;
  const pct = totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;
  const allDone = answeredCount === totalCount && totalCount > 0;
  const hasMore = biasaVisibleCount < filteredQ.length;
  const remaining = filteredQ.length - visible.length;

  let html = `
    <div class="progressCard">
      <div class="progressTop">
        <span class="left"><span class="v2hide">Sudah dijawab: </span><span class="num mono">${answeredCount}</span> / <span class="num total mono">${totalCount}</span></span>
        <div style="display:flex; gap:12px;">
          <span class="statChip"><span class="dot" style="background:var(--correct);"></span><span class="mono" style="color:var(--correct); font-weight:700;">${correctCount}</span><span style="color:var(--muted2);">benar</span></span>
          <span class="statChip"><span class="dot" style="background:var(--wrong);"></span><span class="mono" style="color:var(--wrong); font-weight:700;">${answeredCount - correctCount}</span><span style="color:var(--muted2);">salah</span></span>
        </div>
      </div>
      <div class="progressTrack"><div class="progressFill" style="width:${pct}%;"></div></div>
    </div>
  `;

  if (allDone) {
    html += `
      <div class="doneBanner">
        <span style="font-size:1.3rem;">${svgIcon("award")}</span>
        <div>
          <span class="title v2hide">Selesai! </span>
          <span class="sub">Skor akhir: ${correctCount}/${totalCount} (${Math.round((correctCount/totalCount)*100)}%)</span>
        </div>
      </div>
    `;
  }

  html += renderBiasaFilterBarHtml(allQ);
  if (allQ.length > 0) {
    html += `
      <div class="latihanToolsRow">
        <input type="search" id="latihanSearchInput" class="latihanSearchInput" value="${escapeAttr(biasaSearchQuery)}" placeholder="Cari soal atau kata kunci…" aria-label="Cari soal">
        <div class="latihanJumpGroup">
          <input type="number" id="latihanJumpInput" class="latihanJumpInput" min="1" max="${allQ.length}" placeholder="No." aria-label="Lompat ke nomor soal">
          <button type="button" id="latihanJumpBtn" class="latihanJumpBtn">Lompat</button>
          ${unansweredCount > 0 ? `<button type="button" id="latihanNextUnansweredBtn" class="latihanJumpBtn jumpNextBtn" title="Lompat ke soal belum terjawab pertama">Lanjut (${unansweredCount})</button>` : ""}
          ${(biasaStatusFilter === "wrong" || biasaStatusFilter === "bookmarked") && filteredQ.length > 0 ? `<button type="button" id="exportBiasaDocxBtn" class="latihanJumpBtn" title="Ekspor soal ke Word (.docx)">${svgIcon("document")} .docx</button>` : ""}
          ${biasaStatusFilter === "wrong" && filteredQ.length > 0 ? `<button type="button" id="resetWrongBiasaBtn" class="latihanJumpBtn" title="Hapus jawaban salah agar bisa dikerjakan ulang">${svgIcon("reset")} Ulangi Salah</button>` : ""}
        </div>
      </div>`;
  }

  if (filteredQ.length === 0) {
    html += `<div class="empty">Tidak ada soal pada kategori ini.<br><button type="button" class="latihanJumpBtn" id="resetBiasaFilterBtn" style="margin-top:10px;">Tampilkan semua soal</button></div>`;
    return html;
  }

  html += `<div class="qList">`;
  let deckShown = false;
  visible.forEach((q) => {
    if (q.isBroken) {
      if (!deckShown) { html += renderBrokenDeck(allQ.filter(x => x.isBroken)); deckShown = true; }
    } else {
      const qNum = qIndexMap.get(q) || 1;
      if (q.isIsian) {
        html += renderIsianCard(q, qNum, biasaAnswersMap[q.id]);
      } else {
        html += renderQuestionCard(q, qNum, biasaAnswersMap[q.id], true);
      }
    }
  });
  html += `</div>`;

  if (hasMore) {
    html += `<button class="loadMoreBtn" id="loadMoreBtn">${svgIcon("chevron-right")} Lebih banyak (${Math.min(LOAD_BATCH, remaining)})</button>`;
  }

  return html;
}
