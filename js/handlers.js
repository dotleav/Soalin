// ── Mode Latihan: hitung daftar soal aktif (shuffle) ─────────────────────
function computeBiasaAll() {
  const key = "__shuffle";
  if (!biasaShuffleOn) {
    delete shuffleOrderCache[key];
    return allQuestions;
  }
  const cached = shuffleOrderCache[key];
  const baseIds = new Set(allQuestions.map(q => q.id));
  if (cached && cached.length === allQuestions.length && cached.every(q => baseIds.has(q.id))) return cached;
  const shuffled = shuffleArray(allQuestions);
  shuffleOrderCache[key] = shuffled;
  return shuffled;
}

// ── Mode Latihan: handlers ───────────────────────────────────────────────
function handleResetBiasa() {
  clearBiasa();
  biasaAnswersMap = {};
  biasaStatusFilter = "all";
  biasaVisibleCount = LOAD_BATCH;
  shuffleOrderCache = {};
  if (typeof eliminatedOpts !== "undefined") eliminatedOpts.clear();
  render();
}
function handleBiasaShuffleToggle() {
  biasaShuffleOn = !biasaShuffleOn;
  biasaVisibleCount = LOAD_BATCH;
  saveBiasa();
  render();
}
function handleBiasaLoadMore() {
  const allQ = computeBiasaAll();
  biasaVisibleCount = Math.min(biasaVisibleCount + LOAD_BATCH, allQ.length);
  render();
}
function refreshBiasaFilterBar() {
  if (typeof renderBiasaFilterBarHtml !== "function" || typeof computeBiasaAll !== "function") return;
  const barHtml = renderBiasaFilterBarHtml(computeBiasaAll()).trim();
  const curBar = app.querySelector(".typeFilterBar");
  if (barHtml) {
    const barTmp = document.createElement("div");
    barTmp.innerHTML = barHtml;
    const nextBar = barTmp.firstElementChild;
    if (nextBar) {
      if (curBar) curBar.replaceWith(nextBar);
      else {
        const anchor = app.querySelector(".doneBanner") || app.querySelector(".progressCard");
        if (anchor) anchor.after(nextBar);
      }
      if (typeof attachBiasaFilterHandlers === "function") attachBiasaFilterHandlers(nextBar);
    }
  } else if (curBar) {
    curBar.remove();
  }
}

function toggleBiasaBookmark(qId) {
  if (!qId) return;
  if (!Array.isArray(biasaBookmarks)) biasaBookmarks = [];
  const idx = biasaBookmarks.indexOf(qId);
  if (idx >= 0) biasaBookmarks.splice(idx, 1);
  else biasaBookmarks.push(qId);
  saveBiasa();
  if (biasaStatusFilter === "bookmarked") {
    render();
    return;
  }
  const btn = app.querySelector(`.qBookmarkBtn[data-bookmark-qid="${CSS.escape(qId)}"]`);
  if (btn) {
    const marked = biasaBookmarks.includes(qId);
    btn.classList.toggle("active", marked);
    btn.setAttribute("aria-pressed", String(marked));
    btn.title = marked ? "Hapus tanda soal" : "Tandai soal susah";
    const lbl = btn.querySelector("span");
    if (lbl) lbl.textContent = marked ? "Ditandai" : "Tandai";
  }
  refreshBiasaFilterBar();
}

function handleAnswerBiasa(qId, letter) {
  if (biasaAnswersMap[qId] !== undefined && biasaAnswersMap[qId] !== null) return;
  const q = allQuestions.find(x => x.id === qId);
  biasaAnswersMap[qId] = letter;
  if (typeof clearOptEliminated === "function") clearOptEliminated(qId);
  saveBiasa();
  if (typeof recordStudyAnswer === "function") recordStudyAnswer(1);
  playSound(!!q && letter === q.answer);

  // Partial DOM update: perbarui kartu yang dijawab + tracker tanpa mengganti seluruh app.innerHTML
  const cardEl = app.querySelector(`.qCard[data-qid="${CSS.escape(qId)}"]`);
  if (cardEl && q) {
    const qNumEl = cardEl.querySelector(".qNum");
    const qNum = qNumEl ? parseInt(qNumEl.textContent, 10) || 1 : 1;
    const tmp = document.createElement("div");
    tmp.innerHTML = renderQuestionCard(q, qNum, letter, true).trim();
    const newCard = tmp.firstElementChild;
    if (newCard) {
      cardEl.replaceWith(newCard);
      let totalQ = 0, answeredCount = 0, correctCount = 0;
      for (let i = 0; i < allQuestions.length; i++) {
        const x = allQuestions[i];
        if (x.isBroken || x.isIsian) continue;
        totalQ++;
        const a = biasaAnswersMap[x.id];
        if (a !== undefined && a !== null) {
          answeredCount++;
          if (a === x.answer) correctCount++;
        }
      }
      const trackerCount = app.querySelector(".tracker .count");
      const trackerSub = app.querySelector(".tracker .sub");
      if (trackerCount) trackerCount.textContent = `${answeredCount}/${totalQ}`;
      if (trackerSub) trackerSub.innerHTML = `<span class="ok">${correctCount}</span>/<span class="bad">${answeredCount - correctCount}</span>`;
      const fill = app.querySelector(".progressFill");
      if (fill && totalQ > 0) fill.style.width = `${Math.round((answeredCount / totalQ) * 100)}%`;
      refreshBiasaFilterBar();
      if (answeredCount === totalQ && totalQ > 0) render();
      return;
    }
  }
  render();
}
// Soal isian tidak dinilai benar/salah lewat pencocokan teks — jawaban apa pun
// dianggap benar (audio + badge "benar"), lalu kartu mereveal kunci jawaban.
// Sekali terjawab, tidak bisa diedit (kecuali Reset).
function handleAnswerIsian(qId, text) {
  if (biasaAnswersMap[qId] !== undefined && biasaAnswersMap[qId] !== null) return;
  const trimmed = (text || "").trim();
  if (!trimmed) return;
  biasaAnswersMap[qId] = trimmed;
  saveBiasa();
  if (typeof recordStudyAnswer === "function") recordStudyAnswer(1);
  const q = allQuestions.find((x) => x.id === qId) || null;
  const isOk = typeof isIsianAnswerCorrect === "function" ? isIsianAnswerCorrect(q) : true;
  playSound(isOk);
  render();
}

// ── Mode Tentamen: handlers ──────────────────────────────────────────────
let _wakeLock = null;
async function acquireWakeLock() {
  try {
    if (navigator.wakeLock && !_wakeLock) {
      _wakeLock = await navigator.wakeLock.request("screen");
      _wakeLock.addEventListener("release", () => { _wakeLock = null; });
    }
  } catch { /* tidak didukung / tab background */ }
}
function releaseWakeLock() {
  if (_wakeLock) { _wakeLock.release().catch(() => {}); _wakeLock = null; }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && quizMode === "tentamen" && tentamenState === "running") {
    acquireWakeLock();
  }
});

function stopTentamenTimerLoop() {
  tentamenReviewIdx = null;
  tentamenReviewListOpen = false;
  releaseWakeLock();
  if (tentamenTimerHandle) { clearInterval(tentamenTimerHandle); tentamenTimerHandle = null; }
  if (tentamenAdvanceHandle) { clearTimeout(tentamenAdvanceHandle); tentamenAdvanceHandle = null; }
}
function startTentamenTimerLoop() {
  stopTentamenTimerLoop();
  tentamenTimerHandle = setInterval(() => {
    if (quizMode !== "tentamen" || tentamenState !== "running" || qPhase !== "answering") return;
    if (tentamenDifficulty === "bekicot") return; // no timer
    if (timeLeft <= 1) {
      timeLeft = 0;
      tentamenAnswers[currentIdx] = "skipped";
      qPhase = "answered_timeout";
      render();
      tentamenAdvanceHandle = setTimeout(advanceOrFinish, 1800);
    } else {
      timeLeft -= 1;
      updateTimerDOM();
    }
  }, 1000);
}

// ── Update tampilan timer secara langsung (tanpa render ulang seluruh halaman) ──
// Ini mencegah "blink" karena kartu soal & animasi ikut dibuat ulang tiap detik.
function updateTimerDOM() {
  const cfg = DIFFICULTY_CONFIG[tentamenDifficulty];
  const maxTime = cfg.timerSeconds || 1;
  const isUrgent = timeLeft <= 10 && tentamenDifficulty !== "bekicot";
  const timerPct = (timeLeft / maxTime) * 100;
  const timerNumEl = document.getElementById("timerNum");
  const timerFillEl = document.getElementById("timerFill");
  const timerCardEl = document.getElementById("timerCard");
  const timerLabelEl = document.getElementById("timerLabel");
  if (!timerNumEl || !timerFillEl || !timerCardEl) return;

  timerNumEl.textContent = String(timeLeft).padStart(2, "0");
  timerNumEl.style.color = isUrgent ? "var(--wrong-strong)" : cfg.color;
  timerNumEl.classList.toggle("pulse", isUrgent);

  timerFillEl.style.width = timerPct + "%";
  timerFillEl.style.background = isUrgent ? "var(--wrong-strong)" : cfg.color;

  timerCardEl.classList.toggle("urgent", isUrgent);
  if (timerLabelEl) timerLabelEl.classList.toggle("urgent", isUrgent);
}
function handleStartTentamen() {
  // Soal rusak (isBroken) tidak dimasukkan ke Mode Tentamen (tidak punya konten yang valid).
  // Soal isian (isIsian) ikut disertakan — dinilai self-graded, lihat handleAnswerTentamenIsian().
  const bmSet = new Set(Array.isArray(biasaBookmarks) ? biasaBookmarks : []);
  let quizzable = allQuestions.filter(q => !q.isBroken);
  if (tentamenBookmarkedOnly) {
    const markedQs = quizzable.filter(q => bmSet.has(q.id));
    if (markedQs.length) quizzable = markedQs;
  }
  tentamenResultFilter = "all";
  const qs = tentamenShuffleOn ? shuffleArray(quizzable) : quizzable;
  if (!qs.length) return;
  if (cbtActive()) { cbtStartSession(qs); return; }
  tentamenQuestions = qs;
  tentamenAnswers = new Array(qs.length).fill(null);
  currentIdx = 0;
  timeLeft = DIFFICULTY_CONFIG[tentamenDifficulty].timerSeconds;
  qPhase = "answering";
  tentamenStartedAt = Date.now();
  lastExamElapsedSec = 0;
  if (typeof eliminatedOpts !== "undefined") eliminatedOpts.clear();
  tentamenState = "running";
  render();
  acquireWakeLock();
  startTentamenTimerLoop();
}
function handleResetWrongBiasa() {
  let changed = false;
  allQuestions.forEach(q => {
    if (!q.isBroken && !q.isIsian) {
      const a = biasaAnswersMap[q.id];
      if (a !== undefined && a !== null && a !== q.answer) {
        delete biasaAnswersMap[q.id];
        changed = true;
      }
    }
  });
  if (!changed) return;
  biasaStatusFilter = "unanswered";
  saveBiasa();
  render();
}
function saveQuestionNote(qId, text) {
  if (!qId) return;
  if (!biasaNotes || typeof biasaNotes !== "object") biasaNotes = {};
  const trimmed = (text || "").trim();
  if (trimmed) biasaNotes[qId] = trimmed;
  else delete biasaNotes[qId];
  openNoteQid = null;
  saveBiasa();
  render();
}

function handleResetTentamen() {
  tentamenState = "setup";
  tentamenResultFilter = "all";
  tentamenQuestions = [];
  tentamenAnswers = [];
  stopTentamenTimerLoop();
  render();
}
function handleAnswerTentamen(letter) {
  if (tentamenReviewIdx !== null) return; // sedang meninjau soal lama: jawaban soal berjalan tidak boleh berubah
  if (tentamenAnswers[currentIdx] !== null && tentamenAnswers[currentIdx] !== undefined) return;
  const q = tentamenQuestions[currentIdx];
  tentamenAnswers[currentIdx] = letter;
  if (typeof recordStudyAnswer === "function") recordStudyAnswer(1);
  playSound(letter === q.answer);
  qPhase = "answered_manual";
  render();
}
// Soal isian di Tentamen — sama seperti Mode Latihan: dinilai self-graded,
// jawaban apa pun yang terisi dihitung benar begitu dikirim (lihat renderTentamenResults).
function handleAnswerTentamenIsian(text) {
  if (tentamenReviewIdx !== null) return;
  if (tentamenAnswers[currentIdx] !== null && tentamenAnswers[currentIdx] !== undefined) return;
  const trimmed = (text || "").trim();
  if (!trimmed) return;
  tentamenAnswers[currentIdx] = trimmed;
  if (typeof recordStudyAnswer === "function") recordStudyAnswer(1);
  const q = tentamenQuestions[currentIdx];
  const isOk = typeof isIsianAnswerCorrect === "function" ? isIsianAnswerCorrect(q) : true;
  playSound(isOk);
  qPhase = "answered_manual";
  render();
}
function advanceOrFinish() {
  tentamenReviewIdx = null;
  tentamenReviewListOpen = false;
  if (tentamenAdvanceHandle) { clearTimeout(tentamenAdvanceHandle); tentamenAdvanceHandle = null; }
  if (currentIdx >= tentamenQuestions.length - 1) {
    lastExamElapsedSec = tentamenStartedAt ? Math.max(1, Math.round((Date.now() - tentamenStartedAt) / 1000)) : 0;
    tentamenState = "finished";
    stopTentamenTimerLoop();
    if (typeof recordTentamenScore === "function" && tentamenQuestions.length) {
      const finCorrect = tentamenAnswers.filter((a, i) => typeof a === "string" && a !== "skipped" && (tentamenQuestions[i]?.isIsian ? (typeof isIsianAnswerCorrect === "function" ? isIsianAnswerCorrect(tentamenQuestions[i]) : true) : a === tentamenQuestions[i]?.answer)).length;
      const finPct = Math.round((finCorrect / tentamenQuestions.length) * 100);
      const modeLbl = (DIFFICULTY_CONFIG[tentamenDifficulty] && DIFFICULTY_CONFIG[tentamenDifficulty].label) || tentamenDifficulty;
      recordTentamenScore(finPct, finCorrect, tentamenQuestions.length, modeLbl, lastExamElapsedSec);
    }
  } else {
    currentIdx += 1;
    timeLeft = DIFFICULTY_CONFIG[tentamenDifficulty].timerSeconds;
    qPhase = "answering";
  }
  render();
}

// ── Mode switch ───────────────────────────────────────────────────────────
function handleModeChange(m) {
  if (m === quizMode) return;
  quizMode = m;
  if (m === "tentamen") {
    tentamenState = "setup";
    tentamenQuestions = [];
    tentamenAnswers = [];
  }
  stopTentamenTimerLoop();
  render();
}

// ── Klik opsi jawaban (delegasi, dipakai Latihan & Tentamen) ─────────────
function onOptionClick(qid, letter, btnEl) {
  // Simpen elemen tombol yang BENERAN diklik, bukan cuma huruf-nya. Di Mode
  // Latihan banyak soal tampil sekaligus di satu halaman — kalau targeting
  // sword cuma nyari ".option[data-letter=...]" lewat huruf doang, itu bakal
  // ketemu tombol pertama yang cocok di SELURUH halaman (bisa punya soal
  // lain / yang udah kescroll lewat), jadi sword-nya kayak nusuk ke tempat
  // yang gak keliatan / gak nongol sama sekali di Mode Latihan.
  if (theme === "p5") { window.p5LastOptionEl = btnEl || null; window.p5LastQid = qid; window.p5LastLetter = letter; }
  if (quizMode === "biasa") {
    handleAnswerBiasa(qid, letter);
  } else if (cbtActive() && tentamenState === "running") {
    handleCbtAnswer(letter);
  } else if (quizMode === "tentamen" && tentamenState === "running" && qPhase === "answering") {
    handleAnswerTentamen(letter);
  }
}

// ── Submit jawaban isian (delegasi, dipakai Latihan & Tentamen) ──────────
async function onIsianSubmit(qid, text) {
  const q = allQuestions.find((x) => x.id === qid);
  if (!(text || "").trim() || isianBusyIds.has(qid)) return;
  const useAi = typeof isAiGradedIsian === "function" ? isAiGradedIsian(q) : !!(q && q.aiGrade);
  if (useAi) {
    isianBusyIds.add(qid); render();
    let v = null;
    try { v = await gradeIsian(q, text.trim()); }
    catch (e) { alert(`Penilaian AI gagal: ${e.message}\nCoba kirim lagi.`); }
    isianBusyIds.delete(qid);
    if (!v) { render(); return; }
    setIsianVerdict(qid, v);
  }
  if (quizMode === "biasa") {
    handleAnswerIsian(qid, text);
  } else if (quizMode === "tentamen" && tentamenState === "running" && qPhase === "answering") {
    handleAnswerTentamenIsian(text);
  }
}

// ── beforeunload — hanya warning saat tentamen sedang berjalan ───────────
window.addEventListener("beforeunload", (e) => {
  if (quizMode === "tentamen" && tentamenState === "running") {
    e.preventDefault();
    e.returnValue = "";
  }
});

// ── Tentamen: tinjau soal sebelumnya (delegasi klik) ─────────────────────
document.addEventListener("click", (e) => {
  const t = e.target.closest ? e.target.closest("#tentamenReviewToggle, #tentamenResumeBtn, [data-review-idx]") : null;
  if (!t || quizMode !== "tentamen" || tentamenState !== "running") return;
  if (t.id === "tentamenReviewToggle") {
    tentamenReviewListOpen = !tentamenReviewListOpen;
  } else if (t.id === "tentamenResumeBtn") {
    tentamenReviewIdx = null;
  } else {
    tentamenReviewIdx = Number(t.dataset.reviewIdx);
    tentamenReviewListOpen = false;
  }
  render();
});

async function exportBiasaDocx(kind) {
  if (typeof buildDocx !== "function" || typeof computeBiasaAll !== "function") return;
  const allQ = computeBiasaAll();
  const bmSet = new Set(Array.isArray(biasaBookmarks) ? biasaBookmarks : []);
  const list = allQ.filter(q => {
    if (q.isBroken) return false;
    if (kind === "bookmarked") return bmSet.has(q.id);
    if (kind === "wrong") {
      return !q.isIsian && biasaAnswersMap[q.id] !== undefined && biasaAnswersMap[q.id] !== null && biasaAnswersMap[q.id] !== q.answer;
    }
    return false;
  });
  if (!list.length) return;
  const label = kind === "bookmarked" ? "Ditandai" : "Salah";
  const pkgTitle = (activePackage && activePackage.title) ? activePackage.title : "Soalin";
  const blocks = [{ type: "p", text: `${pkgTitle} — Soal ${label} (${list.length} soal)`, bold: true }, { type: "p", text: "" }];
  list.forEach((q, idx) => {
    blocks.push({ type: "p", text: `${idx + 1}. ${q.question || ""}`, bold: true });
    if (!q.isIsian && q.options) {
      Object.entries(q.options).forEach(([letter, text]) => {
        blocks.push({ type: "p", text: `${letter}. ${text || ""}` });
      });
    }
    if (q.answer) blocks.push({ type: "p", text: `Kunci: ${q.answer}` });
    if (q.explanation) blocks.push({ type: "p", text: `Penjelasan: ${q.explanation}` });
    if (typeof biasaNotes === "object" && biasaNotes[q.id]) blocks.push({ type: "p", text: `Catatan: ${biasaNotes[q.id]}` });
    blocks.push({ type: "p", text: "" });
  });
  const blob = await buildDocx(blocks);
  const slug = pkgTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "soalin";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${slug}-${label.toLowerCase()}.docx`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
