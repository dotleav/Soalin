// ── Render: layar pilih kategori / paket soal ─────────────────────────────
function formatDateShort(iso) {
  try {
    return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  } catch { return ""; }
}

// ── Render: kartu Pengaturan (tema + volume) — tampil di bawah daftar kategori ──
const THEME_OPTIONS = [
  { value: "lightv2", group: "focus", desc: "Minim distraksi", icon: svgIcon("star"), label: "Terang v2" },
  { value: "darkv2", group: "focus", desc: "Minim distraksi", icon: svgIcon("bulb"), label: "Gelap v2" },
  { value: "light", group: "focus", desc: "Standar terang", icon: svgIcon("sun"), label: "Terang" },
  { value: "dark", group: "focus", desc: "Standar gelap", icon: svgIcon("moon"), label: "Gelap" },
  { value: "p5", group: "character", desc: "Asimetris & catchy", icon: '<img src="./images/theme/p5/p5-icon.svg" alt="" style="width:18px;height:18px;vertical-align:middle;object-fit:contain;">', label: "Persona 5" },
  { value: "sxf", group: "character", desc: "Imut & hangat", icon: '<img src="./images/theme/sxf/notif-anya.png" alt="" style="width:18px;height:18px;vertical-align:middle;border-radius:50%;">', label: "Spy x Family" },
  { value: "doksli", group: "sticker", desc: "Random meme", icon: '<img src="./images/theme/doksli/01.jpg" alt="" loading="lazy" style="width:18px;height:18px;vertical-align:middle;border-radius:4px;object-fit:cover;">', label: "Doksli" },
  { value: "koceng", group: "sticker", desc: "Random kucing", icon: '<img src="./images/theme/koceng/k001.webp" alt="" loading="lazy" style="width:18px;height:18px;vertical-align:middle;border-radius:50%;object-fit:cover;">', label: "Koceng" },
  { value: "capy", group: "sticker", desc: "Random capybara", icon: '<img src="./images/theme/capy/c001.webp" alt="" loading="lazy" style="width:18px;height:18px;vertical-align:middle;border-radius:5px;object-fit:cover;">', label: "Capy Masbro" },
];
function renderSettingsThemeGroup(title, groupKey) {
  const opts = THEME_OPTIONS.filter((o) => o.group === groupKey);
  return `
    <div class="themeGroupLabel">${title}</div>
    <div class="themeModeOptionsGrid">
      ${opts.map((o) => `
        <button type="button" class="themeModeOption${o.value === theme ? " active" : ""}" data-theme-value="${o.value}" aria-pressed="${o.value === theme}">
          <span class="themeModeOptionIcon">${o.icon}</span>
          <span class="themeModeOptionMeta">
            <span class="themeModeOptionName">${o.label}</span>
            <span class="themeModeOptionDesc">${o.desc}</span>
          </span>
        </button>
      `).join("")}
    </div>`;
}
function renderSettingsCard() {
  const volPct = Math.round(volume * 100);
  const current = THEME_OPTIONS.find((o) => o.value === theme) || THEME_OPTIONS[3];
  const adminOn = typeof isAdminMode === "function" && isAdminMode();
  const optShuf = typeof optShuffleOn !== "undefined" && optShuffleOn;
  const dailyTgt = typeof getStudyStreak === "function" ? getStudyStreak().target : 20;
  const appVer = (() => {
    try { return (window.SoalinNative && typeof window.SoalinNative.versionName === "function") ? window.SoalinNative.versionName() : "1.5.5"; }
    catch { return "1.5.5"; }
  })();
  return `
    <div class="settingsCard" id="settingsCard">
      <div class="sectionLabel">${svgIcon("settings")} Pengaturan</div>

      <div class="settingsGroupLabel">Tampilan</div>
      <div class="settingsGroup">
        <button type="button" class="settingsRow settingsRowBtn" id="themeModeToggleBtn" aria-expanded="${themeMenuOpen}" aria-label="Pilih mode UI">
          <span class="settingsRowText">
            <span class="settingsRowTitle themeModeTitle">${current.icon} Mode UI</span>
            <span class="settingsRowDesc">${escapeHtml(current.label)} · ${escapeHtml(current.desc)}</span>
          </span>
          <span class="themeModeToggle" aria-hidden="true">
            <span class="themeModeChevron${themeMenuOpen ? " open" : ""}">${svgIcon("chevron-down")}</span>
          </span>
        </button>
        ${themeMenuOpen ? `
        <div class="themeModeOptions">
          ${renderSettingsThemeGroup("Fokus & Tanpa Distraksi", "focus")}
          ${renderSettingsThemeGroup("Karakter", "character")}
          ${renderSettingsThemeGroup("Random Stiker", "sticker")}
        </div>` : ""}
        <div class="settingsRow">
          <div class="settingsRowText">
            <span class="settingsRowTitle">${svgIcon("document")} Ukuran Teks Soal</span>
          </div>
          <div class="textSizeGroup" role="group" aria-label="Ukuran teks soal">
            <button type="button" class="textSizeBtn${textSize === "sm" ? " active" : ""}" data-text-size="sm">Kecil</button>
            <button type="button" class="textSizeBtn${textSize === "md" ? " active" : ""}" data-text-size="md">Normal</button>
            <button type="button" class="textSizeBtn${textSize === "lg" ? " active" : ""}" data-text-size="lg">Besar</button>
          </div>
        </div>
      </div>

      <div class="settingsGroupLabel">Audio</div>
      <div class="settingsGroup">
        <div class="settingsRow settingsRow-col">
          <div class="settingsRowHead">
            <span class="settingsRowTitle">${svgIcon("speaker")} Volume Suara</span>
            <span class="volumeVal mono" id="volumeVal">${volPct}%</span>
          </div>
          <div class="volumeSliderRow">
            <span class="volumeIcon">${svgIcon("speaker-off")}</span>
            <input type="range" min="0" max="100" step="1" value="${volPct}" class="volumeSlider" id="volumeSlider" aria-label="Volume suara">
            <span class="volumeIcon">${svgIcon("speaker")}</span>
          </div>
        </div>
        ${renderAnswertoneCard()}
      </div>

      <div class="settingsGroupLabel">Latihan</div>
      <div class="settingsGroup">
        <div class="settingsRow">
          <div class="settingsRowText">
            <span class="settingsRowTitle">${svgIcon("award")} Target Soal Harian</span>
          </div>
          <div class="textSizeGroup" role="group" aria-label="Target soal harian">
            ${[10, 20, 30, 50].map(n => `<button type="button" class="textSizeBtn dailyTargetBtn${dailyTgt === n ? " active" : ""}" data-daily-target="${n}">${n}</button>`).join("")}
          </div>
        </div>
        <div class="settingsRow">
          <div class="settingsRowText">
            <span class="settingsRowTitle">${svgIcon("shuffle")} Acak Urutan Opsi (A–E)</span>
          </div>
          <button type="button" role="switch" aria-checked="${optShuf}" class="settingsSwitch${optShuf ? " active" : ""}" id="settingsOptShuffleBtn" aria-label="Acak urutan opsi A sampai E"><span class="settingsSwitchThumb"></span></button>
        </div>
      </div>

      <div class="settingsGroupLabel">Data &amp; Sistem</div>
      <div class="settingsGroup">
        <div class="settingsRow">
          <div class="settingsRowText">
            <span class="settingsRowTitle">${svgIcon("dev")} Dev Mode</span>
            <span class="settingsRowDesc">${adminOn ? "Active" : "Deactive"}</span>
          </div>
          <button type="button" role="switch" aria-checked="${adminOn}" class="settingsSwitch${adminOn ? " active" : ""}" id="adminModeToggleBtn" aria-label="Dev Mode"><span class="settingsSwitchThumb"></span></button>
        </div>
        <div class="settingsRow settingsRow-col">
          <div class="settingsRowText">
            <span class="settingsRowTitle">${svgIcon("folder")} Cadangkan Data</span>
          </div>
          <div class="backupRow">
            <button type="button" class="backupBtn" id="exportBackupBtn">Export Backup</button>
            <label class="backupBtn" for="importBackupInput">Import Backup</label>
            <input type="file" id="importBackupInput" accept=".json,application/json" hidden>
          </div>
        </div>
        <div class="settingsRow">
          <div class="settingsRowText">
            <span class="settingsRowTitle">${svgIcon("bulb")} Pintasan Keyboard</span>
            <span class="settingsRowDesc">Soalin v${escapeHtml(appVer)}</span>
          </div>
          <button type="button" class="backupBtn" id="settingsKbdHelpBtn">Lihat</button>
        </div>
      </div>
    </div>
  `;
}

// ── Render: kartu Custom Quiz — di paling atas layar pilih paket ──
// Tekan tahan satu kuis → mode pilih banyak (kotak centang, Pilih semua, Hapus terpilih).
function renderCustomCard() {
  const selecting = customSelect !== null;
  const picked = customSelect || new Set();
  const tags = [...new Set(customQuizzes.map((r) => r.tag).filter(Boolean))].sort();
  if (customTagFilter !== "all" && !tags.includes(customTagFilter)) customTagFilter = "all";
  const tagBar = tags.length ? `
    <div class="customTagBar">
      <button type="button" class="typeFilterChip${customTagFilter === "all" ? " active" : ""}" data-custom-tag="all">Semua</button>
      ${tags.map((t) => `<button type="button" class="typeFilterChip${customTagFilter === t ? " active" : ""}" data-custom-tag="${escapeAttr(t)}">${escapeHtml(t)}</button>`).join("")}
    </div>` : "";
  const shown = customTagFilter === "all" ? customQuizzes : customQuizzes.filter((r) => r.tag === customTagFilter);
  const list = shown.map((rec) => {
    const id = CUSTOM_PREFIX + rec.id;
    const active = !selecting && activePackage?.id === id;
    const on = picked.has(rec.id);
    const menuOpen = !selecting && customMenuId === rec.id;
    return `
        <div class="customItemWrap${menuOpen ? " menuOpen" : ""}">
          <div class="customRow${selecting ? " selecting" : ""}${on ? " picked" : ""}">
            <button class="packageItem${active ? " active" : ""}" data-pkg="${escapeAttr(id)}" data-rec="${escapeAttr(rec.id)}">
              ${selecting ? `<span class="selBox" aria-hidden="true">${on ? svgIcon("check") : ""}</span>` : ""}
              <span class="pkgTitle">${escapeHtml(rec.title)}</span>
              <span class="pkgMeta">${rec.count} soal \u00B7 ${formatDateShort(rec.savedAt)}${rec.tag ? ` \u00B7 <span class="customTagPill">${escapeHtml(rec.tag)}</span>` : ""}</span>
            </button>
            ${selecting ? "" : `<button type="button" class="resetBtn customMoreBtn${menuOpen ? " active" : ""}" data-custom-menu="${escapeAttr(rec.id)}" aria-expanded="${menuOpen}" aria-label="Opsi lainnya" title="Opsi lainnya">&middot;&middot;&middot;</button>`}
          </div>
          ${menuOpen ? `
          <div class="customActionDrawer">
            <button type="button" class="customActBtn" data-studio-open="${escapeAttr(rec.id)}" data-tip="Edit soal di S.Studio">${svgIcon("pen")} S.Studio</button>
            <button type="button" class="customActBtn" data-tag-custom="${escapeAttr(rec.id)}">${svgIcon("folder")} ${rec.tag ? "Ubah Tag" : "Tambah Tag"}</button>
            <button type="button" class="customActBtn" data-dl-csv="${escapeAttr(rec.id)}">${AI_DL_ICON} CSV</button>
            <button type="button" class="customActBtn" data-dl-quiz="${escapeAttr(rec.id)}">${AI_DL_ICON} .docx</button>
            <button type="button" class="customActBtn" data-dl-soalin="${escapeAttr(rec.id)}">${AI_DL_ICON} .soalin</button>
            <button type="button" class="customActBtn danger" data-del-custom="${escapeAttr(rec.id)}">${svgIcon("trash")} Hapus</button>
          </div>` : ""}
        </div>`;
  }).join("");
  const head = selecting
    ? `<div class="customHead customSelBar">
        <span class="catName">${picked.size} dipilih</span>
        <button class="atBulkBtn" id="customSelAllBtn">${picked.size === customQuizzes.length ? "Kosongkan" : "Pilih semua"}</button>
        <button class="atBulkBtn" id="customSelDelBtn" ${picked.size ? "" : "disabled"}>${svgIcon("trash")} Hapus (${picked.size})</button>
        <button class="atBulkBtn" id="customSelCancelBtn">Batal</button>
      </div>`
    : `<div class="customHead">
        <span class="catName">Custom Quiz (${customQuizzes.length})</span>
        <span class="catMeta">${customQuizzes.length > 1 ? "tekan lama buat select lebih" : "-"}</span>
      </div>`;
  return `
    <div class="categoryGroup">
      ${head}
      ${tagBar}
      ${list}
      <div class="dropGrid">
        <input type="file" id="customInput" accept=".docx,.pdf,.csv,.zip,.soalin" multiple hidden>
        <label class="dropZone" for="customInput">
          <span class="dropIcon">${svgIcon("document")}</span>
          <span class="dropTitle">Tambah kuis custom</span>
          <span class="dropSub">Drag &amp; drop</span>
          <span class="dropFormats"><code>.docx</code><code>.pdf</code><code>.csv</code><code>.zip</code><code>.soalin</code></span>
          <span class="dropGuide">Masukan soal.docx yang <strong>sudah</strong> sesuai template</span>
        </label>
        ${renderAiDropZone()}
      </div>
      ${renderUploadPanel()}
      <a class="templateLink" href="https://drive.google.com/drive/folders/1WSxodjrD3jGzQKj0DBROVTUo7I5iBAun?usp=sharing" target="_blank" rel="noopener">Download template</a>
      ${dropMsg ? `<div class="dropMsg">${markedMsgHtml(dropMsg)}</div>` : ""}
    </div>`;
}

function startCustomSelect(recId) {
  if (!customSelect) customSelect = new Set();
  customSelect.add(recId);
  render();
}

function toggleCustomPick(recId) {
  if (customSelect.has(recId)) customSelect.delete(recId);
  else customSelect.add(recId);
  render();
}

async function deleteSelectedCustoms() {
  const ids = [...customSelect];
  if (!ids.length || !confirm(`Hapus ${ids.length} kuis custom?\nProgresnya ikut hilang.`)) return;
  customSelect = null;
  await deleteCustoms(ids);
}

// Tekan tahan kuis custom memakai SATU timer global, dibatalkan di pointerup/pointercancel
// mana pun. Sengaja tidak per-tombol: DOM baris bisa dibangun ulang di tengah tekanan.
// Klik sisa dari tekan tahan diabaikan; flag di-reset tiap sentuhan baru.
let customPressTimer = 0;
const cancelCustomPress = () => clearTimeout(customPressTimer);
addEventListener("pointerdown", () => { customSuppressClick = false; cancelCustomPress(); }, true);
addEventListener("pointerup", cancelCustomPress, true);
addEventListener("pointercancel", cancelCustomPress, true);
// Jari bergeser lebih dari 10px atau layar di-scroll → tekan tahan dibatalkan.
let customPressX = 0, customPressY = 0;
addEventListener("pointerdown", (e) => { customPressX = e.clientX; customPressY = e.clientY; }, true);
addEventListener("pointermove", (e) => {
  if (Math.hypot(e.clientX - customPressX, e.clientY - customPressY) > 10) cancelCustomPress();
}, true);
addEventListener("scroll", cancelCustomPress, true);
// Tap di luar baris kuis custom dan bar pilih → keluar mode pilih banyak.
document.addEventListener("click", (e) => {
  if (customSelect === null) return;
  if (e.target.closest && e.target.closest(".customRow, .customSelBar")) return;
  customSelect = null;
  render();
});

function getPkgProgressInfo(p) {
  try {
    const raw = localStorage.getItem(`${LS_KEY_PREFIX}__${p.id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.answersMap) return null;
    const ans = Object.values(parsed.answersMap).filter(v => v !== null && v !== undefined && v !== "").length;
    if (!ans || !p.count) return null;
    let correct = typeof parsed.correctCount === "number" ? parsed.correctCount : 0;
    if (typeof parsed.correctCount !== "number" && typeof activePackage !== "undefined" && activePackage && activePackage.id === p.id && Array.isArray(allQuestions) && allQuestions.length) {
      correct = allQuestions.filter(q => {
        if (!q || q.isBroken) return false;
        const a = parsed.answersMap[q.id];
        if (a === undefined || a === null || a === "") return false;
        return q.isIsian ? (typeof isIsianAnswerCorrect !== "function" || isIsianAnswerCorrect(q)) : a === q.answer;
      }).length;
    }
    const pct = Math.min(100, Math.round((ans / p.count) * 100));
    return { ans, answered: ans, correct, total: p.count, pct };
  } catch { return null; }
}

function renderPickerScreen() {
  const streak = typeof getStudyStreak === "function" ? getStudyStreak() : { target: 20, currentStreak: 0, longestStreak: 0, todayCount: 0 };
  const streakPct = streak.target > 0 ? Math.min(100, Math.round((streak.todayCount / streak.target) * 100)) : 0;
  // Cache hasil localStorage per paket sekali saja untuk filter, sort, dan badge.
  const progCache = new Map();
  const getProg = (p) => {
    if (!progCache.has(p.id)) progCache.set(p.id, getPkgProgressInfo(p));
    return progCache.get(p.id);
  };
  const pkgPctVal = (p) => { const pr = getProg(p); return pr ? pr.pct : 0; };
  const grouped = {};
  if (pickerFilter !== "custom") {
    packageManifest.forEach((p) => {
      if (pickerFilter === "incomplete" && pkgPctVal(p) >= 100) return;
      if (!grouped[p.category]) grouped[p.category] = [];
      grouped[p.category].push(p);
    });
  }
  const categories = Object.keys(grouped).sort((a, b) => a.localeCompare(b));
  categories.forEach((cat) => {
    if (pickerSort === "az") grouped[cat].sort((a, b) => a.title.localeCompare(b.title));
    else if (pickerSort === "progress_asc") grouped[cat].sort((a, b) => pkgPctVal(a) - pkgPctVal(b));
  });

  let html = `
    <main class="wrap">
      <div class="pickerTopBar">
        <button type="button" class="menuTriggerBtn" id="drawerOpenBtn" data-tip="Menu (S.Studio, Mode, Pengaturan)" data-tip-pos="bottom" aria-label="Buka menu">${svgIcon("menu")}</button>
        <div class="pickerTopActions">
          <button type="button" class="pickerIconBtn" id="pickerStudioQuickBtn" data-tip="Buka S.Studio" data-tip-pos="bottom" aria-label="Buka S.Studio">${svgIcon("studio")}</button>
          <button type="button" class="pickerIconBtn" id="statsModalBtn" data-tip="Statistik" data-tip-pos="bottom" aria-label="Statistik">${svgIcon("award")}</button>
          <button type="button" class="pickerIconBtn" id="pickerSettingsJump" data-tip="Pengaturan" data-tip-pos="bottom" aria-label="Pengaturan">${svgIcon("settings")}</button>
        </div>
      </div>
      <div class="pickerHeader">
        <h1 class="brandH1">Soalin<span class="brandMark">${svgIcon("brand")}</span></h1>
        <p class="pickerSub">${packageManifest.length ? "Belajar? Kau?" : "Upload file .docx untuk dijadikan kuis."}</p>
      </div>
      <div class="pickerQuickRow">
        ${(activePackage && allQuestions.length) ? `
          <button class="quickActionCard primary" id="pickerContinueBtn">
            <span class="quickActionMeta">
              <span class="quickActionTitle">Lanjutin: ${escapeHtml(activePackage.title)}</span>
              ${(() => { const qs = allQuestions.filter(q => !q.isBroken && !q.isIsian); const ans = qs.filter(q => biasaAnswersMap[q.id] !== undefined && biasaAnswersMap[q.id] !== null).length; const pct = qs.length ? Math.round((ans / qs.length) * 100) : 0; return `<span class="quickActionSub">${ans > 0 ? `${ans}/${qs.length} terjawab (${pct}%)` : `${qs.length} soal`}</span>`; })()}
            </span>
            <span class="quickActionArrow">${svgIcon("chevron-right")}</span>
          </button>` : ""}
        <button class="quickActionCard" id="mpOpenBtn">
          <span class="quickActionMeta">
            <span class="quickActionTitle">${svgIcon("gamepad")} Multiplayer</span>
            <span class="quickActionSub">Mabar lewat kode room</span>
          </span>
          <span class="quickActionArrow">${svgIcon("chevron-right")}</span>
        </button>
        <button class="quickActionCard" id="wrongDrillBtn">
          <span class="quickActionMeta">
            <span class="quickActionTitle">${svgIcon("reset")} Drill Soal Salah</span>
            <span class="quickActionSub">Ulang soal salah lintas paket</span>
          </span>
          <span class="quickActionArrow">${svgIcon("chevron-right")}</span>
        </button>
        <button class="quickActionCard" id="mixedCbtBtn">
          <span class="quickActionMeta">
            <span class="quickActionTitle">${svgIcon("shuffle")} CBT Gabungan</span>
            <span class="quickActionSub">Mix beberapa paket</span>
          </span>
          <span class="quickActionArrow">${svgIcon("chevron-right")}</span>
        </button>
      </div>
      <div class="streakBanner">
        <div class="streakTop">
          <span class="streakMain">Target Hari Ini: <strong class="mono">${streak.todayCount}/${streak.target}</strong> soal</span>
          <span class="streakBadge${streak.currentStreak > 0 ? " active" : ""}">${svgIcon("award")} ${streak.currentStreak} hari streak${streak.longestStreak > streak.currentStreak ? ` · terbaik ${streak.longestStreak}` : ""}</span>
        </div>
        <div class="streakTrack"><div class="streakFill" style="width:${streakPct}%;"></div></div>
      </div>
      <div class="pkgSearchWrap">
        <span class="pkgSearchIcon" aria-hidden="true">${svgIcon("folder")}</span>
        <input type="search" id="pkgSearchInput" class="pkgSearchInput" value="${escapeAttr(pickerSearchQuery)}" placeholder="Cari paket soal atau kategori\u2026" aria-label="Cari paket soal">
      </div>
      <div class="pkgToolbar">
        <div class="pkgFilterChips" role="group" aria-label="Filter paket">
          <button type="button" class="typeFilterChip${pickerFilter === "all" ? " active" : ""}" data-pkg-filter="all">Semua</button>
          <button type="button" class="typeFilterChip${pickerFilter === "incomplete" ? " active" : ""}" data-pkg-filter="incomplete">Belum Selesai</button>
          <button type="button" class="typeFilterChip${pickerFilter === "custom" ? " active" : ""}" data-pkg-filter="custom">Custom</button>
        </div>
        <select id="pkgSortSelect" class="pkgSortSelect" aria-label="Urutkan paket">
          <option value="default"${pickerSort === "default" ? " selected" : ""}>Urutan Default</option>
          <option value="progress_asc"${pickerSort === "progress_asc" ? " selected" : ""}>Progress Terendah</option>
          <option value="az"${pickerSort === "az" ? " selected" : ""}>Nama A–Z</option>
        </select>
      </div>
      <div class="categoryList">
        ${renderCustomCard()}
  `;

  categories.forEach((cat) => {
    const isOpen = expandedCategories.has(cat);
    const pkgs = grouped[cat];
    const hasDevPkg = pkgs.some((p) => p.isDevPkg || (p.tier && p.tier !== "reguler"));
    html += `
      <div class="categoryGroup">
        <button class="categoryHeader${isOpen ? " open" : ""}" data-cat="${escapeAttr(cat)}">
          <span class="catName">${hasDevPkg ? `${svgIcon("dev")} ` : ""}${escapeHtml(cat)}</span>
          <span class="catMeta">${pkgs.length} paket</span>
          <span class="catArrow">${isOpen ? svgIcon("chevron-up") : svgIcon("chevron-down")}</span>
        </button>
        <div class="categoryBody${isOpen ? " open" : ""}">
          ${pkgs.map((p) => `
            <button class="packageItem${activePackage && activePackage.id === p.id ? " active" : ""}" data-pkg="${escapeAttr(p.id)}">
              <span class="pkgTitle">${(p.isDevPkg || (p.tier && p.tier !== "reguler")) ? `${svgIcon("dev")} ` : ""}${escapeHtml(p.title)}</span>
              ${(() => { const pr = getProg(p); return `<span class="pkgMeta">${p.count} soal${p.convertedAt ? " \u00B7 " + formatDateShort(p.convertedAt) : ""}${pr ? ` <span class="pkgProgBadge${pr.pct >= 100 ? " done" : ""}">${pr.ans}/${pr.total} (${pr.pct}%)</span>` : ""}</span>`; })()}
            </button>
          `).join("")}
        </div>
      </div>
    `;
  });

  html += `</div>`;
  if (allQuestions.length) {
    html += `<button class="pickerCloseBtn iconBtn" id="pickerCloseBtn" title="Kembali ke paket saat ini" aria-label="Kembali ke paket saat ini">${svgIcon("chevron-left")} <span class="lbl">Kembali ke paket saat ini</span></button>`;
  }
  html += `</main>`;
  if (typeof adminGateOpen !== "undefined" && adminGateOpen) {
    html += `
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
      </div>`;
  }
  if (typeof tagModalId !== "undefined" && tagModalId) {
    const tagRec = customRec(tagModalId);
    if (tagRec) {
      html += `
        <div class="kbdModalBackdrop" id="tagModalBackdrop" role="dialog" aria-modal="true" aria-labelledby="tagModalTitle">
          <div class="kbdModal adminGateModal">
            <div class="kbdModalHead">
              <span id="tagModalTitle">Ubah folder / tag</span>
              <button type="button" class="kbdModalClose" id="tagModalCloseBtn" aria-label="Tutup">&times;</button>
            </div>
            <input id="tagModalInput" class="adminGateInput" type="text" value="${escapeAttr(tagRec.tag || "")}" placeholder="Nama folder / tag (kosongkan untuk hapus)\u2026" />
            <div class="adminGateActions">
              <button type="button" class="atBulkBtn" id="tagModalCancelBtn">Batal</button>
              <button type="button" class="atBulkBtn adminGateSubmitBtn" id="tagModalSubmitBtn">Simpan</button>
            </div>
          </div>
        </div>`;
    }
  }
  if (typeof mixedCbtOpen !== "undefined" && mixedCbtOpen) {
    const allPkgs = [
      ...packageManifest.map((p) => ({ ...p, remote: true })),
      ...customQuizzes.map((r) => customPkg(r)),
    ];
    const pkgRows = allPkgs.map((p) => {
      const checked = mixedCbtSelected.has(p.id) ? " checked" : "";
      return `<label class="mixPkgItem"><input type="checkbox" class="mixPkgChk" value="${escapeAttr(p.id)}"${checked}><span>${escapeHtml(p.title)}</span><span class="pkgMeta">${escapeHtml(p.category || "")}</span></label>`;
    }).join("");
    html += `
      <div class="kbdModalBackdrop" id="mixedCbtBackdrop">
        <div class="kbdModal mixModal" role="dialog" aria-modal="true" aria-labelledby="mixedCbtTitle">
          <div class="kbdModalHead">
            <span id="mixedCbtTitle">${svgIcon("shuffle")} CBT Gabungan</span>
            <button type="button" class="kbdModalClose" id="mixedCbtCloseBtn" aria-label="Tutup">${svgIcon("close")}</button>
          </div>
          <p class="adminGateDesc">Pilih minimal 2 paket soal untuk digabung ke satu sesi CBT.</p>
          <div class="mixPkgList">${pkgRows || "<p class='mpSub'>Belum ada paket.</p>"}</div>
          <div class="mixCfgRow">
            <label class="mixCfgField"><span>Jumlah soal</span><select id="mixedCbtCountSel">${[20, 50, 100, 150].map(n => `<option value="${n}"${mixedCbtCount === n ? " selected" : ""}>${n} soal</option>`).join("")}</select></label>
            <label class="mixCfgField"><span>Durasi</span><select id="mixedCbtMinSel">${[30, 60, 90, 120, 180].map(m => `<option value="${m}"${mixedCbtMinutes === m ? " selected" : ""}>${m} menit</option>`).join("")}</select></label>
          </div>
          <p class="adminGateErr" id="mixedCbtErr"></p>
          <div class="adminGateActions">
            <button type="button" class="atBulkBtn" id="mixedCbtCancelBtn">Batal</button>
            <button type="button" class="atBulkBtn adminGateSubmitBtn" id="mixedCbtStartBtn" ${mixedCbtSelected.size < 2 ? "disabled" : ""}>Mulai CBT (${mixedCbtSelected.size})</button>
          </div>
        </div>
      </div>`;
  }
  if (typeof statsModalOpen !== "undefined" && statsModalOpen && typeof computeGlobalStats === "function") {
    const st = computeGlobalStats();
    const catRows = st.categories.map((c) => `
      <div class="statsCatRow">
        <div class="statsCatHead"><span>${escapeHtml(c.cat)}</span><span class="mono">${c.correct}/${c.answered} (${c.pct}%)</span></div>
        <div class="streakTrack"><div class="streakFill" style="width:${c.pct}%;"></div></div>
      </div>`).join("");
    const histRows = st.examHistory.map((h) => `
      <div class="statsHistRow">
        <span class="statsHistTitle">${escapeHtml(h.pkgTitle)} · ${escapeHtml(h.mode || "")}</span>
        <span class="mono">${h.correct}/${h.total} (${h.pct}%)</span>
      </div>`).join("");
    html += `
      <div class="kbdModalBackdrop" id="statsModalBackdrop">
        <div class="kbdModal mixModal" role="dialog" aria-modal="true" aria-labelledby="statsModalTitle">
          <div class="kbdModalHead">
            <span id="statsModalTitle">${svgIcon("award")} Statistik Belajar</span>
            <button type="button" class="kbdModalClose" id="statsModalCloseBtn" aria-label="Tutup">${svgIcon("close")}</button>
          </div>
          <div class="statsKpiGrid">
            <div class="statsKpiCard"><span class="statsKpiVal mono">${st.totalAnswered}</span><span class="statsKpiLbl">Total Dijawab</span></div>
            <div class="statsKpiCard"><span class="statsKpiVal mono">${st.overallPct}%</span><span class="statsKpiLbl">Akurasi</span></div>
          </div>
          <div class="settingsGroupLabel">Akurasi per kategori</div>
          <div class="statsList">${catRows || "<p class='mpSub'>Belum ada data latihan.</p>"}</div>
          <div class="settingsGroupLabel">Riwayat ujian terakhir</div>
          <div class="statsList">${histRows || "<p class='mpSub'>Belum ada riwayat ujian.</p>"}</div>
        </div>
      </div>`;
  }

  return html;
}

function attachPickerHandlers() {
  app.querySelectorAll(".categoryHeader[data-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cat = btn.dataset.cat;
      if (expandedCategories.has(cat)) expandedCategories.delete(cat);
      else expandedCategories.add(cat);
      render();
    });
  });
  app.querySelectorAll(".packageItem[data-pkg]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (customSuppressClick) { customSuppressClick = false; return; }
      if (customSelect !== null) { if (btn.dataset.rec) toggleCustomPick(btn.dataset.rec); return; }
      const pkg = isCustomId(btn.dataset.pkg) ? customPkg(customRec(btn.dataset.pkg.slice(CUSTOM_PREFIX.length))) : packageManifest.find((p) => p.id === btn.dataset.pkg);
      if (!pkg) return;
      const proceed = async () => {
        customSelect = null;
        await selectPackage(pkg);
        pickerOpen = false;
        render();
      };
      if (theme === "p5") {
        btn.classList.add("p5WiggleSelect");
        setTimeout(proceed, 220);
      } else {
        await proceed();
      }
    });
  });
  const closeBtn = document.getElementById("pickerCloseBtn");
  if (closeBtn) closeBtn.addEventListener("click", () => { customSelect = null; pickerOpen = false; render(); });
  const continueBtn = document.getElementById("pickerContinueBtn");
  if (continueBtn) continueBtn.addEventListener("click", () => { customSelect = null; pickerOpen = false; render(); });

  app.querySelectorAll(".dailyTargetBtn[data-daily-target]").forEach((btn) => {
    btn.addEventListener("click", () => { setDailyTarget(Number(btn.dataset.dailyTarget)); render(); });
  });
  app.querySelectorAll("[data-pkg-filter]").forEach((btn) => {
    btn.addEventListener("click", () => { pickerFilter = btn.dataset.pkgFilter || "all"; render(); });
  });
  const pkgSortSelect = document.getElementById("pkgSortSelect");
  if (pkgSortSelect) pkgSortSelect.addEventListener("change", () => { pickerSort = pkgSortSelect.value || "default"; render(); });
  const pkgSearchInput = document.getElementById("pkgSearchInput");
  const applyPkgSearch = (raw) => {
    pickerSearchQuery = raw || "";
    const q = pickerSearchQuery.trim().toLowerCase();
    app.querySelectorAll(".categoryGroup").forEach((grp) => {
      const items = [...grp.querySelectorAll(".packageItem")];
      if (!items.length) return;
      let visibleCount = 0;
      items.forEach((it) => {
        const match = !q || (it.textContent || "").toLowerCase().includes(q);
        const row = it.closest(".customRow") || it;
        row.style.display = match ? "" : "none";
        if (match) visibleCount++;
      });
      const body = grp.querySelector(".categoryBody");
      const header = grp.querySelector(".categoryHeader");
      if (header && body) {
        if (q) {
          grp.style.display = visibleCount > 0 ? "" : "none";
          body.classList.toggle("open", visibleCount > 0);
        } else {
          grp.style.display = "";
          const cat = header.dataset.cat;
          body.classList.toggle("open", expandedCategories.has(cat));
        }
      }
    });
  };
  if (pkgSearchInput) {
    pkgSearchInput.addEventListener("input", () => applyPkgSearch(pkgSearchInput.value));
    if (pickerSearchQuery) applyPkgSearch(pkgSearchInput.value);
  }
  attachAnswertoneHandlers();

  app.querySelectorAll("[data-del-custom]").forEach((btn) => btn.addEventListener("click", () => deleteCustom(btn.dataset.delCustom)));
  // Tekan tahan (±500 ms) baris kuis custom → mode pilih banyak, kuis itu langsung terpilih.
  app.querySelectorAll(".customRow .packageItem[data-rec]").forEach((btn) => {
    btn.addEventListener("pointerdown", () => {
      customPressTimer = setTimeout(() => { customSuppressClick = true; startCustomSelect(btn.dataset.rec); }, 500);
    });
    btn.addEventListener("pointerleave", cancelCustomPress);
    btn.addEventListener("contextmenu", (e) => e.preventDefault()); // menu konteks Android saat tekan lama
  });
  const selAllBtn = document.getElementById("customSelAllBtn");
  if (selAllBtn) selAllBtn.addEventListener("click", () => {
    customSelect = customSelect.size === customQuizzes.length ? new Set() : new Set(customQuizzes.map((r) => r.id));
    render();
  });
  const selDelBtn = document.getElementById("customSelDelBtn");
  if (selDelBtn) selDelBtn.addEventListener("click", deleteSelectedCustoms);
  const selCancelBtn = document.getElementById("customSelCancelBtn");
  if (selCancelBtn) selCancelBtn.addEventListener("click", () => { customSelect = null; render(); });

  const mpOpenBtn = document.getElementById("mpOpenBtn");
  if (mpOpenBtn) mpOpenBtn.addEventListener("click", () => {
    mpScreen = "join";
    mpError = "";
    render();
  });

  const themeModeToggleBtn = document.getElementById("themeModeToggleBtn");
  if (themeModeToggleBtn) themeModeToggleBtn.addEventListener("click", () => {
    themeMenuOpen = !themeMenuOpen;
    render();
  });
  document.querySelectorAll(".themeModeOption").forEach((btn) => {
    btn.addEventListener("click", () => {
      setTheme(btn.getAttribute("data-theme-value"));
      themeMenuOpen = false;
      render();
    });
  });

  const exportBtn = document.getElementById("exportBackupBtn");
  if (exportBtn) exportBtn.addEventListener("click", () => exportBackupJson());
  const importInput = document.getElementById("importBackupInput");
  if (importInput) importInput.addEventListener("change", async () => {
    const f = importInput.files && importInput.files[0];
    importInput.value = "";
    if (!f) return;
    try { await importBackupJson(f); }
    catch (err) { alert("Gagal memulihkan backup: " + err.message); }
  });

  app.querySelectorAll(".textSizeBtn[data-text-size]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setTextSize(btn.dataset.textSize);
      render();
    });
  });
  const volumeSlider = document.getElementById("volumeSlider");
  if (volumeSlider) volumeSlider.addEventListener("input", () => {
    const v = parseInt(volumeSlider.value, 10) / 100;
    setVolume(Number.isNaN(v) ? 1 : v);
    // Update label langsung tanpa render ulang, biar slider gak "lompat" pas ditarik.
    const valEl = document.getElementById("volumeVal");
    if (valEl) valEl.textContent = `${Math.round(volume * 100)}%`;
  });

  const adminToggleBtn = document.getElementById("adminModeToggleBtn");
  if (adminToggleBtn) adminToggleBtn.addEventListener("click", async () => {
    if (isAdminMode()) {
      await disableAdminMode();
      render();
    } else {
      adminGateOpen = true;
      render();
      setTimeout(() => {
        const inp = document.getElementById("adminGateInput");
        if (inp) inp.focus();
      }, 50);
    }
  });


  const settingsOptShuffleBtn = document.getElementById("settingsOptShuffleBtn");
  if (settingsOptShuffleBtn && typeof setOptShuffle === "function") settingsOptShuffleBtn.addEventListener("click", () => {
    setOptShuffle(!optShuffleOn);
    render();
  });

  const wrongDrillBtn = document.getElementById("wrongDrillBtn");
  if (wrongDrillBtn && typeof startWrongDrill === "function") wrongDrillBtn.addEventListener("click", () => startWrongDrill());

  const mixedCbtBtn = document.getElementById("mixedCbtBtn");
  if (mixedCbtBtn) mixedCbtBtn.addEventListener("click", () => { mixedCbtOpen = true; render(); });
  const closeMixedCbt = () => { mixedCbtOpen = false; render(); if (typeof releaseModalFocus === "function") releaseModalFocus(); };
  const mixedCbtBackdrop = document.getElementById("mixedCbtBackdrop");
  if (mixedCbtBackdrop) {
    mixedCbtBackdrop.addEventListener("click", (e) => { if (e.target === mixedCbtBackdrop) closeMixedCbt(); });
    const dlg = mixedCbtBackdrop.querySelector(".kbdModal");
    if (dlg && typeof trapModalFocus === "function") trapModalFocus(dlg, document.getElementById("mixedCbtCloseBtn"));
  }
  const mixedCbtCloseBtn = document.getElementById("mixedCbtCloseBtn");
  if (mixedCbtCloseBtn) mixedCbtCloseBtn.addEventListener("click", closeMixedCbt);
  const mixedCbtCancelBtn = document.getElementById("mixedCbtCancelBtn");
  if (mixedCbtCancelBtn) mixedCbtCancelBtn.addEventListener("click", closeMixedCbt);
  app.querySelectorAll(".mixPkgChk").forEach((chk) => {
    chk.addEventListener("change", () => {
      if (chk.checked) mixedCbtSelected.add(chk.value);
      else mixedCbtSelected.delete(chk.value);
      const startBtn = document.getElementById("mixedCbtStartBtn");
      if (startBtn) {
        startBtn.disabled = mixedCbtSelected.size < 2;
        startBtn.textContent = `Mulai CBT (${mixedCbtSelected.size})`;
      }
    });
  });
  const mixedCbtCountSel = document.getElementById("mixedCbtCountSel");
  if (mixedCbtCountSel) mixedCbtCountSel.addEventListener("change", () => { mixedCbtCount = Number(mixedCbtCountSel.value) || 50; });
  const mixedCbtMinSel = document.getElementById("mixedCbtMinSel");
  if (mixedCbtMinSel) mixedCbtMinSel.addEventListener("change", () => { mixedCbtMinutes = Number(mixedCbtMinSel.value) || 90; });
  const mixedCbtStartBtn = document.getElementById("mixedCbtStartBtn");
  if (mixedCbtStartBtn && typeof startMixedCbt === "function") mixedCbtStartBtn.addEventListener("click", async () => {
    const err = document.getElementById("mixedCbtErr");
    const allPkgs = [
      ...packageManifest.map((p) => ({ ...p, remote: true })),
      ...customQuizzes.map((r) => customPkg(r)),
    ];
    const picked = allPkgs.filter((p) => mixedCbtSelected.has(p.id));
    mixedCbtStartBtn.disabled = true;
    mixedCbtStartBtn.textContent = "Memuat…";
    try {
      await startMixedCbt(picked, mixedCbtCount, mixedCbtMinutes * 60);
      mixedCbtOpen = false;
    } catch (e) {
      if (err) err.textContent = e.message;
      mixedCbtStartBtn.disabled = false;
      mixedCbtStartBtn.textContent = `Mulai CBT (${mixedCbtSelected.size})`;
    }
  });


  app.querySelectorAll("[data-custom-menu]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.customMenu;
      customMenuId = customMenuId === id ? null : id;
      render();
    });
  });
  app.querySelectorAll("[data-custom-tag]").forEach((btn) => {
    btn.addEventListener("click", () => { customTagFilter = btn.dataset.customTag || "all"; render(); });
  });
  app.querySelectorAll("[data-tag-custom]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const rec = customRec(btn.dataset.tagCustom);
      if (!rec) return;
      tagModalId = rec.id;
      render();
      setTimeout(() => {
        const inp = document.getElementById("tagModalInput");
        if (inp) { inp.focus(); inp.select(); }
      }, 0);
    });
  });

  const tagBackdrop = document.getElementById("tagModalBackdrop");
  const closeTagModal = () => { tagModalId = null; render(); if (typeof releaseModalFocus === "function") releaseModalFocus(); };
  if (tagBackdrop) {
    tagBackdrop.addEventListener("click", (e) => {
      if (e.target === tagBackdrop) closeTagModal();
    });
    const dlg = tagBackdrop.querySelector(".kbdModal");
    if (dlg && typeof trapModalFocus === "function") trapModalFocus(dlg, document.getElementById("tagModalInput"));
  }
  const tagCloseBtn = document.getElementById("tagModalCloseBtn");
  if (tagCloseBtn) tagCloseBtn.addEventListener("click", closeTagModal);
  const tagCancelBtn = document.getElementById("tagModalCancelBtn");
  if (tagCancelBtn) tagCancelBtn.addEventListener("click", closeTagModal);
  const submitTagModal = async () => {
    const inp = document.getElementById("tagModalInput");
    if (!inp || !tagModalId) return;
    const id = tagModalId;
    tagModalId = null;
    await setCustomTag(id, inp.value);
    render();
    if (typeof releaseModalFocus === "function") releaseModalFocus();
  };
  const tagSubmitBtn = document.getElementById("tagModalSubmitBtn");
  if (tagSubmitBtn) tagSubmitBtn.addEventListener("click", submitTagModal);
  const tagModalInput = document.getElementById("tagModalInput");
  if (tagModalInput) tagModalInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitTagModal();
    else if (e.key === "Escape") closeTagModal();
  });
  app.querySelectorAll("[data-dl-csv]").forEach((btn) => {
    btn.addEventListener("click", () => downloadQuizCsvById(btn.dataset.dlCsv));
  });

  const pickerSettingsJump = document.getElementById("pickerSettingsJump");
  if (pickerSettingsJump) pickerSettingsJump.addEventListener("click", () => { settingsOpen = true; studioOpen = false; pickerOpen = false; render(); });
  const settingsKbdHelpBtn = document.getElementById("settingsKbdHelpBtn");
  if (settingsKbdHelpBtn && typeof toggleKbdHelpModal === "function") settingsKbdHelpBtn.addEventListener("click", () => toggleKbdHelpModal());
  const drawerOpenBtn = document.getElementById("drawerOpenBtn");
  if (drawerOpenBtn) drawerOpenBtn.addEventListener("click", () => { drawerOpen = true; render(); });
  const pickerStudioQuickBtn = document.getElementById("pickerStudioQuickBtn");
  if (pickerStudioQuickBtn) pickerStudioQuickBtn.addEventListener("click", () => { if (typeof openStudioHome === "function") openStudioHome(); });
  app.querySelectorAll("[data-studio-open]").forEach((btn) => {
    btn.addEventListener("click", () => { if (typeof openStudioQuiz === "function") openStudioQuiz(btn.dataset.studioOpen); });
  });
  const statsModalBtn = document.getElementById("statsModalBtn");
  if (statsModalBtn) statsModalBtn.addEventListener("click", () => { statsModalOpen = true; render(); });
  const closeStats = () => { statsModalOpen = false; render(); if (typeof releaseModalFocus === "function") releaseModalFocus(); };
  const statsBackdrop = document.getElementById("statsModalBackdrop");
  if (statsBackdrop) {
    statsBackdrop.addEventListener("click", (e) => { if (e.target === statsBackdrop) closeStats(); });
    const dlg = statsBackdrop.querySelector(".kbdModal");
    if (dlg && typeof trapModalFocus === "function") trapModalFocus(dlg, document.getElementById("statsModalCloseBtn"));
  }
  const statsCloseBtn = document.getElementById("statsModalCloseBtn");
  if (statsCloseBtn) statsCloseBtn.addEventListener("click", closeStats);

  const adminBackdrop = document.getElementById("adminGateBackdrop");
  const closeAdminGate = () => { adminGateOpen = false; render(); if (typeof releaseModalFocus === "function") releaseModalFocus(); };
  if (adminBackdrop) {
    adminBackdrop.addEventListener("click", (e) => {
      if (e.target === adminBackdrop) closeAdminGate();
    });
    const dlg = adminBackdrop.querySelector(".kbdModal");
    if (dlg && typeof trapModalFocus === "function") trapModalFocus(dlg, document.getElementById("adminGateInput"));
  }
  const adminCloseBtn = document.getElementById("adminGateCloseBtn");
  if (adminCloseBtn) adminCloseBtn.addEventListener("click", closeAdminGate);
  const adminCancelBtn = document.getElementById("adminGateCancelBtn");
  if (adminCancelBtn) adminCancelBtn.addEventListener("click", closeAdminGate);

  const submitAdminGate = async () => {
    const inp = document.getElementById("adminGateInput");
    const err = document.getElementById("adminGateErr");
    const btn = document.getElementById("adminGateSubmitBtn");
    if (!inp || !err || !btn) return;
    if (!window.crypto || !crypto.subtle) {
      err.textContent = "Butuh HTTPS atau localhost (Web Crypto tidak tersedia).";
      return;
    }
    btn.disabled = true;
    btn.textContent = "Memeriksa\u2026";
    let ok = false;
    try { ok = await verifyAdminPassword(inp.value); } catch { /* noop */ }
    btn.disabled = false;
    btn.textContent = "Masuk";
    if (ok) {
      adminGateOpen = false;
      await enableAdminMode();
      render();
      if (typeof releaseModalFocus === "function") releaseModalFocus();
    } else {
      inp.classList.add("error");
      err.textContent = "Lu bukan admin";
      setTimeout(() => inp.classList.remove("error"), 400);
      inp.focus();
    }
  };
  const adminSubmitBtn = document.getElementById("adminGateSubmitBtn");
  if (adminSubmitBtn) adminSubmitBtn.addEventListener("click", submitAdminGate);
  const adminGateInput = document.getElementById("adminGateInput");
  if (adminGateInput) adminGateInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitAdminGate();
    else if (e.key === "Escape") closeAdminGate();
  });
}
