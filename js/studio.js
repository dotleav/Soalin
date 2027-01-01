// ── S.Studio + Slide-out Drawer + Multi-Tab Package Bar ───────────────────
// S.Studio hanya mengedit data soal (.docx) — gambar penjelasan PDF sumber
// (pdfExplanationImages / pdfSourceNames) dijaga utuh dan read-only.

const STUDIO_LETTERS = ["A", "B", "C", "D", "E"];

let studioRecId = null;          // id custom quiz yang sedang dibuka di S.Studio (null = daftar file)
let studioTitle = "";
let studioTag = "";
let studioQuestions = [];        // array soal draft (questionImages berisi index ke studioBlobs)
let studioBlobs = [];            // array Blob gambar untuk draft saat ini
let studioUrls = [];             // object URL preview gambar draft (di-revoke saat ganti/tutup)
let studioEditingIdx = null;     // index soal yang sedang dalam mode edit inline
let studioSearch = "";
let studioDirty = false;
let studioSaving = false;
let studioStatus = "";

function studioRevokeUrls() {
  studioUrls.forEach((u) => { if (u) try { URL.revokeObjectURL(u); } catch { /* noop */ } });
  studioUrls = [];
}

function studioEnsureUrls() {
  if (studioUrls.length === studioBlobs.length) return;
  studioUrls = studioBlobs.map((b, i) => studioUrls[i] || (b ? URL.createObjectURL(b) : null));
}

function studioImgUrl(idx) {
  studioEnsureUrls();
  return studioUrls[idx] || null;
}

function makeBlankQuestion(num) {
  return {
    id: `Q${num}_${Date.now().toString(36).slice(-3)}`,
    category: "",
    question: "",
    questionImages: [],
    options: { A: "", B: "", C: "", D: "", E: "" },
    optionExplanations: {},
    answer: "A",
    explanation: "",
    explanationImages: [],
    isIsian: false,
    isBroken: false,
  };
}

function openStudioHome() {
  studioRevokeUrls();
  studioRecId = null;
  studioQuestions = [];
  studioBlobs = [];
  studioEditingIdx = null;
  studioSearch = "";
  studioDirty = false;
  studioStatus = "";
  drawerOpen = false;
  studioOpen = true;
  pickerOpen = false;
  render();
}

function closeStudio() {
  if (studioDirty && !confirm("Ada perubahan belum disimpan di S.Studio. Tutup tanpa menyimpan?")) return;
  studioRevokeUrls();
  studioOpen = false;
  studioRecId = null;
  studioEditingIdx = null;
  studioDirty = false;
  if (!allQuestions || !allQuestions.length) pickerOpen = true;
  render();
}

async function openStudioQuiz(recId) {
  if (studioDirty && !confirm("Ada perubahan belum disimpan. Ganti file tanpa menyimpan?")) return;
  busyLabel = "Membuka di S.Studio…";
  render();
  const full = await loadCustomFull(recId);
  busyLabel = "";
  if (!full) {
    studioStatus = "Gagal memuat file custom quiz.";
    render();
    return;
  }
  studioRevokeUrls();
  studioRecId = recId;
  studioTitle = full.title || "Kuis Tanpa Judul";
  studioTag = full.tag || "";
  studioBlobs = Array.isArray(full.blobs) ? full.blobs.slice() : [];
  studioQuestions = Array.isArray(full.questions) ? JSON.parse(JSON.stringify(full.questions)) : [];
  studioEnsureUrls();
  studioEditingIdx = null;
  studioSearch = "";
  studioDirty = false;
  studioStatus = "";
  drawerOpen = false;
  studioOpen = true;
  pickerOpen = false;
  render();
}

async function createNewStudioQuiz() {
  if (studioDirty && !confirm("Ada perubahan belum disimpan. Buat kuis baru tanpa menyimpan?")) return;
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const blankQ = makeBlankQuestion(1);
  const rec = {
    id,
    title: "Soal Baru",
    tag: "",
    questions: [blankQ],
    blobs: [],
    savedAt: Date.now(),
  };
  let saved = true;
  await idb("readwrite", (st) => st.put(rec, "cq:" + id)).catch(() => { saved = false; });
  customQuizzes.unshift({ ...customMeta(rec, "cq:" + id), transient: !saved });
  await saveCustomIndex();

  studioRevokeUrls();
  studioRecId = id;
  studioTitle = rec.title;
  studioTag = "";
  studioBlobs = [];
  studioQuestions = [blankQ];
  studioEditingIdx = 0;
  studioSearch = "";
  studioDirty = false;
  studioStatus = "";
  drawerOpen = false;
  studioOpen = true;
  pickerOpen = false;
  render();
}

async function saveStudioQuiz() {
  if (!studioRecId || studioSaving) return;
  studioSaving = true;
  studioStatus = "";
  render();
  try {
    const cleanTitle = studioTitle.trim() || "Kuis Tanpa Judul";
    const cleanTag = studioTag.trim();
    const rec = {
      id: studioRecId,
      title: cleanTitle,
      tag: cleanTag,
      questions: JSON.parse(JSON.stringify(studioQuestions)),
      blobs: studioBlobs.slice(),
      savedAt: Date.now(),
    };
    const key = "cq:" + studioRecId;
    await idb("readwrite", (st) => st.put(rec, key));
    const idx = customQuizzes.findIndex((r) => r.id === studioRecId);
    const meta = { ...customMeta(rec, key), transient: false };
    if (idx >= 0) customQuizzes[idx] = meta;
    else customQuizzes.unshift(meta);
    await saveCustomIndex();

    // Perbarui tab terbuka & paket aktif kalau sedang membuka kuis ini
    if (typeof updateOpenTabMeta === "function") {
      updateOpenTabMeta(CUSTOM_PREFIX + studioRecId, { title: cleanTitle, count: studioQuestions.length });
    }
    if (activePackage && activePackage.id === CUSTOM_PREFIX + studioRecId) {
      activePackage = { ...activePackage, title: cleanTitle };
      allQuestions = prepareCustomQs(rec);
    }

    studioDirty = false;
    studioStatus = "Tersimpan";
  } catch (err) {
    studioStatus = "Gagal menyimpan: " + String((err && err.message) || err);
  } finally {
    studioSaving = false;
    render();
  }
}

async function studioHandleDropFiles(fileList) {
  const files = [...fileList].filter((f) => /\.(docx|pdf|csv|zip|soalin)$/i.test(f.name));
  if (!files.length) return;
  busyLabel = `Mengonversi ${files[0].name}…`;
  render();
  const prevLen = customQuizzes.length;
  await handleDocx(files);
  busyLabel = "";
  if (customQuizzes.length > prevLen) {
    const newest = customQuizzes[0];
    await openStudioQuiz(newest.id);
  } else {
    studioOpen = true;
    pickerOpen = false;
    render();
  }
}

function renderStudioList() {
  const cards = customQuizzes.map((rec) => `
    <div class="studioListCard">
      <div class="studioListTitle" title="${escapeAttr(rec.title)}">${escapeHtml(rec.title)}</div>
      <div class="studioListMeta">
        <span class="soalinBadge">${rec.count} soal</span>
        ${rec.tag ? `<span class="soalinBadge muted">${escapeHtml(rec.tag)}</span>` : ""}
        <span>${formatDateShort(rec.savedAt)}</span>
      </div>
      <div class="studioListActions">
        <button type="button" class="studioIconBtn primary" data-studio-open="${escapeAttr(rec.id)}" data-tip="Edit di S.Studio" aria-label="Edit di S.Studio">${svgIcon("pen")} <span>Edit</span></button>
        <button type="button" class="studioIconBtn" data-dl-soalin="${escapeAttr(rec.id)}" data-tip="Export .soalin" aria-label="Export .soalin">${svgIcon("download")}</button>
        <button type="button" class="studioIconBtn danger" data-studio-del="${escapeAttr(rec.id)}" data-tip="Hapus file" aria-label="Hapus file">${svgIcon("trash")}</button>
      </div>
    </div>
  `).join("");

  return `
    <main class="studioWrap">
      <div class="studioBar">
        <button type="button" class="menuTriggerBtn" id="drawerOpenBtn" data-tip="Menu" data-tip-pos="bottom" aria-label="Buka menu">${svgIcon("menu")}</button>
        <button type="button" class="studioIconBtn" id="studioExitBtn" data-tip="Kembali" data-tip-pos="bottom" aria-label="Kembali">${svgIcon("chevron-left")}</button>
        <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:120px;">
          <strong style="font-size:17px;">S.Studio</strong>
          <span class="soalinBadge">${customQuizzes.length} file</span>
        </div>
        <button type="button" class="studioIconBtn primary" id="studioNewQuizBtn" data-tip="Buat paket soal baru" data-tip-pos="bottom">${svgIcon("plus")} <span>Buat soal baru</span></button>
      </div>

      <input type="file" id="studioDropInput" accept=".docx,.pdf,.csv,.zip,.soalin" multiple hidden>
      <label class="studioDropZone" for="studioDropInput" data-drop="studio">
        <span style="font-size:22px;color:var(--accent,#7c5cff);">${svgIcon("document")}</span>
        <strong>Drag &amp; drop .soalin / .docx / .zip / .pdf / .csv untuk dibuka di S.Studio</strong>
        <span style="font-size:12px;color:var(--muted,#9aa0b4);">Hanya mengedit isi soal (.docx). Materi sumber PDF tetap utuh dan tidak diubah.</span>
      </label>

      ${cards ? `<div class="studioListGrid">${cards}</div>` : `<div class="studioEmpty">Belum ada file custom quiz tersimpan. Drop file di atas atau klik <strong>Buat soal baru</strong>.</div>`}
    </main>
  `;
}

function renderStudioQuestionCard(q, idx) {
  const isEditing = studioEditingIdx === idx;
  const qImgs = Array.isArray(q.questionImages) ? q.questionImages : [];
  const hasPdf = Array.isArray(q.pdfExplanationImages) && q.pdfExplanationImages.length > 0;
  const pdfLabel = (q.pdfSourceNames && q.pdfSourceNames.length === 1) ? q.pdfSourceNames[0] : (q.pdfSourceNames || []).join(", ");
  const typeBadge = q.isBroken
    ? `<span class="soalinBadge warn">Rusak</span>`
    : q.isIsian
      ? `<span class="soalinBadge muted">Isian</span>`
      : `<span class="soalinBadge">PG</span>`;

  const tools = `
    <div class="studioCardTools">
      <button type="button" class="studioIconBtn${isEditing ? " primary" : ""}" data-studio-edit="${idx}" data-tip="${isEditing ? "Selesai edit" : "Edit soal"}" aria-label="Edit soal">${svgIcon(isEditing ? "check" : "pen")}</button>
      <button type="button" class="studioIconBtn" data-studio-dup="${idx}" data-tip="Duplikat" aria-label="Duplikat soal">${svgIcon("copy")}</button>
      <button type="button" class="studioIconBtn" data-studio-move="${idx}:-1" ${idx === 0 ? "disabled" : ""} data-tip="Naikkan" aria-label="Naikkan soal">${svgIcon("arrow-up")}</button>
      <button type="button" class="studioIconBtn" data-studio-move="${idx}:1" ${idx === studioQuestions.length - 1 ? "disabled" : ""} data-tip="Turunkan" aria-label="Turunkan soal">${svgIcon("arrow-down")}</button>
      <button type="button" class="studioIconBtn danger" data-studio-qdel="${idx}" data-tip="Hapus soal" aria-label="Hapus soal">${svgIcon("trash")}</button>
    </div>
  `;

  if (!isEditing) {
    const imgHtml = qImgs.length
      ? `<div class="studioImgGrid">${qImgs.map((bi) => {
          const u = studioImgUrl(bi);
          return u ? `<div class="studioImgThumb"><img src="${u}" alt="gambar soal"></div>` : "";
        }).join("")}</div>`
      : "";

    let body = "";
    if (q.isIsian) {
      body = `<div class="studioExpPreview"><strong>Kunci:</strong> ${escapeHtml(q.answer || "(kosong)")}</div>`;
    } else {
      const opts = q.options || {};
      const exps = q.optionExplanations || {};
      body = `<div class="studioOptPreview">${STUDIO_LETTERS.map((L) => {
        if (!opts[L] && !exps[L] && q.answer !== L) return "";
        const correct = q.answer === L;
        return `
          <div class="studioOptItem${correct ? " correct" : ""}">
            <span class="studioOptKey">${L}.</span>
            <div class="studioOptBody">
              <div>${escapeHtml(opts[L] || "")}</div>
              ${exps[L] ? `<div class="studioOptExp">${escapeHtml(exps[L])}</div>` : ""}
            </div>
          </div>`;
      }).join("")}</div>`;
    }

    return `
      <div class="studioCard">
        <div class="studioCardHead">
          <div class="studioCardMeta">
            <span class="soalinBadge muted mono">#${idx + 1}</span>
            ${typeBadge}
            ${hasPdf ? `<span class="soalinBadge muted" data-tip="Read-only: materi PDF tidak dapat diedit di S.Studio">${svgIcon("document")} ${escapeHtml(pdfLabel || "PDF")}</span>` : ""}
          </div>
          ${tools}
        </div>
        <p class="studioQText">${escapeHtml(q.question || "(Pertanyaan kosong — klik ikon pensil untuk mengisi)")}</p>
        ${imgHtml}
        ${body}
        ${q.explanation ? `<div class="studioExpPreview">${escapeHtml(q.explanation)}</div>` : ""}
      </div>
    `;
  }

  // Inline Edit Mode (hanya field .docx + upload/ganti gambar pertanyaan)
  const imgThumbs = qImgs.map((bi, pos) => {
    const u = studioImgUrl(bi);
    return u ? `
      <div class="studioImgThumb">
        <img src="${u}" alt="gambar pertanyaan">
        <button type="button" class="studioImgRemove" data-studio-imgdel="${idx}:${pos}" data-tip="Hapus gambar" aria-label="Hapus gambar">&times;</button>
      </div>` : "";
  }).join("");

  const optsEditor = q.isIsian
    ? `<label class="studioFieldLabel">Kunci Jawaban Isian
        <textarea class="studioTextarea" data-studio-field="${idx}:answer" placeholder="Tulis kunci jawaban model…">${escapeHtml(q.answer || "")}</textarea>
      </label>`
    : `<div class="studioFieldLabel">Opsi &amp; Kunci Jawaban (pilih huruf yang benar)</div>
       ${STUDIO_LETTERS.map((L) => `
         <div class="studioOptEditRow">
           <label class="studioKeyPick" data-tip="Tandai ${L} sebagai kunci">
             <input type="radio" name="studioKey_${idx}" value="${L}" data-studio-key="${idx}:${L}"${q.answer === L ? " checked" : ""}>
             <span>${L}</span>
           </label>
           <div class="studioOptFields">
             <input type="text" class="studioInput" data-studio-opt="${idx}:${L}" value="${escapeAttr((q.options && q.options[L]) || "")}" placeholder="Teks opsi ${L}…">
             <input type="text" class="studioInput" data-studio-optexp="${idx}:${L}" value="${escapeAttr((q.optionExplanations && q.optionExplanations[L]) || "")}" placeholder="Penjelasan opsi ${L} (opsional)…">
           </div>
         </div>
       `).join("")}`;

  return `
    <div class="studioCard editing">
      <div class="studioCardHead">
        <div class="studioCardMeta">
          <span class="soalinBadge mono">#${idx + 1}</span>
          <select class="studioSelect" style="width:auto;padding:4px 8px;font-size:12px;" data-studio-type="${idx}" aria-label="Tipe soal">
            <option value="mcq"${!q.isIsian && !q.isBroken ? " selected" : ""}>Pilihan Ganda</option>
            <option value="isian"${q.isIsian ? " selected" : ""}>Isian / Essay</option>
            <option value="broken"${q.isBroken ? " selected" : ""}>Soal Rusak</option>
          </select>
          ${hasPdf ? `<span class="soalinBadge muted" data-tip="Read-only">${svgIcon("document")} Sumber PDF dikunci</span>` : ""}
        </div>
        ${tools}
      </div>

      <div class="studioEditForm">
        <label class="studioFieldLabel">Pertanyaan
          <textarea class="studioTextarea" data-studio-field="${idx}:question" placeholder="Tulis pertanyaan…">${escapeHtml(q.question || "")}</textarea>
        </label>

        <div class="studioFieldLabel">
          <span>Gambar Pertanyaan</span>
          <div class="studioImgGrid">
            ${imgThumbs}
            <label class="studioIconBtn" data-tip="Upload / tambah gambar pertanyaan" style="cursor:pointer;">
              ${svgIcon("image")} <span>${qImgs.length ? "Tambah / Ganti" : "Upload Gambar"}</span>
              <input type="file" accept="image/*" multiple hidden data-studio-imgadd="${idx}">
            </label>
          </div>
        </div>

        ${optsEditor}

        <label class="studioFieldLabel">Penjelasan Umum
          <textarea class="studioTextarea" data-studio-field="${idx}:explanation" placeholder="Penjelasan keseluruhan (opsional)…">${escapeHtml(q.explanation || "")}</textarea>
        </label>

        <div class="studioEditFooter">
          <span style="font-size:11.5px;color:var(--muted,#9aa0b4);">${hasPdf ? "Gambar PDF materi sumber tetap aman (read-only)." : "Perubahan disimpan ke IndexedDB saat klik Simpan."}</span>
          <button type="button" class="studioIconBtn primary" data-studio-edit="${idx}">${svgIcon("check")} <span>Selesai</span></button>
        </div>
      </div>
    </div>
  `;
}

function renderStudioScreen() {
  if (!studioRecId) return renderStudioList();
  const qLower = studioSearch.trim().toLowerCase();
  const filtered = studioQuestions
    .map((q, idx) => ({ q, idx }))
    .filter(({ q }) => !qLower || (q.question || "").toLowerCase().includes(qLower) || (q.explanation || "").toLowerCase().includes(qLower));

  return `
    <main class="studioWrap">
      <div class="studioBar">
        <button type="button" class="studioIconBtn" id="studioBackListBtn" data-tip="Daftar file" data-tip-pos="bottom" aria-label="Kembali ke daftar">${svgIcon("chevron-left")}</button>
        <input type="text" class="studioTitleInput" id="studioTitleInput" value="${escapeAttr(studioTitle)}" placeholder="Judul paket soal…" aria-label="Judul paket">
        <input type="text" class="studioTagInput" id="studioTagInput" value="${escapeAttr(studioTag)}" placeholder="Tag / folder…" aria-label="Tag paket">
        ${studioDirty ? `<span class="soalinBadge warn" data-tip="Belum disimpan"><span class="unsavedDot"></span> Draft</span>` : studioStatus === "Tersimpan" ? `<span class="soalinBadge ok">${svgIcon("check")} Tersimpan</span>` : ""}
        <div class="studioBarActions">
          <button type="button" class="studioIconBtn primary" id="studioSaveBtn" ${studioSaving ? "disabled" : ""} data-tip="Simpan perubahan" data-tip-pos="bottom" aria-label="Simpan">
            ${studioSaving ? `<span class="soalinSpinner"></span>` : svgIcon("save")} <span>Simpan</span>
          </button>
          <button type="button" class="studioIconBtn" id="studioPlayBtn" data-tip="Mainkan paket ini" data-tip-pos="bottom" aria-label="Mainkan">${svgIcon("play")}</button>
          <button type="button" class="studioIconBtn" data-dl-soalin="${escapeAttr(studioRecId)}" data-tip="Export .soalin" data-tip-pos="bottom" aria-label="Export .soalin">${svgIcon("download")}</button>
          <button type="button" class="studioIconBtn" id="studioAddQBtn" data-tip="Tambah soal baru" data-tip-pos="bottom" aria-label="Tambah soal">${svgIcon("plus")}</button>
        </div>
      </div>

      ${studioStatus && studioStatus !== "Tersimpan" ? `<div class="soalinBadge warn" style="margin-bottom:10px;">${escapeHtml(studioStatus)}</div>` : ""}

      <div class="studioSearchRow">
        <input type="search" class="studioInput" id="studioSearchInput" value="${escapeAttr(studioSearch)}" placeholder="Cari teks soal di file ini…">
        <span class="soalinBadge muted">${filtered.length}/${studioQuestions.length} soal</span>
      </div>

      ${filtered.map(({ q, idx }) => renderStudioQuestionCard(q, idx)).join("") || `<div class="studioEmpty">Tidak ada soal yang cocok.</div>`}

      <button type="button" class="studioIconBtn primary" id="studioAddQBottomBtn" style="width:100%;height:42px;margin-top:6px;">${svgIcon("plus")} <span>Tambah Soal Baru</span></button>
    </main>
  `;
}

function attachStudioHandlers() {
  const drawerBtn = document.getElementById("drawerOpenBtn");
  if (drawerBtn) drawerBtn.addEventListener("click", () => { drawerOpen = true; render(); });

  const exitBtn = document.getElementById("studioExitBtn");
  if (exitBtn) exitBtn.addEventListener("click", closeStudio);

  const backListBtn = document.getElementById("studioBackListBtn");
  if (backListBtn) backListBtn.addEventListener("click", openStudioHome);

  const newBtn = document.getElementById("studioNewQuizBtn");
  if (newBtn) newBtn.addEventListener("click", createNewStudioQuiz);

  const dropInput = document.getElementById("studioDropInput");
  if (dropInput) dropInput.addEventListener("change", (e) => studioHandleDropFiles(e.target.files));

  app.querySelectorAll("[data-studio-open]").forEach((btn) => {
    btn.addEventListener("click", () => openStudioQuiz(btn.dataset.studioOpen));
  });
  app.querySelectorAll("[data-studio-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await deleteCustom(btn.dataset.studioDel);
      studioOpen = true;
      pickerOpen = false;
      render();
    });
  });

  const titleInp = document.getElementById("studioTitleInput");
  if (titleInp) titleInp.addEventListener("input", (e) => { studioTitle = e.target.value; studioDirty = true; });
  const tagInp = document.getElementById("studioTagInput");
  if (tagInp) tagInp.addEventListener("input", (e) => { studioTag = e.target.value; studioDirty = true; });

  const saveBtn = document.getElementById("studioSaveBtn");
  if (saveBtn) saveBtn.addEventListener("click", saveStudioQuiz);

  const playBtn = document.getElementById("studioPlayBtn");
  if (playBtn) playBtn.addEventListener("click", async () => {
    if (studioDirty) await saveStudioQuiz();
    const rec = customRec(studioRecId);
    if (!rec) return;
    studioOpen = false;
    pickerOpen = false;
    await selectPackage(customPkg(rec));
    render();
  });

  const addQ = () => {
    studioQuestions.push(makeBlankQuestion(studioQuestions.length + 1));
    studioEditingIdx = studioQuestions.length - 1;
    studioDirty = true;
    render();
  };
  const addTop = document.getElementById("studioAddQBtn");
  if (addTop) addTop.addEventListener("click", addQ);
  const addBot = document.getElementById("studioAddQBottomBtn");
  if (addBot) addBot.addEventListener("click", addQ);

  const searchInp = document.getElementById("studioSearchInput");
  if (searchInp) searchInp.addEventListener("input", (e) => {
    studioSearch = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const next = document.getElementById("studioSearchInput");
    if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch { /* noop */ } }
  });

  app.querySelectorAll("[data-studio-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.studioEdit);
      studioEditingIdx = studioEditingIdx === idx ? null : idx;
      render();
    });
  });

  app.querySelectorAll("[data-studio-dup]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.studioDup);
      const copy = JSON.parse(JSON.stringify(studioQuestions[idx]));
      copy.id = `Q${studioQuestions.length + 1}_${Date.now().toString(36).slice(-3)}`;
      studioQuestions.splice(idx + 1, 0, copy);
      studioEditingIdx = idx + 1;
      studioDirty = true;
      render();
    });
  });

  app.querySelectorAll("[data-studio-move]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [iStr, dStr] = btn.dataset.studioMove.split(":");
      const idx = Number(iStr), dir = Number(dStr), target = idx + dir;
      if (target < 0 || target >= studioQuestions.length) return;
      [studioQuestions[idx], studioQuestions[target]] = [studioQuestions[target], studioQuestions[idx]];
      if (studioEditingIdx === idx) studioEditingIdx = target;
      else if (studioEditingIdx === target) studioEditingIdx = idx;
      studioDirty = true;
      render();
    });
  });

  app.querySelectorAll("[data-studio-qdel]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.studioQdel);
      if (!confirm(`Hapus soal #${idx + 1}?`)) return;
      studioQuestions.splice(idx, 1);
      if (studioEditingIdx === idx) studioEditingIdx = null;
      else if (studioEditingIdx !== null && studioEditingIdx > idx) studioEditingIdx--;
      studioDirty = true;
      render();
    });
  });

  app.querySelectorAll("[data-studio-type]").forEach((sel) => {
    sel.addEventListener("change", () => {
      const idx = Number(sel.dataset.studioType);
      const q = studioQuestions[idx];
      if (!q) return;
      q.isIsian = sel.value === "isian";
      q.isBroken = sel.value === "broken";
      if (!q.isIsian && (!q.options || typeof q.options !== "object")) q.options = { A: "", B: "", C: "", D: "", E: "" };
      studioDirty = true;
      render();
    });
  });

  app.querySelectorAll("[data-studio-field]").forEach((el) => {
    el.addEventListener("input", () => {
      const [iStr, field] = el.dataset.studioField.split(":");
      const q = studioQuestions[Number(iStr)];
      if (!q) return;
      q[field] = el.value;
      studioDirty = true;
    });
  });

  app.querySelectorAll("[data-studio-key]").forEach((r) => {
    r.addEventListener("change", () => {
      const [iStr, L] = r.dataset.studioKey.split(":");
      const q = studioQuestions[Number(iStr)];
      if (!q) return;
      q.answer = L;
      studioDirty = true;
    });
  });

  app.querySelectorAll("[data-studio-opt]").forEach((inp) => {
    inp.addEventListener("input", () => {
      const [iStr, L] = inp.dataset.studioOpt.split(":");
      const q = studioQuestions[Number(iStr)];
      if (!q) return;
      q.options = q.options || {};
      q.options[L] = inp.value;
      studioDirty = true;
    });
  });

  app.querySelectorAll("[data-studio-optexp]").forEach((inp) => {
    inp.addEventListener("input", () => {
      const [iStr, L] = inp.dataset.studioOptexp.split(":");
      const q = studioQuestions[Number(iStr)];
      if (!q) return;
      q.optionExplanations = q.optionExplanations || {};
      q.optionExplanations[L] = inp.value;
      studioDirty = true;
    });
  });

  app.querySelectorAll("[data-studio-imgdel]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [iStr, pStr] = btn.dataset.studioImgdel.split(":");
      const q = studioQuestions[Number(iStr)];
      if (!q || !Array.isArray(q.questionImages)) return;
      q.questionImages.splice(Number(pStr), 1);
      studioDirty = true;
      render();
    });
  });

  app.querySelectorAll("[data-studio-imgadd]").forEach((inp) => {
    inp.addEventListener("change", () => {
      const idx = Number(inp.dataset.studioImgadd);
      const q = studioQuestions[idx];
      const files = [...(inp.files || [])].filter((f) => f.type.startsWith("image/"));
      if (!q || !files.length) return;
      q.questionImages = Array.isArray(q.questionImages) ? q.questionImages : [];
      for (const f of files) {
        const bi = studioBlobs.length;
        studioBlobs.push(f);
        studioUrls.push(URL.createObjectURL(f));
        q.questionImages.push(bi);
      }
      studioDirty = true;
      render();
    });
  });
}

// ── Multi-Tab Package Bar ──────────────────────────────────────────────────
function renderPkgTabBar() {
  if (typeof headerCollapseState === "number" && headerCollapseState === 2) return "";
  if (!Array.isArray(openTabs) || openTabs.length === 0) return "";
  const tabsHtml = openTabs.map((t) => {
    const isMenu = !!(t.isMenu || (typeof isMenuTabId === "function" && isMenuTabId(t.pkgId)));
    const isActive = isMenu
      ? (pickerOpen && !studioOpen && !settingsOpen && activeMenuTabId === t.pkgId)
      : (!pickerOpen && !studioOpen && !settingsOpen && !activeMenuTabId && activePackage && activePackage.id === t.pkgId);
    const label = isMenu ? "Menu" : t.title;
    return `
      <div class="pkgTab${isActive ? " active" : ""}${isMenu ? " isMenu" : ""}" role="tab" aria-selected="${isActive}" data-tab-switch="${escapeAttr(t.pkgId)}" title="${escapeAttr(label)}">
        ${isMenu ? `<span class="pkgTabIco">${svgIcon("tab-menu")}</span>` : ""}
        <span class="pkgTabTitle">${escapeHtml(label)}</span>
        <button type="button" class="pkgTabClose" data-tab-close="${escapeAttr(t.pkgId)}" aria-label="Tutup tab">${svgIcon("close")}</button>
      </div>`;
  }).join("");
  return `
    <div class="pkgTabBar" role="tablist" aria-label="Tab paket terbuka">
      ${tabsHtml}
      <button type="button" class="pkgTabAdd" id="pkgTabAddBtn" data-tip="Tab Menu baru" data-tip-pos="bottom" aria-label="Tambah tab">${svgIcon("plus")}</button>
    </div>
  `;
}

function attachPkgTabHandlers() {
  app.querySelectorAll("[data-tab-switch]").forEach((el) => {
    el.addEventListener("click", async (e) => {
      if (e.target.closest("[data-tab-close]")) return;
      const pkgId = el.dataset.tabSwitch;
      if (typeof isMenuTabId === "function" && isMenuTabId(pkgId)) {
        activeMenuTabId = pkgId;
        studioOpen = false;
        settingsOpen = false;
        pickerOpen = true;
        render();
        return;
      }
      const pkg = findPackageById(pkgId);
      if (!pkg) return;
      activeMenuTabId = null;
      studioOpen = false;
      settingsOpen = false;
      pickerOpen = false;
      busyLabel = `Membuka ${pkg.title}…`;
      render();
      await selectPackage(pkg);
      busyLabel = "";
      render();
    });
  });
  app.querySelectorAll("[data-tab-close]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeOpenTab(btn.dataset.tabClose);
      render();
    });
  });
  const addBtn = document.getElementById("pkgTabAddBtn");
  if (addBtn) addBtn.addEventListener("click", () => {
    if (typeof addMenuTab === "function") addMenuTab();
    studioOpen = false;
    settingsOpen = false;
    pickerOpen = true;
    render();
  });
}

// ── Halaman Pengaturan penuh (bukan scroll shortcut) ──────────────────────
function renderSettingsScreen() {
  const adminModal = (typeof adminGateOpen !== "undefined" && adminGateOpen) ? `
      <div class="kbdModalBackdrop" id="adminGateBackdrop" role="dialog" aria-modal="true" aria-labelledby="adminGateTitle">
        <div class="kbdModal adminGateModal">
          <div class="kbdModalHead">
            <span id="adminGateTitle">${svgIcon("dev")} Dev Mode</span>
            <button type="button" class="kbdModalClose" id="adminGateCloseBtn" aria-label="Tutup">&times;</button>
          </div>
          <input id="adminGateInput" class="adminGateInput" type="password" placeholder="Masukkan password\u2026" autocomplete="current-password" />
          <div class="adminGateErr" id="adminGateErr"></div>
          <div class="adminGateActions">
            <button type="button" class="atBulkBtn" id="adminGateCancelBtn">Batal</button>
            <button type="button" class="atBulkBtn adminGateSubmitBtn" id="adminGateSubmitBtn">Masuk</button>
          </div>
        </div>
      </div>` : "";
  return `
    <main class="studioWrap">
      <div class="studioBar">
        <button type="button" class="menuTriggerBtn" id="drawerOpenBtn" data-tip="Menu" data-tip-pos="bottom" aria-label="Buka menu">${svgIcon("menu")}</button>
        <button type="button" class="studioIconBtn" id="settingsBackBtn" data-tip="Kembali" data-tip-pos="bottom" aria-label="Kembali">${svgIcon("chevron-left")}</button>
        <div style="display:flex;align-items:center;gap:8px;flex:1;">
          <strong style="font-size:17px;">Pengaturan</strong>
        </div>
      </div>
      ${renderSettingsCard()}
    </main>
    ${adminModal}
  `;
}

function attachSettingsScreenHandlers() {
  attachPickerHandlers();
  const backBtn = document.getElementById("settingsBackBtn");
  if (backBtn) backBtn.addEventListener("click", () => {
    settingsOpen = false;
    if (!allQuestions || !allQuestions.length) pickerOpen = true;
    render();
  });
}

// ── Slide-out Drawer Menu (Hamburger) ──────────────────────────────────────
function renderDrawerHtml() {
  if (!drawerOpen) return "";
  const hasActiveQuiz = !!(activePackage && allQuestions && allQuestions.length);
  const inQuiz = hasActiveQuiz && !pickerOpen && !studioOpen && !settingsOpen && !mpScreen;
  const quickThemes = [
    { value: "lightv2", label: "Terang v2" },
    { value: "darkv2", label: "Gelap v2" },
    { value: "p5", label: "P5" },
    { value: "sxf", label: "SxF" },
  ];
  return `
    <div class="soalinDrawerBackdrop" id="drawerBackdrop" role="dialog" aria-modal="true" aria-label="Menu Soalin">
      <nav class="soalinDrawer">
        <div class="drawerHead">
          <span class="drawerBrand">${svgIcon("brand")} Soalin</span>
          <button type="button" class="studioIconBtn" id="drawerCloseBtn" aria-label="Tutup menu">${svgIcon("close")}</button>
        </div>

        <div class="drawerSectionLabel">Belajar</div>
        ${hasActiveQuiz && !inQuiz ? `
        <button type="button" class="drawerItem drawerResumeItem" id="drawerResumeBtn">
          <span class="drawerItemIcon">${svgIcon("play")}</span>
          <span class="drawerItemText">Lanjut Kuis Aktif <span class="drawerItemSub">${escapeHtml(activePackage.title)}</span></span>
        </button>` : ""}
        <button type="button" class="drawerItem${pickerOpen && !studioOpen && !settingsOpen ? " active" : ""}" id="drawerPackagesBtn">
          <span class="drawerItemIcon">${svgIcon("folder")}</span>
          <span class="drawerItemText">Paket Soal <span class="drawerItemSub">${packageManifest.length + customQuizzes.length} tersedia</span></span>
        </button>
        <button type="button" class="drawerItem${mpScreen ? " active" : ""}" id="drawerMpBtn">
          <span class="drawerItemIcon">${svgIcon("gamepad")}</span>
          <span class="drawerItemText">Multiplayer <span class="drawerItemSub">Mabar lewat kode room</span></span>
        </button>
        <button type="button" class="drawerItem" id="drawerWrongBtn">
          <span class="drawerItemIcon">${svgIcon("reset")}</span>
          <span class="drawerItemText">Drill Soal Salah <span class="drawerItemSub">Lintas semua paket</span></span>
        </button>
        <button type="button" class="drawerItem" id="drawerMixedCbtBtn">
          <span class="drawerItemIcon">${svgIcon("shuffle")}</span>
          <span class="drawerItemText">CBT Gabungan <span class="drawerItemSub">Campur beberapa paket</span></span>
        </button>

        <div class="drawerSectionLabel">Alat</div>
        <button type="button" class="drawerItem${studioOpen ? " active" : ""}" id="drawerStudioBtn">
          <span class="drawerItemIcon">${svgIcon("studio")}</span>
          <span class="drawerItemText">S.Studio <span class="drawerItemSub">Edit soal .docx manual</span></span>
          <span class="soalinBadge">${customQuizzes.length}</span>
        </button>
        <button type="button" class="drawerItem" id="drawerStatsBtn">
          <span class="drawerItemIcon">${svgIcon("award")}</span>
          <span class="drawerItemText">Statistik <span class="drawerItemSub">Akurasi &amp; riwayat skor</span></span>
        </button>
        <button type="button" class="drawerItem${settingsOpen ? " active" : ""}" id="drawerSettingsBtn">
          <span class="drawerItemIcon">${svgIcon("settings")}</span>
          <span class="drawerItemText">Pengaturan <span class="drawerItemSub">Tema, audio, backup</span></span>
        </button>

        <div class="drawerSectionLabel">Tema Cepat</div>
        <div class="drawerQuickThemes" role="group" aria-label="Ganti tema cepat">
          ${quickThemes.map((t) => `<button type="button" class="drawerThemeChip${theme === t.value ? " active" : ""}" data-drawer-theme="${t.value}" aria-pressed="${theme === t.value}">${t.label}</button>`).join("")}
        </div>

        <div class="drawerFoot">
          <span>${openTabs.length} tab aktif</span>
          <button type="button" class="drawerMoreThemeLink" id="drawerAllThemesBtn">Semua tema…</button>
        </div>
      </nav>
    </div>
  `;
}

function attachDrawerHandlers() {
  const backdrop = document.getElementById("drawerBackdrop");
  const close = () => {
    drawerOpen = false;
    render();
    if (typeof releaseModalFocus === "function") releaseModalFocus();
  };
  if (backdrop) {
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
    const nav = backdrop.querySelector(".soalinDrawer");
    if (nav && typeof trapModalFocus === "function") trapModalFocus(nav, document.getElementById("drawerCloseBtn"));
  }
  const closeBtn = document.getElementById("drawerCloseBtn");
  if (closeBtn) closeBtn.addEventListener("click", close);

  const go = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", () => {
      drawerOpen = false;
      if (typeof releaseModalFocus === "function") releaseModalFocus();
      fn();
    });
  };
  go("drawerResumeBtn", () => { settingsOpen = false; studioOpen = false; mpScreen = null; pickerOpen = false; render(); });
  go("drawerPackagesBtn", () => { settingsOpen = false; studioOpen = false; pickerOpen = true; render(); });
  go("drawerStudioBtn", () => { settingsOpen = false; openStudioHome(); });
  go("drawerMpBtn", () => { settingsOpen = false; studioOpen = false; mpScreen = "join"; mpError = ""; render(); });
  go("drawerWrongBtn", () => { settingsOpen = false; studioOpen = false; if (typeof startWrongDrill === "function") startWrongDrill(); });
  go("drawerMixedCbtBtn", () => { settingsOpen = false; studioOpen = false; pickerOpen = true; mixedCbtOpen = true; render(); });
  go("drawerStatsBtn", () => { settingsOpen = false; studioOpen = false; pickerOpen = true; statsModalOpen = true; render(); });
  go("drawerSettingsBtn", () => { studioOpen = false; pickerOpen = false; settingsOpen = true; render(); });
  go("drawerAllThemesBtn", () => { studioOpen = false; pickerOpen = false; themeMenuOpen = true; settingsOpen = true; render(); });
  if (backdrop) {
    backdrop.querySelectorAll("[data-drawer-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setTheme(btn.dataset.drawerTheme);
        render();
      });
    });
  }
}

function renderBusyToast() {
  if (!busyLabel) return "";
  return `<div class="busyToast" role="status"><span class="soalinSpinner"></span> <span>${escapeHtml(busyLabel)}</span></div>`;
}
