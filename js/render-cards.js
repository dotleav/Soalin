// ── State: soal rusak yang sudah di-tap (revealed) ────────────────────────
const brokenRevealed = new Set(); // Set of q.id that have been tapped open

// ── Render: flashcard soal rusak (1 kartu per layar, tap → penjelasan terbuka) ──
let brokenIdx = 0;
function renderBrokenDeck(list) {
  const n = list.length;
  brokenIdx = Math.min(Math.max(brokenIdx, 0), n - 1);
  const q = list[brokenIdx];
  const open = brokenRevealed.has(q.id);
  const qImgs = q.questionImages || [], eImgs = q.explanationImages || [];
  const hasExp = !!q.explanation || eImgs.length > 0;

  const revealHtml = open ? `
    <div class="brokenReveal">
      <div class="tag">${svgIcon("bulb")} Penjelasan</div>
      ${q.explanation ? `<p class="brokenExp">${escapeHtml(q.explanation)}</p>` : ""}
      ${eImgs.map(src => cardImageHtml(src, "exImg", "gambar penjelasan")).join("")}
      ${hasExp ? "" : `<p class="noImg">(belum ada penjelasan di dokumen ini)</p>`}
    </div>` : "";

  return `
    <div class="brokenDeck">
      <div class="brokenCard" data-broken-id="${escapeAttr(q.id)}" role="button" tabindex="0" aria-expanded="${open}" aria-label="Soal rusak ${brokenIdx + 1} dari ${n}, ketuk untuk ${open ? "menutup" : "melihat"} penjelasan">
        <div class="brokenMeta">
          <span class="brokenBadge">${svgIcon("warning")} Soal Rusak</span>
          <span class="tapHint">${open ? svgIcon("chevron-up") + " Tap lagi untuk tutup" : svgIcon("chevron-down") + " Tap untuk lihat penjelasan"}</span>
          <span class="brokenCount">${brokenIdx + 1} / ${n}</span>
        </div>
        <p class="brokenQ">${escapeHtml(q.question)}</p>
        ${qImgs.map(src => cardImageHtml(src, "exImg", "gambar soal")).join("")}
        ${revealHtml}
      </div>
      <div class="brokenNav">
        <button data-broken-nav="-1" aria-label="Soal rusak sebelumnya" ${brokenIdx === 0 ? "disabled" : ""}>${svgIcon("chevron-left")} Sebelumnya</button>
        <button data-broken-nav="1" aria-label="Soal rusak berikutnya" ${brokenIdx === n - 1 ? "disabled" : ""}>Berikutnya ${svgIcon("chevron-right")}</button>
      </div>
    </div>
  `;
}

function qBookmarkBtnHtml(qId) {
  if (typeof quizMode === "undefined" || quizMode !== "biasa") return "";
  const marked = Array.isArray(biasaBookmarks) && biasaBookmarks.includes(qId);
  const hasNote = typeof biasaNotes !== "undefined" && !!(biasaNotes[qId] || "").trim();
  const noteOpen = typeof openNoteQid !== "undefined" && openNoteQid === qId;
  return `<span class="qCardActions">
    <button type="button" class="qNoteBtn${hasNote || noteOpen ? " active" : ""}" data-note-qid="${escapeAttr(qId)}" aria-expanded="${noteOpen}" title="${hasNote ? "Edit catatan soal" : "Tambah catatan pribadi"}">${svgIcon("pen")}<span>${hasNote ? "Catatan" : "Catat"}</span></button>
    <button type="button" class="qBookmarkBtn${marked ? " active" : ""}" data-bookmark-qid="${escapeAttr(qId)}" aria-pressed="${marked}" title="${marked ? "Hapus tanda soal" : "Tandai soal susah"}">${svgIcon("bookmark")}<span>${marked ? "Ditandai" : "Tandai"}</span></button>
  </span>`;
}
function qNoteBoxHtml(qId) {
  if (typeof quizMode === "undefined" || quizMode !== "biasa") return "";
  const note = (typeof biasaNotes !== "undefined" && biasaNotes[qId]) ? String(biasaNotes[qId]) : "";
  const isOpen = typeof openNoteQid !== "undefined" && openNoteQid === qId;
  if (isOpen) {
    return `<div class="qNoteBox" data-note-box="${escapeAttr(qId)}">
      <textarea class="qNoteInput" data-note-input="${escapeAttr(qId)}" rows="2" placeholder="Tulis catatan atau mnemonic pribadi…">${escapeHtml(note)}</textarea>
      <div class="qNoteActions">
        <button type="button" class="qNoteSaveBtn" data-note-save="${escapeAttr(qId)}">Simpan</button>
        ${note ? `<button type="button" class="qNoteDelBtn" data-note-del="${escapeAttr(qId)}">Hapus</button>` : ""}
        <button type="button" class="qNoteCancelBtn" data-note-cancel="${escapeAttr(qId)}">Tutup</button>
      </div>
    </div>`;
  }
  if (!note.trim()) return "";
  return `<div class="qNotePreview" role="button" tabindex="0" data-note-qid="${escapeAttr(qId)}" title="Ketuk untuk edit catatan"><strong>${svgIcon("pen")} Catatan:</strong> ${escapeHtml(note)}</div>`;
}

// ── Render: kartu soal isian (textarea → submit → reveal kunci) ──────────
// Dipakai di Mode Latihan & Mode Tentamen. answeredValue:
//   undefined/null/""  → belum dijawab, tampilkan input
//   "skipped"          → dilewati (waktu habis di Tentamen; tidak pernah terjadi di Latihan)
//   string lain        → jawaban yang dikirim user (self-graded, selalu dianggap benar)
function renderIsianCard(q, qNum, answeredValue) {
  const cardId = q.id || `__q_${qNum}`;
  const isSkipped = answeredValue === "skipped";
  const isAnswered = !isSkipped && answeredValue !== undefined && answeredValue !== null && answeredValue !== "";

  let bodyHtml;
  if (isSkipped) {
    bodyHtml = `
      <div class="isianReveal">
        <div class="skipNote">${svgIcon("skip")} Soal ini dilewati${cbtActive() ? " (belum dijawab)" : " (waktu habis)"}</div>
        <div class="explanation">
          <div class="tag">${svgIcon("key")} Kunci Jawaban</div>
          <p>${escapeHtml(q.answer || "(tidak ada kunci jawaban)")}</p>
        </div>
      </div>
    `;
  } else if (isAnswered) {
    bodyHtml = `
      <div class="isianReveal">
        <div class="isianYourAnswer">
          <div class="tag">${svgIcon("pen")} Jawaban kamu ${isianVerdictTag(q)}</div>
          <p>${escapeHtml(answeredValue)}</p>
        </div>
        <div class="explanation">
          <div class="tag">${svgIcon("key")} Kunci Jawaban</div>
          <p>${escapeHtml(q.answer || "(tidak ada kunci jawaban)")}</p>
        </div>
      </div>
    `;
  } else {
    bodyHtml = `
      ${isianBusyIds.has(q.id) ? `<div class="tapHint">${svgIcon("hourglass")} Menilai jawaban…</div>` : ""}
      <div class="isianInputRow">
        <textarea class="isianInput" data-qid="${escapeAttr(cardId)}" rows="2" placeholder="Ketik jawabanmu di sini…"></textarea>
        <button class="isianSubmitBtn" data-qid="${escapeAttr(cardId)}" title="Kirim jawaban" aria-label="Kirim jawaban">${svgIcon("chevron-right")}</button>
      </div>
    `;
  }

  return `
    <div class="qCard isianCard">
      <div class="qMeta">
        <span class="isianBadge">${svgIcon("pen")} Isian</span>
        ${(q.questionImages || []).length > 0 ? `<span class="imgBadge">${svgIcon("image")} Bergambar</span>` : ""}
        ${isAnswered ? `<span class="tapHint">${svgIcon("check")} Sudah dijawab</span>` : ""}
        ${qBookmarkBtnHtml(q.id)}
      </div>
      <p class="qText"><span class="qNum mono">${qNum}.</span>${escapeHtml(q.question)}</p>
      ${(q.questionImages || []).map(src => cardImageHtml(src, "qImg", "gambar soal")).join("")}
      ${bodyHtml}
      ${isAnswered ? srsBarHtml(q.id) : ""}
      ${qNoteBoxHtml(q.id)}
    </div>
  `;
}

// Gambar opsi (thumbnail berukuran wajar) + tombol 🔍. Tombol ini <span>, bukan <button>,
// karena letaknya di dalam <button class="option">. Klik-nya ditangkap js/img-zoom.js.
function zoomIconSvg() {
  return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15.6 15.6 20.5 20.5" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>`;
}
function optionImageHtml(src) {
  return `<span class="optImgWrap"><img class="optImg" src="${escapeAttr(src)}" alt="gambar opsi" loading="lazy" decoding="async"><span class="optZoom" role="button" tabindex="0" data-zoom-src="${escapeAttr(src)}" title="Perbesar" aria-label="Perbesar gambar">${zoomIconSvg()}</span></span>`;
}
function cardImageHtml(src, cls, alt) {
  return `<span class="cardImgWrap"><img class="${cls}" src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="lazy" decoding="async"><button type="button" class="optZoom cardImgZoom" data-zoom-src="${escapeAttr(src)}" title="Perbesar gambar" aria-label="Perbesar gambar">${zoomIconSvg()}</button></span>`;
}

// ── Render: kartu soal (dipakai di semua mode) ────────────────────────────
function srsBarHtml(qid) {
  if (typeof srsRate !== "function" || (typeof quizMode !== "undefined" && quizMode !== "biasa") || (typeof mpScreen !== "undefined" && mpScreen)) return "";
  const cur = typeof srsGet === "function" ? srsGet(qid) : null;
  const q = cur && cur.lastQuality;
  const nextInfo = cur ? ` · ulang ${srsNextLabel(cur.intervalMin)}` : "";
  return `
    <div class="srsBar">
      <span class="srsLbl">Ingat?${nextInfo}</span>
      <button type="button" class="srsBtn srsAgain${q === 1 ? " active" : ""}" data-srs-qid="${escapeAttr(qid)}" data-srs-q="1">Lagi</button>
      <button type="button" class="srsBtn srsHard${q === 3 ? " active" : ""}" data-srs-qid="${escapeAttr(qid)}" data-srs-q="3">Sulit</button>
      <button type="button" class="srsBtn srsEasy${q === 5 ? " active" : ""}" data-srs-qid="${escapeAttr(qid)}" data-srs-q="5">Mudah</button>
    </div>
  `;
}

function formatAiTextHtml(text) {
  const inlineFmt = (line) => {
    let out = escapeHtml(line);
    out = out.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/__(.+?)__/g, "<strong>$1</strong>");
    out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
    out = out.replace(/(^|[\s(>])\*([^*\n]+?)\*(?=[\s.,;:!?)<]|$)/g, "$1<em>$2</em>");
    return out;
  };
  const out = [];
  let mode = null;
  let para = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${para.join("<br>")}</p>`); para = []; } };
  const closeList = () => { if (mode) { out.push(`</${mode}>`); mode = null; } };

  for (const rawLine of String(text || "").replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (!line) { flushPara(); closeList(); continue; }
    const h = line.match(/^#{1,4}\s+(.+)$/);
    if (h) { flushPara(); closeList(); out.push(`<div class="aiMdH">${inlineFmt(h[1])}</div>`); continue; }
    const ul = line.match(/^(?:[-*]|\u2022)\s+(.+)$/);
    if (ul) {
      flushPara();
      if (mode !== "ul") { closeList(); out.push("<ul>"); mode = "ul"; }
      out.push(`<li>${inlineFmt(ul[1])}</li>`);
      continue;
    }
    const ol = line.match(/^\d+[.)]\s+(.+)$/);
    if (ol) {
      flushPara();
      if (mode !== "ol") { closeList(); out.push("<ol>"); mode = "ol"; }
      out.push(`<li>${inlineFmt(ol[1])}</li>`);
      continue;
    }
    closeList();
    para.push(inlineFmt(line));
  }
  flushPara();
  closeList();
  return out.join("");
}

function aiExplainBoxHtml(qid) {
  if ((typeof openAiChat !== "function" && typeof askAiExplain !== "function") || (typeof mpScreen !== "undefined" && mpScreen)) return "";
  const busy = typeof aiExplainBusy !== "undefined" && aiExplainBusy.has(qid);
  const key = typeof aiExplainKey === "function" ? aiExplainKey(qid) : qid;
  const err = (typeof aiExplainErrors !== "undefined" && aiExplainErrors[key]) || "";
  let thread = typeof aiExplainThreadOf === "function" ? aiExplainThreadOf(qid) : [];
  if (!thread.length && typeof aiExplainOf === "function") {
    const single = aiExplainOf(qid);
    if (single) thread = [{ role: "assistant", text: single }];
  }
  const isOpen = thread.length > 0 || (typeof aiChatOpen !== "undefined" && aiChatOpen.has(qid));
  const errHtml = err ? `<div class="aiChatErr">${escapeHtml(err)}</div>` : "";
  if (!isOpen) {
    return `
      <div class="aiExplainWrap">
        <button type="button" class="aiExplainBtn" data-ai-open="${escapeAttr(qid)}"${busy ? " disabled" : ""}>
          ${svgIcon("sparkle")} Tanya AI
        </button>
        ${errHtml}
      </div>
    `;
  }
  const suggestText = typeof AI_SUGGEST_EXPLAIN === "string" ? AI_SUGGEST_EXPLAIN : "Jelaskan pertanyaan ini";
  const suggestHtml = !thread.length && !busy
    ? `<div class="aiChatSuggest"><button type="button" class="aiChatSuggestBtn" data-ai-suggest="${escapeAttr(qid)}">${escapeHtml(suggestText)}</button></div>`
    : "";
  const msgsHtml = thread.map((m) => m.role === "user"
    ? `<div class="aiChatBubble user">${escapeHtml(m.text)}</div>`
    : `<div class="aiChatBubble assistant">${formatAiTextHtml(m.text)}</div>`
  ).join("");
  return `
    <div class="aiExplainWrap">
      <div class="aiExplainBox">
        <div class="tag">${svgIcon("sparkle")} Tanya AI</div>
        ${suggestHtml}
        <div class="aiChatMsgs" data-ai-msgs-qid="${escapeAttr(qid)}">
          ${msgsHtml}
          ${busy ? `<div class="aiChatTyping">Menjelaskan…</div>` : ""}
        </div>
        ${errHtml}
        <form class="aiChatForm" data-ai-chat-qid="${escapeAttr(qid)}">
          <input type="text" class="aiChatInput" placeholder="Tanya apa saja tentang soal ini…" autocomplete="off"${busy ? " disabled" : ""}>
          <button type="submit" class="aiChatSendBtn"${busy ? " disabled" : ""}>${busy ? "…" : "Kirim"}</button>
        </form>
      </div>
    </div>
  `;
}

function renderQuestionCard(q, qNum, chosen, revealAnswer, opts = {}) {
  const cardId = q.id || `__q_${qNum}`;
  const isAnswered = chosen !== undefined && chosen !== null;
  const showState = revealAnswer && isAnswered;
  const oExp = q.optionExplanations || {};
  const isLocked = !!(opts.lock || (isAnswered && !opts.free));
  const canStrike = !showState && !isLocked && (
    (typeof mpScreen !== "undefined" && !!mpScreen) ||
    typeof quizMode === "undefined" ||
    quizMode !== "tentamen" ||
    typeof tentamenState === "undefined" ||
    tentamenState === "running"
  );

  const optEntries = typeof getDisplayOptionEntries === "function" ? getDisplayOptionEntries(q) : Object.entries(q.options).map(([l, t]) => ({ origLetter: l, displayLetter: l, text: t }));
  const optionsHtml = optEntries.map(({ origLetter: letter, displayLetter, text }) => {
    let cls = "option";
    let letterCls = "letter";
    let icon = "";
    const locked = (opts.lock || (isAnswered && !opts.free)) ? " locked" : "";
    const imgSrc = (q.optionImages || {})[letter];
    if (imgSrc) cls += " hasImg";
    const struck = canStrike && typeof isOptEliminated === "function" && isOptEliminated(cardId, letter);
    if (struck) cls += " eliminated";

    if (!showState) {
      if (chosen === letter) cls += " selected";
    } else {
      if (letter === q.answer) {
        cls += " correct"; letterCls += " correct";
        if (chosen === letter) icon = `<span class="icon ok">${svgIcon("check")}</span>`;
      } else if (letter === chosen) {
        cls += " wrong"; letterCls += " wrong";
        icon = theme === "p5"
          ? `<span class="icon no"><img src="./images/theme/p5/icon-no.png" alt="salah" style="width:14px;height:14px;vertical-align:middle;"></span>`
          : `<span class="icon no">${svgIcon("close")}</span>`;
      } else {
        cls += " faded"; letterCls += " faded";
      }
    }

    // Penjelasan per opsi: hanya tampil setelah jawab, dan hanya kalau memang ada.
    let expTag = "";
    if (letter === q.answer) expTag = `<span class="optExpTag ok">${svgIcon("check")} Jawaban yang benar</span>`;
    else if (letter === chosen) expTag = `<span class="optExpTag no">${svgIcon("close")} Kurang tepat</span>`;
    const expHtml = (showState && oExp[letter]) ? `<span class="optExp">${expTag}${escapeHtml(oExp[letter])}</span>` : "";

    return `
      <div class="optRow${struck ? " eliminated" : ""}">
        <div class="optSwipeBg" aria-hidden="true">${svgIcon("close")}</div>
        <button type="button" class="${cls}${locked}" data-qid="${escapeAttr(cardId)}" data-letter="${escapeAttr(letter)}" ${opts.optAttrs || ""}>
          <span class="${letterCls}" data-letter="${displayLetter}">${(window._dkOn() && (window._dkImgFor || window._dkImg)) ? `<img class="doksli-letter-img" src="${window._dkImgFor ? window._dkImgFor(cardId + ':' + letter) : window._dkImg()}" loading="lazy" decoding="async" aria-hidden="true">` : displayLetter}</span>
          <span class="optBody">
            ${imgSrc ? optionImageHtml(imgSrc) : ""}
            ${text ? `<span class="optText">${escapeHtml(text)}</span>` : ""}
            ${expHtml}
          </span>
          ${icon}
        </button>
      </div>
    `;
  }).join("");

  const skipNoteHtml = (showState && chosen === "skipped")
    ? `<div class="skipNote">${svgIcon("skip")} Soal ini dilewati${cbtActive() ? " (belum dijawab)" : " (waktu habis)"}</div>`
    : "";

  // Card Penjelasan: tulisan & gambar manual tampil dulu; halaman PDF muncul setelah klik tombol Show.
  const expImgs = q.explanationImages || [];
  const pdfImgs = q.pdfExplanationImages || [];
  const hasExpImgs = expImgs.length > 0;
  const hasPdfImgs = pdfImgs.length > 0;
  const pdfOpen = hasPdfImgs && typeof pdfMateriOpen !== "undefined" && pdfMateriOpen.has(cardId);
  const pdfLabel = (q.pdfSourceNames && q.pdfSourceNames.length === 1) ? q.pdfSourceNames[0] : "Materi.pdf";
  const pdfToggleHtml = hasPdfImgs ? `
    <div class="pdfToggleWrap">
      <button type="button" class="pdfToggleBtn" data-pdf-toggle="${escapeAttr(cardId)}" aria-expanded="${pdfOpen}">
        ${svgIcon("document")} ${pdfOpen ? `Hide ${escapeHtml(pdfLabel)}` : `Show ${escapeHtml(pdfLabel)}`}
      </button>
    </div>
    ${pdfOpen ? `<div class="pdfPages">${pdfImgs.map(src => cardImageHtml(src, "exImg", "halaman materi")).join("")}</div>` : ""}
  ` : "";
  const hasGambarPenj = !!q.explanation || hasExpImgs || hasPdfImgs;
  const explanationHtml = (showState && hasGambarPenj) ? `
    <div class="explanation">
      ${(hasExpImgs || hasPdfImgs) ? `<div class="tag">${svgIcon("image")} Gambar Penjelasan</div>` : ""}
      ${q.explanation ? `<p>${escapeHtml(q.explanation)}</p>` : ""}
      ${expImgs.map(src => cardImageHtml(src, "exImg", "gambar penjelasan")).join("")}
      ${pdfToggleHtml}
    </div>
  ` : "";

  const qImgs = q.questionImages || [];
  const hasSideImg = qImgs.length > 0;
  const hasImgOpts = Object.keys(q.options || {}).some(l => (q.optionImages || {})[l]);
  const imgsHtml = qImgs.map(src => cardImageHtml(src, "qImg", "gambar soal")).join("");
  const bodyHtml = `
    <p class="qText"><span class="qNum mono">${qNum}.</span>${escapeHtml(q.question)}</p>
    ${hasSideImg ? "" : imgsHtml}
    <div class="options${hasImgOpts ? " hasImgOpts" : ""}">${optionsHtml}</div>
    ${skipNoteHtml}
    ${explanationHtml}
    ${showState ? aiExplainBoxHtml(q.id) + srsBarHtml(q.id) : ""}
    ${qNoteBoxHtml(q.id)}
  `;

  return `
    <div class="qCard${hasSideImg ? " qHasSideImg" : ""}" data-qid="${escapeAttr(cardId)}">
      <div class="qMeta">
        ${hasSideImg ? `<span class="imgBadge">${svgIcon("image")} Bergambar</span>` : ""}
        ${qBookmarkBtnHtml(q.id)}
      </div>
      ${hasSideImg ? `<div class="qSplitGrid"><div class="qMediaCol">${imgsHtml}</div><div class="qBodyCol">${bodyHtml}</div></div>` : bodyHtml}
    </div>
  `;
}
