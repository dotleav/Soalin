// ── Render: header + mode bar + filter bar ────────────────────────────────
function renderHeaderZone(tabBarHtml = "") {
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
  const pomoDefault = typeof pomoDefaultSec === "function" ? pomoDefaultSec() : (pomoIsBreak ? 300 : 1500);
  const pomoStarted = typeof pomoActive !== "undefined" && (pomoRunning || (typeof pomoLeftSec !== "undefined" && typeof pomoPhase !== "undefined" && pomoLeftSec !== pomoDefault));
  const pomoTimeStr = typeof pomoFmt === "function" ? pomoFmt(pomoLeftSec) : "25:00";
  const pomoPhaseTxt = pomoIsBreak ? "Istirahat" : "Fokus";
  const pomoIcon = pomoIsBreak ? "hdr-fokus-break" : (pomoRunning ? "hdr-fokus-active" : "hdr-fokus");
  const pomoTip = `${pomoPhaseTxt} (${pomoTimeStr})${pomoRunning ? " · klik jeda" : " · klik mulai"}`;
  const toneOn = !isMuted;
  const toneTip = toneOn ? "Answertone (ON)" : "Answertone (OFF)";
  const hasActiveMoreOpt = pomoRunning || toneOn || (showFilterBar && (activeShuffle || optShufOn));
  const cState = typeof headerCollapseState === "number" ? headerCollapseState : (headerHidden ? 1 : 0);
  const floatHideIcon = cState === 1 ? "hdr-hide-tab" : "hdr-show";
  const floatHideTip = cState === 1 ? "Sembunyikan tab" : "Tampilkan header & tab";

  const collapsedPill = miniTracker;
  return `
    <a href="#mainContent" class="skipLink">Langsung ke soal</a>
    <div class="headerZone${cState === 2 ? " isAllHidden" : ""}">
      ${tabBarHtml}
      ${cState > 0 ? "" : `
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
        <div class="modeBarInner" role="toolbar" aria-label="Header kuis">
          <div class="hBarCluster">
            <button type="button" class="hBarBtn tipLeft menuTriggerBtn" id="drawerOpenBtn" data-tip="Menu" data-tip-pos="bottom" aria-label="Menu">${svgIcon("hdr-menu")}</button>
            <button type="button" class="hBarBtn hideToggleBtn" id="hideHeaderBtn" data-tip="Klik: sembunyikan header · Tahan: sembunyikan semua" data-tip-pos="bottom" aria-label="Sembunyikan header (tahan untuk sembunyikan header dan tab)">${svgIcon("hdr-hide")}</button>
            <button type="button" class="hBarBtn kbdHelpBtn" id="kbdHelpBtn" data-tip="Pintasan Keyboard (?)" data-tip-pos="bottom" aria-label="Pintasan Keyboard">${svgIcon("hdr-kbd")}</button>
            <span class="hBarSep" aria-hidden="true"></span>
            <button type="button" class="hBarBtn pillBtn${quizMode === "biasa" ? " active" : ""}" data-mode="biasa" data-tip="Latihan" data-tip-pos="bottom" aria-label="Latihan" aria-pressed="${quizMode === "biasa"}">${svgIcon("hdr-latihan")}</button>
            <button type="button" class="hBarBtn pillBtn${quizMode === "tentamen" ? " active isExam" : ""}" data-mode="tentamen" data-tip="Mode Ujian" data-tip-pos="bottom" aria-label="Mode Ujian" aria-pressed="${quizMode === "tentamen"}">${svgIcon("hdr-ujian")}</button>
            <span class="hBarSep modeBarDesktopTool" aria-hidden="true"></span>
            <button type="button" class="hBarBtn modeBarDesktopTool${pomoRunning ? (pomoIsBreak ? " isBreak hasDot" : " active hasDot") : ""}${pomoStarted ? " pomoStarted" : ""}" id="pomoBtn" data-phase="${pomoIsBreak ? "break" : "focus"}" data-tip="${pomoTip}" data-tip-pos="bottom" aria-label="${pomoTip}">${svgIcon(pomoIcon)}<span class="hBarDot" aria-hidden="true"></span></button>
            <button type="button" class="hBarBtn muteBtn modeBarDesktopTool${toneOn ? " active on hasDot" : ""}" id="muteBtn" aria-pressed="${toneOn}" data-tip="${toneTip}" data-tip-pos="bottom" aria-label="${toneTip}">${svgIcon(toneOn ? "hdr-tone-on" : "hdr-tone-off")}<span class="hBarDot" aria-hidden="true"></span></button>
            ${showFilterBar ? `<button type="button" class="hBarBtn shuffleBtn modeBarDesktopTool${activeShuffle ? " active hasDot" : ""}" id="shuffleBtn" aria-pressed="${activeShuffle}" data-tip="Acak urutan Soal (${activeShuffle ? "ON" : "OFF"})" data-tip-pos="bottom" aria-label="Acak urutan Soal">${svgIcon("hdr-shuffle-q")}<span class="hBarDot" aria-hidden="true"></span></button><button type="button" class="hBarBtn shuffleBtn modeBarDesktopTool${optShufOn ? " active hasDot" : ""}" id="optShuffleBtn" aria-pressed="${optShufOn}" data-tip="Acak Urutan opsi (${optShufOn ? "ON" : "OFF"})" data-tip-pos="bottom" aria-label="Acak Urutan opsi">${svgIcon("hdr-shuffle-opt")}<span class="hBarDot" aria-hidden="true"></span></button>` : ""}
            ${showReset ? `<button type="button" class="hBarBtn resetBtn tipRight isDanger modeBarDesktopTool" id="resetBtn" data-tip="Reset Progress" data-tip-pos="bottom" aria-label="Reset Progress">${svgIcon("hdr-reset")}</button>` : ""}
          </div>
          <button type="button" class="hBarBtn tipRight quizMoreBtn${hasActiveMoreOpt ? " hasActive hasDot" : ""}${typeof quizMoreOpen !== "undefined" && quizMoreOpen ? " open active" : ""}" id="quizMoreBtn" data-tip="Opsi" data-tip-pos="bottom" aria-expanded="${typeof quizMoreOpen !== "undefined" && quizMoreOpen}" aria-controls="quizMoreMenu" aria-label="Opsi">${svgIcon("hdr-opsi")}<span class="hBarDot" aria-hidden="true"></span></button>
        </div>
        ${typeof quizMoreOpen !== "undefined" && quizMoreOpen ? `
        <div class="quizMorePopover${window._quizMoreFresh ? " is-fresh" : ""}" id="quizMoreMenu" role="menu" aria-label="Opsi">
          <button type="button" class="quizMoreItem${pomoRunning ? (pomoIsBreak ? " isBreak" : " active") : ""}" id="pomoMoreRow" role="menuitem" data-more-proxy="pomoBtn">
            <span class="quizMoreItemIcon">${svgIcon(pomoIcon)}</span>
            <span class="quizMoreItemText" id="pomoMoreText">${pomoPhaseTxt}</span>
            <span class="quizMoreState mono pomoTimeEdit" id="pomoMoreTime" role="button" tabindex="0" title="Klik untuk ubah durasi" aria-label="Ubah durasi ${pomoPhaseTxt.toLowerCase()} (${pomoTimeStr})">${pomoTimeStr}</span>
          </button>
          <button type="button" class="quizMoreItem" id="pomoMoreResetRow" role="menuitem" data-more-proxy="pomoResetBtn"${pomoStarted ? "" : " hidden"}>
            <span class="quizMoreItemIcon">${svgIcon("hdr-reset")}</span>
            <span class="quizMoreItemText">Reset Fokus</span>
          </button>
          <button type="button" class="quizMoreItem${toneOn ? " active" : ""}" role="menuitemcheckbox" aria-checked="${toneOn}" data-more-proxy="muteBtn">
            <span class="quizMoreItemIcon">${svgIcon(toneOn ? "hdr-tone-on" : "hdr-tone-off")}</span>
            <span class="quizMoreItemText">Answertone</span>
            <span class="quizMoreState">${toneOn ? "ON" : "OFF"}</span>
          </button>
          ${showFilterBar ? `
          <button type="button" class="quizMoreItem${activeShuffle ? " active" : ""}" role="menuitemcheckbox" aria-checked="${activeShuffle}" data-more-proxy="shuffleBtn">
            <span class="quizMoreItemIcon">${svgIcon("hdr-shuffle-q")}</span>
            <span class="quizMoreItemText">Acak urutan Soal</span>
            <span class="quizMoreState">${activeShuffle ? "ON" : "OFF"}</span>
          </button>
          <button type="button" class="quizMoreItem${optShufOn ? " active" : ""}" role="menuitemcheckbox" aria-checked="${optShufOn}" data-more-proxy="optShuffleBtn">
            <span class="quizMoreItemIcon">${svgIcon("hdr-shuffle-opt")}</span>
            <span class="quizMoreItemText">Acak Urutan opsi</span>
            <span class="quizMoreState">${optShufOn ? "ON" : "OFF"}</span>
          </button>` : ""}
          ${showReset ? `
          <div class="quizMoreSep"></div>
          <button type="button" class="quizMoreItem danger" role="menuitem" id="quizMoreResetBtn">
            <span class="quizMoreItemIcon">${svgIcon("hdr-reset")}</span>
            <span class="quizMoreItemText">Reset Progress</span>
          </button>` : ""}
        </div>` : ""}
      </div>`}

      ${cState > 0 ? `
      <div class="collapsedToggleWrap">
        <button type="button" class="hBarBtn tipLeft hideToggleBtn" id="hideHeaderBtn" data-tip="${floatHideTip}" data-tip-pos="bottom" aria-label="${floatHideTip}">${svgIcon(floatHideIcon)}</button>
        <button type="button" class="collapsedFocusPill${pomoRunning ? (pomoIsBreak ? " isBreak" : " active") : ""}" id="pomoFloatBtn" data-tip="${pomoTip}" data-tip-pos="bottom" aria-label="${pomoTip}">${svgIcon(pomoIcon)}<span class="mono" id="pomoFloatTime">${pomoTimeStr}</span></button>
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
