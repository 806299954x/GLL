import {
  HAS_SISTER_VALUES,
  PROGRESS_STATUSES,
  filterGames,
  getDisplayImages,
  getNavigationGroups,
  getProgressLabel,
  getStats,
  normalizeProgressStatus
} from "../shared/catalog.mjs";
import {
  getGameSelectionState,
  getInitialSelection,
  getNavigationSelectionState,
  getResultNotice,
  getViewTitle,
  parseCharacterLines,
  stringifyCharacterLines,
  toGameForm,
  toTagInput
} from "./view-state.mjs";

const api = window.galgameLibrary;
let catalog = { version: 1, games: [], tags: [], gameTags: [] };
let activeFilter = { kind: "all" };
let selectedGameId = "";
let importCandidates = [];
let bulkDeleteMode = false;
let selectedDeleteIds = new Set();
let isImporting = false;
let isDetailOpen = false;
let contextMenuGameId = "";
let collectionPromptGameId = "";
const runningGames = new Map();

const els = {
  appShell: document.querySelector("#appShell"),
  library: document.querySelector(".library"),
  mainNav: document.querySelector("#mainNav"),
  progressNav: document.querySelector("#progressNav"),
  companyNav: document.querySelector("#companyNav"),
  collectionNav: document.querySelector("#collectionNav"),
  sisterNav: document.querySelector("#sisterNav"),
  brandButton: document.querySelector("#brandButton"),
  brandMark: document.querySelector("#brandMark"),
  brandName: document.querySelector("#brandName"),
  brandSubtitle: document.querySelector("#brandSubtitle"),
  viewTitle: document.querySelector("#viewTitle"),
  librarySummary: document.querySelector("#librarySummary"),
  searchInput: document.querySelector("#searchInput"),
  profileButton: document.querySelector("#profileButton"),
  heroSection: document.querySelector("#heroSection"),
  recentRow: document.querySelector("#recentRow"),
  gameGrid: document.querySelector("#gameGrid"),
  emptyState: document.querySelector("#emptyState"),
  detailPanel: document.querySelector("#detailPanel"),
  addGameButton: document.querySelector("#addGameButton"),
  batchImportButton: document.querySelector("#batchImportButton"),
  collapseButton: document.querySelector("#collapseButton"),
  dialog: document.querySelector("#gameDialog"),
  form: document.querySelector("#gameForm"),
  dialogTitle: document.querySelector("#dialogTitle"),
  closeDialogButton: document.querySelector("#closeDialogButton"),
  cancelDialogButton: document.querySelector("#cancelDialogButton"),
  deleteGameButton: document.querySelector("#deleteGameButton"),
  toast: document.querySelector("#toast"),
  importDialog: document.querySelector("#importDialog"),
  closeImportButton: document.querySelector("#closeImportButton"),
  cancelImportButton: document.querySelector("#cancelImportButton"),
  chooseImportRootButton: document.querySelector("#chooseImportRootButton"),
  selectImportCandidatesButton: document.querySelector("#selectImportCandidatesButton"),
  clearImportCandidatesButton: document.querySelector("#clearImportCandidatesButton"),
  confirmImportButton: document.querySelector("#confirmImportButton"),
  importSummary: document.querySelector("#importSummary"),
  importList: document.querySelector("#importList"),
  bulkDeleteModeButton: document.querySelector("#bulkDeleteModeButton"),
  bulkDeleteBar: document.querySelector("#bulkDeleteBar"),
  bulkDeleteCount: document.querySelector("#bulkDeleteCount"),
  confirmBulkDeleteButton: document.querySelector("#confirmBulkDeleteButton"),
  cancelBulkDeleteButton: document.querySelector("#cancelBulkDeleteButton"),
  selectVisibleButton: document.querySelector("#selectVisibleButton"),
  clearBulkSelectionButton: document.querySelector("#clearBulkSelectionButton"),
  backToTopButton: document.querySelector("#backToTopButton"),
  preferencesDialog: document.querySelector("#preferencesDialog"),
  preferencesForm: document.querySelector("#preferencesForm"),
  closePreferencesButton: document.querySelector("#closePreferencesButton"),
  cancelPreferencesButton: document.querySelector("#cancelPreferencesButton"),
  pickAvatarButton: document.querySelector("#pickAvatarButton"),
  openUserDataButton: document.querySelector("#openUserDataButton"),
  exportArchiveButton: document.querySelector("#exportArchiveButton"),
  importArchiveButton: document.querySelector("#importArchiveButton"),
  betaDialog: document.querySelector("#betaDialog"),
  betaForm: document.querySelector("#betaForm"),
  gameContextMenu: document.querySelector("#gameContextMenu"),
  collectionDialog: document.querySelector("#collectionDialog"),
  collectionForm: document.querySelector("#collectionForm"),
  collectionNameInput: document.querySelector("#collectionNameInput"),
  closeCollectionButton: document.querySelector("#closeCollectionButton"),
  cancelCollectionButton: document.querySelector("#cancelCollectionButton")
};

const fields = {
  id: document.querySelector("#gameId"),
  title: document.querySelector("#titleInput"),
  company: document.querySelector("#companyInput"),
  releaseDate: document.querySelector("#releaseDateInput"),
  installPath: document.querySelector("#installPathInput"),
  executablePath: document.querySelector("#executablePathInput"),
  coverPath: document.querySelector("#coverPathInput"),
  heroImagePath: document.querySelector("#heroImagePathInput"),
  thumbnailPath: document.querySelector("#thumbnailPathInput"),
  progressStatus: document.querySelector("#progressStatusInput"),
  hasSister: document.querySelector("#hasSisterInput"),
  personalCollections: document.querySelector("#collectionsInput"),
  illustrators: document.querySelector("#illustratorsInput"),
  characters: document.querySelector("#charactersInput"),
  playTimeMinutes: document.querySelector("#playTimeInput"),
  isFavorite: document.querySelector("#favoriteInput")
};

const prefFields = {
  shelfName: document.querySelector("#shelfNameInput"),
  shelfSubtitle: document.querySelector("#shelfSubtitleInput"),
  avatarPath: document.querySelector("#avatarPathInput")
};

await boot();

async function boot() {
  fields.progressStatus.innerHTML = PROGRESS_STATUSES.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(getProgressLabel(status))}</option>`).join("");
  catalog = await api.loadCatalog();
  selectedGameId = getInitialSelection(catalog, activeFilter);
  bindEvents();
  render();
  showBetaNoticeIfNeeded();
}

function bindEvents() {
  els.addGameButton.addEventListener("click", () => openGameDialog());
  els.batchImportButton.addEventListener("click", openImportDialog);
  els.brandButton.addEventListener("click", openPreferencesDialog);
  els.profileButton.addEventListener("click", openPreferencesDialog);
  els.collapseButton.addEventListener("click", () => els.appShell.classList.toggle("collapsed"));
  document.addEventListener("click", closeContextMenu);
  window.addEventListener("blur", closeContextMenu);
  els.searchInput.addEventListener("input", handleSearchInput);
  document.querySelector("[data-filter-shortcut='recent']")?.addEventListener("click", () => {
    const state = getNavigationSelectionState(catalog, { kind: "all" }, selectedGameId);
    activeFilter = state.activeFilter;
    selectedGameId = state.selectedGameId;
    els.searchInput.value = state.search;
    isDetailOpen = state.isDetailOpen;
    render();
    scrollLibraryTop();
  });
  els.closeDialogButton.addEventListener("click", closeDialog);
  els.cancelDialogButton.addEventListener("click", closeDialog);
  els.form.addEventListener("submit", saveCurrentForm);
  els.deleteGameButton.addEventListener("click", deleteCurrentGame);
  els.closeImportButton.addEventListener("click", closeImportDialog);
  els.cancelImportButton.addEventListener("click", closeImportDialog);
  els.chooseImportRootButton.addEventListener("click", scanImportRoot);
  els.selectImportCandidatesButton.addEventListener("click", () => setImportSelection(true));
  els.clearImportCandidatesButton.addEventListener("click", () => setImportSelection(false));
  els.confirmImportButton.addEventListener("click", importSelectedCandidates);
  els.bulkDeleteModeButton.addEventListener("click", toggleBulkDeleteMode);
  els.confirmBulkDeleteButton.addEventListener("click", deleteSelectedGames);
  els.cancelBulkDeleteButton.addEventListener("click", () => setBulkDeleteMode(false));
  els.selectVisibleButton.addEventListener("click", selectVisibleGames);
  els.clearBulkSelectionButton.addEventListener("click", () => {
    selectedDeleteIds.clear();
    render();
  });
  els.backToTopButton.addEventListener("click", () => els.library.scrollTo({ top: 0, behavior: "smooth" }));
  els.library.addEventListener("scroll", () => {
    els.backToTopButton.hidden = els.library.scrollTop < 420;
  });
  document.querySelector("#pickInstallButton").addEventListener("click", async () => setPickedPath(fields.installPath, await api.pickFolder()));
  document.querySelector("#pickExeButton").addEventListener("click", async () => setPickedPath(fields.executablePath, await api.pickExecutable()));
  document.querySelector("#pickCoverButton").addEventListener("click", async () => setPickedPath(fields.coverPath, await api.pickCover()));
  document.querySelector("#pickHeroButton").addEventListener("click", async () => setPickedPath(fields.heroImagePath, await api.pickHeroImage()));
  document.querySelector("#pickThumbnailButton").addEventListener("click", async () => setPickedPath(fields.thumbnailPath, await api.pickThumbnail()));
  els.closePreferencesButton.addEventListener("click", closePreferencesDialog);
  els.cancelPreferencesButton.addEventListener("click", closePreferencesDialog);
  els.preferencesForm.addEventListener("submit", savePreferences);
  els.pickAvatarButton.addEventListener("click", async () => setPickedPath(prefFields.avatarPath, await api.pickAvatar()));
  els.openUserDataButton.addEventListener("click", openUserDataDirectory);
  els.exportArchiveButton.addEventListener("click", exportArchive);
  els.importArchiveButton.addEventListener("click", importArchive);
  els.betaForm.addEventListener("submit", confirmBetaNotice);
  els.closeCollectionButton.addEventListener("click", closeCollectionDialog);
  els.cancelCollectionButton.addEventListener("click", closeCollectionDialog);
  els.collectionForm.addEventListener("submit", saveCollectionFromPrompt);
  els.gameContextMenu.addEventListener("click", (event) => event.stopPropagation());
}

function render() {
  const games = getVisibleGames();
  const activeGames = getActiveGames();
  selectedDeleteIds = new Set([...selectedDeleteIds].filter((id) => activeGames.some((game) => game.id === id)));
  if (!selectedGameId || !activeGames.some((game) => game.id === selectedGameId)) {
    selectedGameId = games[0]?.id ?? activeGames[0]?.id ?? "";
  }
  if (!selectedGameId) isDetailOpen = false;

  renderNavigation();
  renderPreferences();
  renderSummary();
  renderHero();
  renderRecent();
  renderGames(games);
  renderDetails();
  renderBulkDeleteControls();
  els.appShell.classList.toggle("detail-open", isDetailOpen);
  els.appShell.classList.toggle("detail-closed", !isDetailOpen);
  els.confirmImportButton.disabled = isImporting;
  els.confirmImportButton.textContent = isImporting ? "导入中..." : "导入已勾选";
  els.viewTitle.textContent = getViewTitle(activeFilter);
}

function renderNavigation() {
  const groups = getNavigationGroups(catalog);
  const stats = getStats(catalog);
  els.mainNav.innerHTML = navButton("⌂", "全部作品", stats.total, { kind: "all" });
  els.progressNav.innerHTML = navGroup(groups.progresses, "progress", progressIcon, (item) => item.value);
  els.companyNav.innerHTML = navGroup(groups.companies, "company", companyIcon);
  els.collectionNav.innerHTML = navGroup(groups.collections, "collection", collectionIcon);
  els.sisterNav.innerHTML = navGroup(groups.sister.map((item) => ({ ...item, label: sisterLabel(item.label) })), "sister", sisterIcon, (item) => sisterValue(item.label));

  document.querySelectorAll("[data-filter-kind]").forEach((button) => {
    button.addEventListener("click", () => {
      const filter = {
        kind: button.dataset.filterKind,
        value: button.dataset.filterValue || undefined
      };
      const state = getNavigationSelectionState(catalog, filter, selectedGameId);
      activeFilter = state.activeFilter;
      selectedGameId = state.selectedGameId;
      els.searchInput.value = state.search;
      isDetailOpen = state.isDetailOpen;
      render();
      scrollLibraryTop();
    });
  });
}

function renderPreferences() {
  const preferences = getPreferences();
  els.brandName.textContent = preferences.shelfName;
  els.brandSubtitle.textContent = preferences.shelfSubtitle;
  els.brandMark.textContent = preferences.shelfName.slice(0, 1) || "葉";
  els.profileButton.innerHTML = preferences.avatarPath
    ? `<img src="${escapeHtml(fileUrl(preferences.avatarPath))}" alt="${escapeHtml(preferences.shelfName)}" />`
    : `<span>${escapeHtml((preferences.shelfName || "葉").slice(0, 1))}</span>`;
}

function renderSummary() {
  const activeGames = getActiveGames();
  const totalMinutes = activeGames.reduce((sum, game) => sum + (Number(game.playTimeMinutes) || 0), 0);
  els.librarySummary.textContent = `${activeGames.length} 部作品 · ${formatHours(totalMinutes)} 小时游玩时长`;
}

function renderHero() {
  const game = getSelectedGame() ?? getActiveGames()[0];
  if (!game) {
    els.heroSection.innerHTML = `
      <article class="hero-card placeholder-hero">
        <div>
          <p class="status-badge">Private Archive</p>
          <h3>你的书架还在等待第一部作品</h3>
          <p>导入封面、横幅和角色头像后，这里会变成私人视觉小说档案页。</p>
        </div>
      </article>
    `;
    return;
  }

  const images = getDisplayImages(game);
  const heroBackground = images.hero || images.cover;
  const heroStyle = heroBackground ? ` style="--hero-image: url('${cssUrl(heroBackground)}')"` : "";
  els.heroSection.innerHTML = `
    <article class="hero-card ${heroBackground ? "has-image" : ""}"${heroStyle}>
      <div class="hero-backdrop"></div>
      <div class="hero-content">
        <span class="status-badge">${escapeHtml(runningGames.has(game.id) ? "● 正在游玩..." : getProgressLabel(game.progressStatus))}</span>
        <h3>${escapeHtml(game.title)}</h3>
        <p>${escapeHtml([game.company, sisterLabel(game.hasSister, { hideUnknown: true })].filter(Boolean).join(" · "))}</p>
        <div class="tag-row">
          ${arrayOf(game.personalCollections).slice(0, 4).map((name) => `<span>${escapeHtml(name)}</span>`).join("")}
        </div>
        <div class="hero-metrics">
          <div><small>游玩时长</small><strong>${formatHours(game.playTimeMinutes)} h</strong></div>
          <div><small>最近游玩</small><strong>${formatRelativeDate(game.lastPlayedAt)}</strong></div>
        </div>
        <p class="archive-note">${escapeHtml(heroArchiveNote(game))}</p>
        <div class="hero-actions">
          <button class="primary-action" id="heroLaunchButton" type="button">${escapeHtml(launchButtonLabel(game))}</button>
          <button class="square-action text-action" id="heroFolderButton" type="button" title="打开安装目录">打开目录</button>
          <button class="square-action text-action" id="heroEditButton" type="button" title="编辑作品信息">编辑</button>
        </div>
      </div>
      <div class="hero-cover">
        ${imageOrPlaceholder(game, images.cover, "cover")}
      </div>
    </article>
  `;
  document.querySelector("#heroLaunchButton").addEventListener("click", () => launchSelectedGame(game.id));
  document.querySelector("#heroFolderButton").addEventListener("click", () => openGameFolder(game));
  document.querySelector("#heroEditButton").addEventListener("click", () => openGameDialog(game));
}

function renderRecent() {
  const recent = getActiveGames()
    .sort((a, b) => (b.lastPlayedAt || b.updatedAt || "").localeCompare(a.lastPlayedAt || a.updatedAt || ""))
    .slice(0, 6);
  els.recentRow.innerHTML = recent.length
    ? recent.map(renderRecentCard).join("")
    : `<div class="empty-inline">暂无最近游玩记录</div>`;
  bindGameButtons();
}

function renderGames(games) {
  const notice = getResultNotice({
    totalGames: getActiveGames().length,
    visibleGames: games.length,
    search: els.searchInput.value,
    filter: activeFilter
  });
  els.emptyState.hidden = !notice;
  els.emptyState.innerHTML = notice ? `<p>${escapeHtml(notice)}</p>` : "";
  els.gameGrid.innerHTML = games.map(renderGameCard).join("");
  bindGameButtons();
}

function bindGameButtons() {
  document.querySelectorAll("[data-game-id]").forEach((node) => {
    node.addEventListener("click", () => {
      if (bulkDeleteMode) {
        toggleDeleteSelection(node.dataset.gameId);
        return;
      }
      selectGame(node.dataset.gameId, { globalEntry: node.dataset.globalEntry === "true" });
      render();
    });
    node.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      launchSelectedGame(node.dataset.gameId);
    });
    node.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      openContextMenu(node.dataset.gameId, event.clientX, event.clientY);
    });
  });
}

function selectGame(gameId, options = {}) {
  const state = getGameSelectionState(catalog, activeFilter, gameId, {
    globalEntry: Boolean(options.globalEntry),
    search: els.searchInput.value
  });
  activeFilter = state.activeFilter;
  selectedGameId = state.selectedGameId;
  els.searchInput.value = state.search;
  isDetailOpen = state.isDetailOpen;
}

function renderDetails() {
  const game = getSelectedGame();
  if (!isDetailOpen || !game) {
    els.detailPanel.innerHTML = `
      <div class="detail-empty">
        <h2>作品详情</h2>
        <p>点击作品后展开详情。</p>
      </div>
    `;
    return;
  }

  const images = getDisplayImages(game);
  els.detailPanel.innerHTML = `
    <section class="detail-card">
      <header>
        <h2>作品详情</h2>
        <button class="pin-button" id="detailCloseButton" type="button" title="关闭详情">×</button>
      </header>
      <div class="detail-title">
        ${thumbnailMarkup(game, images.thumbnail)}
        <div>
          <h3>${escapeHtml(game.title)}</h3>
          <p>${escapeHtml(game.originalTitle || game.vndbId || "资料面板")}</p>
        </div>
      </div>
      <dl class="detail-meta">
        <div><dt>原画</dt><dd>${escapeHtml(arrayOf(game.illustrators).join(" / ") || "未填写")}</dd></div>
        <div><dt>个人目录</dt><dd>${escapeHtml(arrayOf(game.personalCollections).join(" / ") || "未设置")}</dd></div>
        <div><dt>安装目录</dt><dd>${escapeHtml(game.installPath || "未填写")}</dd></div>
      </dl>
      <div class="detail-actions">
        <button class="primary-action" id="detailLaunchButton" type="button">启动游戏</button>
        <button class="ghost" id="detailFolderButton" type="button">打开目录</button>
        <button class="ghost" id="detailEditButton" type="button">编辑</button>
        <button class="ghost danger" id="detailDeleteButton" type="button">从收藏库移除</button>
      </div>
    </section>
    <section class="detail-card">
      <header><h2>主要角色 & Cast</h2></header>
      <div class="cast-list">
        ${renderCharacters(game)}
      </div>
    </section>
  `;
  document.querySelector("#detailCloseButton").addEventListener("click", () => {
    isDetailOpen = false;
    render();
  });
  document.querySelector("#detailLaunchButton").addEventListener("click", () => launchSelectedGame(game.id));
  document.querySelector("#detailFolderButton").addEventListener("click", () => openGameFolder(game));
  document.querySelector("#detailEditButton").addEventListener("click", () => openGameDialog(game));
  document.querySelector("#detailDeleteButton").addEventListener("click", () => deleteCurrentGame(game.id));
}

function renderRecentCard(game) {
  const images = getDisplayImages(game);
  return `
    <button class="recent-card ${game.id === selectedGameId ? "active" : ""}" data-game-id="${escapeHtml(game.id)}" data-global-entry="true" type="button">
      <div class="recent-cover">${imageOrPlaceholder(game, images.cover, "cover")}</div>
      <div class="recent-info">
        <h4>${escapeHtml(game.title)}</h4>
        <p>${formatHours(game.playTimeMinutes)} h · ${formatRelativeDate(game.lastPlayedAt)}</p>
      </div>
    </button>
  `;
}

function renderGameCard(game) {
  const images = getDisplayImages(game);
  return `
    <article class="game-card ${game.id === selectedGameId ? "active" : ""} ${bulkDeleteMode ? "bulk-mode" : ""} ${selectedDeleteIds.has(game.id) ? "selected-for-delete" : ""}">
      <button class="game-card-face" data-game-id="${escapeHtml(game.id)}" type="button">
        <div class="cover-frame">
          ${imageOrPlaceholder(game, images.cover, "cover")}
          <span class="corner-badge">${escapeHtml(getProgressLabel(game.progressStatus))}</span>
          ${game.hasSister === "yes" ? `<span class="sister-badge">妹</span>` : ""}
        </div>
        <div class="game-info">
          <h4>${escapeHtml(game.title)}</h4>
          <p>${escapeHtml([game.company, game.releaseYear].filter(Boolean).join(" · ") || "未分类")}</p>
        </div>
      </button>
    </article>
  `;
}

function renderCharacters(game) {
  const characters = arrayOf(game.characters);
  if (!characters.length) return `<div class="empty-inline">还没有角色与 Cast 信息</div>`;
  return characters.map((character) => `
    <div class="cast-row">
      <div>
        <strong>${escapeHtml(displayCharacterName(character))}</strong>
        ${character.characterOriginalName && character.characterName ? `<small>${escapeHtml(character.characterName)}</small>` : ""}
        <span>CV：${escapeHtml(displayCastName(character))}</span>
        ${character.castOriginalName && character.castName ? `<small>${escapeHtml(character.castName)}</small>` : ""}
      </div>
    </div>
  `).join("");
}

function displayCharacterName(character) {
  return character.characterOriginalName || character.characterName || "未命名角色";
}

function displayCastName(character) {
  return character.castOriginalName || character.castName || "未填写";
}

function openContextMenu(gameId, x, y) {
  contextMenuGameId = gameId;
  const game = catalog.games.find((item) => item.id === gameId);
  if (!game) return;

  els.gameContextMenu.innerHTML = `
    ${PROGRESS_STATUSES.map((status) => `
      <button type="button" data-context-progress="${escapeHtml(status)}">${escapeHtml(getProgressLabel(status))}</button>
    `).join("")}
    <hr />
    <button type="button" data-context-action="collection">加入个人目录</button>
    <button type="button" data-context-action="edit">编辑作品</button>
    <button type="button" data-context-action="refresh">刷新状态</button>
  `;
  els.gameContextMenu.style.left = `${Math.min(x, window.innerWidth - 190)}px`;
  els.gameContextMenu.style.top = `${Math.min(y, window.innerHeight - 260)}px`;
  els.gameContextMenu.hidden = false;

  els.gameContextMenu.querySelectorAll("[data-context-progress]").forEach((button) => {
    button.addEventListener("click", () => updateGameProgress(gameId, button.dataset.contextProgress));
  });
  els.gameContextMenu.querySelector("[data-context-action='collection']").addEventListener("click", () => openCollectionDialog(gameId));
  els.gameContextMenu.querySelector("[data-context-action='edit']").addEventListener("click", () => {
    closeContextMenu();
    openGameDialog(game);
  });
  els.gameContextMenu.querySelector("[data-context-action='refresh']").addEventListener("click", () => refreshCatalog());
}

function closeContextMenu() {
  els.gameContextMenu.hidden = true;
  contextMenuGameId = "";
}

async function updateGameProgress(gameId, progressStatus) {
  const game = catalog.games.find((item) => item.id === gameId);
  if (!game) return;
  catalog = await api.saveGame({
    ...game,
    progressStatus,
    status: legacyStatus(progressStatus)
  });
  closeContextMenu();
  selectedGameId = getVisibleGames().some((item) => item.id === gameId)
    ? gameId
    : getInitialSelection(catalog, activeFilter);
  render();
  showToast(`已设为${getProgressLabel(progressStatus)}。`);
}

function openCollectionDialog(gameId) {
  collectionPromptGameId = gameId;
  closeContextMenu();
  els.collectionNameInput.value = "";
  els.collectionDialog.showModal();
  els.collectionNameInput.focus();
}

function closeCollectionDialog() {
  els.collectionDialog.close();
  els.collectionForm.reset();
  collectionPromptGameId = "";
}

async function saveCollectionFromPrompt(event) {
  event.preventDefault();
  const game = catalog.games.find((item) => item.id === collectionPromptGameId);
  const name = els.collectionNameInput.value.trim();
  if (!game || !name) return;
  catalog = await api.saveGame({
    ...game,
    personalCollections: [...new Set([...(game.personalCollections ?? []), name])]
  });
  closeCollectionDialog();
  selectedGameId = game.id;
  render();
  showToast(`已加入「${name}」。`);
}

function openPreferencesDialog() {
  const preferences = getPreferences();
  prefFields.shelfName.value = preferences.shelfName;
  prefFields.shelfSubtitle.value = preferences.shelfSubtitle;
  prefFields.avatarPath.value = preferences.avatarPath;
  els.preferencesDialog.showModal();
}

function closePreferencesDialog() {
  els.preferencesDialog.close();
  els.preferencesForm.reset();
}

async function savePreferences(event) {
  event.preventDefault();
  catalog = await api.savePreferences({
    shelfName: prefFields.shelfName.value,
    shelfSubtitle: prefFields.shelfSubtitle.value,
    avatarPath: prefFields.avatarPath.value,
    hasSeenBetaNotice: getPreferences().hasSeenBetaNotice
  });
  closePreferencesDialog();
  render();
  showToast("档案馆设置已保存。");
}

function showBetaNoticeIfNeeded() {
  if (!getPreferences().hasSeenBetaNotice && !els.betaDialog.open) {
    els.betaDialog.showModal();
  }
}

async function confirmBetaNotice(event) {
  event.preventDefault();
  catalog = await api.savePreferences({
    ...getPreferences(),
    hasSeenBetaNotice: true
  });
  els.betaDialog.close();
  render();
}

async function openUserDataDirectory() {
  const result = await api.openUserDataDirectory();
  showToast(result.message, result.ok ? "ok" : "error");
}

async function exportArchive() {
  const result = await api.exportArchive();
  if (!result.canceled) showToast(result.message, result.ok ? "ok" : "error");
}

async function importArchive() {
  const result = await api.importArchive();
  if (result.ok && result.catalog) {
    catalog = result.catalog;
    activeFilter = { kind: "all" };
    selectedGameId = getInitialSelection(catalog, activeFilter);
    isDetailOpen = false;
    selectedDeleteIds.clear();
    render();
  }
  if (!result.canceled) showToast(result.message, result.ok ? "ok" : "error");
}

function openGameDialog(game = null) {
  const form = toGameForm(game ?? {}, []);
  els.dialogTitle.textContent = game ? "编辑作品" : "添加作品";
  els.deleteGameButton.hidden = !game;
  fields.id.value = form.id;
  fields.title.value = form.title;
  fields.company.value = form.company;
  fields.releaseDate.value = form.releaseDate;
  fields.installPath.value = form.installPath;
  fields.executablePath.value = form.executablePath;
  fields.coverPath.value = form.coverPath;
  fields.heroImagePath.value = game?.heroImagePath ?? "";
  fields.thumbnailPath.value = game?.thumbnailPath ?? "";
  fields.progressStatus.value = game?.progressStatus ?? normalizeOldStatus(game?.status);
  fields.hasSister.value = HAS_SISTER_VALUES.includes(game?.hasSister) ? game.hasSister : "unknown";
  fields.personalCollections.value = arrayOf(game?.personalCollections).join(", ");
  fields.illustrators.value = arrayOf(game?.illustrators).join(", ");
  fields.characters.value = stringifyCharacterLines(arrayOf(game?.characters));
  fields.playTimeMinutes.value = game?.playTimeMinutes ?? 0;
  fields.isFavorite.checked = form.isFavorite;
  els.dialog.showModal();
}

async function saveCurrentForm(event) {
  event.preventDefault();
  const existing = fields.id.value ? catalog.games.find((game) => game.id === fields.id.value) : null;
  const game = {
    ...existing,
    id: fields.id.value || undefined,
    title: fields.title.value,
    company: fields.company.value,
    releaseDate: fields.releaseDate.value,
    installPath: fields.installPath.value,
    executablePath: fields.executablePath.value,
    coverPath: fields.coverPath.value,
    heroImagePath: fields.heroImagePath.value,
    thumbnailPath: fields.thumbnailPath.value,
    progressStatus: fields.progressStatus.value,
    status: legacyStatus(fields.progressStatus.value),
    hasSister: fields.hasSister.value,
    personalCollections: toTagInput(fields.personalCollections.value),
    illustrators: toTagInput(fields.illustrators.value),
    characters: parseCharacterLines(fields.characters.value),
    playTimeMinutes: Number(fields.playTimeMinutes.value) || 0,
    isFavorite: fields.isFavorite.checked,
    tags: []
  };
  catalog = await api.saveGame(game);
  selectedGameId = game.id || catalog.games.at(-1)?.id || "";
  closeDialog();
  render();
  showToast("已保存作品。");
}

async function deleteCurrentGame(gameId = fields.id.value) {
  if (!gameId) return;
  const game = catalog.games.find((item) => item.id === gameId);
  if (!confirm(`从收藏库移除《${game?.title ?? "这部作品"}》？不会删除本地游戏文件。`)) return;
  catalog = await api.deleteGame(gameId);
  selectedGameId = getInitialSelection(catalog, activeFilter);
  isDetailOpen = false;
  selectedDeleteIds.delete(gameId);
  if (els.dialog.open) closeDialog();
  render();
  showToast("已从收藏库移除。");
}

function toggleBulkDeleteMode() {
  setBulkDeleteMode(!bulkDeleteMode);
}

function setBulkDeleteMode(enabled) {
  bulkDeleteMode = enabled;
  if (!enabled) selectedDeleteIds.clear();
  render();
}

function renderBulkDeleteControls() {
  els.bulkDeleteModeButton.textContent = bulkDeleteMode ? "退出批量" : "批量管理";
  els.bulkDeleteBar.hidden = !bulkDeleteMode;
  els.bulkDeleteCount.textContent = `已选 ${selectedDeleteIds.size}`;
  els.confirmBulkDeleteButton.disabled = selectedDeleteIds.size === 0;
  els.clearBulkSelectionButton.disabled = selectedDeleteIds.size === 0;
  els.selectVisibleButton.disabled = !getVisibleGames().length;
}

function toggleDeleteSelection(gameId) {
  if (selectedDeleteIds.has(gameId)) {
    selectedDeleteIds.delete(gameId);
  } else {
    selectedDeleteIds.add(gameId);
  }
  render();
}

function selectVisibleGames() {
  for (const game of getVisibleGames()) {
    selectedDeleteIds.add(game.id);
  }
  render();
}

async function deleteSelectedGames() {
  const ids = [...selectedDeleteIds];
  if (!ids.length) return;
  if (!confirm(`从收藏库移除 ${ids.length} 部作品？不会删除本地游戏文件。`)) return;
  catalog = await api.deleteGames(ids);
  selectedDeleteIds.clear();
  bulkDeleteMode = false;
  selectedGameId = getInitialSelection(catalog, activeFilter);
  render();
  showToast(`已移除 ${ids.length} 部作品。`);
}

function openImportDialog() {
  if (importCandidates.length) {
    renderImportCandidates();
  } else {
    els.importSummary.textContent = "尚未扫描";
    els.importList.innerHTML = `<div class="empty-inline">选择 Galgame 总目录后，会在这里显示候选作品。</div>`;
  }
  els.importDialog.showModal();
}

function closeImportDialog() {
  els.importDialog.close();
}

function setImportSelection(isSelected) {
  importCandidates = importCandidates.map((candidate) => ({
    ...candidate,
    isSelected: candidate.isDuplicate ? false : isSelected
  }));
  renderImportCandidates();
}

async function scanImportRoot() {
  const rootPath = await api.pickFolder();
  if (!rootPath) return;
  els.importSummary.textContent = "正在扫描...";
  importCandidates = (await api.scanImportDirectory(rootPath)).map(createImportCandidateState);
  renderImportCandidates();
}

function createImportCandidateState(candidate) {
  return {
    ...candidate,
    isSelected: !candidate.isDuplicate,
    title: candidate.title ?? "",
    selectedExePath: candidate.recommendedExe ?? "",
    vndbQuery: candidate.title ?? "",
    selectedTitleCandidate: candidate.title ?? "",
    vndbMatches: [],
    selectedVndbId: "",
    matchStatus: candidate.isDuplicate ? "duplicate" : "unmatched",
    vndbStatus: ""
  };
}

function matchStatusLabel(candidate) {
  if (candidate.vndbStatus) return candidate.vndbStatus;
  return ({
    duplicate: "已在库中",
    searching: "搜索中...",
    matched: "已匹配",
    manual: "已手动指定",
    failed: "匹配失败",
    unmatched: "未匹配"
  })[candidate.matchStatus] ?? "未匹配";
}

function renderImportCandidates() {
  const selectable = importCandidates.filter((candidate) => !candidate.isDuplicate).length;
  const selected = importCandidates.filter((candidate) => candidate.isSelected && !candidate.isDuplicate).length;
  els.importSummary.textContent = `发现 ${importCandidates.length} 个候选，${selectable} 个可导入，已选择 ${selected} 个`;
  if (!importCandidates.length) {
    els.importList.innerHTML = `<div class="empty-inline">没有发现可导入的游戏目录。</div>`;
    return;
  }

  els.importList.innerHTML = importCandidates.map((candidate, index) => `
    <article class="import-row ${candidate.isDuplicate ? "duplicate" : ""}">
      <label class="import-check">
        <input type="checkbox" data-import-select="${index}" ${candidate.isDuplicate ? "disabled" : ""} ${candidate.isSelected ? "checked" : ""} />
      </label>
      <div class="import-main">
        <input class="import-title" data-import-title="${index}" value="${escapeHtml(candidate.title)}" ${candidate.isDuplicate ? "disabled" : ""} />
        <p>${escapeHtml(candidate.installPath)}</p>
        ${candidate.isDuplicate ? `<strong>已在库中</strong>` : ""}
      </div>
      <label>
        启动程序
        <select data-import-exe="${index}" ${candidate.isDuplicate ? "disabled" : ""}>
          ${arrayOf(candidate.exeCandidates).map((exe) => `<option value="${escapeHtml(exe.path)}" ${exe.path === candidate.selectedExePath ? "selected" : ""}>${escapeHtml(exe.fileName)}</option>`).join("")}
        </select>
      </label>
      <div class="vndb-match">
        <label>
          关键字或者游戏名
          <input data-vndb-query="${index}" value="${escapeHtml(candidate.vndbQuery)}" ${candidate.isDuplicate ? "disabled" : ""} />
        </label>
        <label>
          识别候选
          <select data-title-candidate="${index}" ${candidate.isDuplicate ? "disabled" : ""}>
            ${arrayOf(candidate.titleCandidates).concat(candidate.titleCandidates?.length ? [] : [candidate.title]).map((name) => `<option value="${escapeHtml(name)}" ${candidate.vndbQuery === name ? "selected" : ""}>${escapeHtml(name)}</option>`).join("")}
          </select>
        </label>
        <button class="ghost" type="button" data-vndb-search="${index}" ${candidate.isDuplicate ? "disabled" : ""}>尝试搜索</button>
        <select data-vndb-select="${index}" ${candidate.isDuplicate ? "disabled" : ""}>
          <option value="">未匹配</option>
          ${arrayOf(candidate.vndbMatches).map((match) => `<option value="${escapeHtml(match.vndbId)}" ${candidate.selectedVndbId === match.vndbId ? "selected" : ""}>${escapeHtml(match.title)}${match.company ? ` / ${escapeHtml(match.company)}` : ""}${match.releaseDate ? ` / ${escapeHtml(match.releaseDate)}` : ""}</option>`).join("")}
        </select>
        <small class="match-status ${escapeHtml(candidate.matchStatus)}">${escapeHtml(matchStatusLabel(candidate))}</small>
      </div>
      <button class="ghost" type="button" data-import-skip="${index}" ${candidate.isDuplicate ? "disabled" : ""}>跳过</button>
    </article>
  `).join("");

  document.querySelectorAll("[data-import-select]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const candidate = importCandidates[Number(checkbox.dataset.importSelect)];
      if (candidate) candidate.isSelected = checkbox.checked;
      renderImportCandidates();
    });
  });
  document.querySelectorAll("[data-import-title]").forEach((input) => {
    input.addEventListener("input", () => {
      const candidate = importCandidates[Number(input.dataset.importTitle)];
      if (candidate) candidate.title = input.value;
    });
  });
  document.querySelectorAll("[data-import-exe]").forEach((select) => {
    select.addEventListener("change", () => {
      const candidate = importCandidates[Number(select.dataset.importExe)];
      if (candidate) candidate.selectedExePath = select.value;
    });
  });
  document.querySelectorAll("[data-vndb-query]").forEach((input) => {
    input.addEventListener("input", () => {
      const candidate = importCandidates[Number(input.dataset.vndbQuery)];
      if (candidate) candidate.vndbQuery = input.value;
    });
  });
  document.querySelectorAll("[data-title-candidate]").forEach((select) => {
    select.addEventListener("change", () => {
      const candidate = importCandidates[Number(select.dataset.titleCandidate)];
      if (candidate) candidate.vndbQuery = select.value;
      renderImportCandidates();
    });
  });
  document.querySelectorAll("[data-import-skip]").forEach((button) => {
    button.addEventListener("click", () => {
      const candidate = importCandidates[Number(button.dataset.importSkip)];
      if (candidate) candidate.isSelected = false;
      renderImportCandidates();
    });
  });
  document.querySelectorAll("[data-vndb-search]").forEach((button) => {
    button.addEventListener("click", () => searchVndbForCandidate(Number(button.dataset.vndbSearch)));
  });
  document.querySelectorAll("[data-vndb-select]").forEach((select) => {
    select.addEventListener("change", () => {
      const candidate = importCandidates[Number(select.dataset.vndbSelect)];
      if (candidate) {
        candidate.selectedVndbId = select.value;
        candidate.matchStatus = select.value ? "manual" : "unmatched";
        renderImportCandidates();
      }
    });
  });
}

async function importSelectedCandidates() {
  if (isImporting) return;
  isImporting = true;
  render();
  const selected = [];
  const cacheWarnings = [];
  const seenPaths = new Set();
  for (const candidate of importCandidates) {
    if (!candidate.isSelected || candidate.isDuplicate) continue;
    const pathKey = `${candidate.installPath.toLocaleLowerCase()}|${(candidate.selectedExePath || candidate.recommendedExe).toLocaleLowerCase()}`;
    if (seenPaths.has(pathKey)) continue;
    seenPaths.add(pathKey);
    let metadataPatch = {};
    if (candidate.selectedVndbId) {
      const details = await api.getVndbDetails(candidate.selectedVndbId);
      if (details.ok) {
        metadataPatch = details.patch;
        if (metadataPatch.coverSourceUrl) {
          const cached = await api.cacheRemoteImage(metadataPatch.coverSourceUrl, { slot: "cover" });
          if (cached.ok) {
            metadataPatch.coverPath = cached.path;
            metadataPatch.thumbnailPath = cached.path;
            metadataPatch.iconPath = cached.path;
          } else {
            cacheWarnings.push(candidate.title);
          }
        }
      } else {
        showToast(`VNDB 详情获取失败：${details.message}`, "error");
      }
    }

    selected.push({
      ...metadataPatch,
      title: candidate.title,
      installPath: candidate.installPath,
      executablePath: candidate.selectedExePath || candidate.recommendedExe,
      progressStatus: "not_started",
      status: "未开始",
      hasSister: "unknown",
      metadataSource: metadataPatch.metadataSource ?? "local",
      tags: []
    });
  }

  if (!selected.length) {
    showToast("没有勾选可导入的作品。", "error");
    isImporting = false;
    render();
    return;
  }

  try {
    for (const game of selected) {
      catalog = await api.saveGame(game);
    }
  } finally {
    isImporting = false;
  }
  selectedGameId = catalog.games.at(-1)?.id ?? selectedGameId;
  importCandidates = [];
  closeImportDialog();
  render();
  showToast(cacheWarnings.length
    ? `已导入 ${selected.length} 部作品，${cacheWarnings.length} 个封面缓存失败。`
    : `已导入 ${selected.length} 部作品。`);
}

async function searchVndbForCandidate(index) {
  const candidate = importCandidates[index];
  if (!candidate) return;
  const query = candidate.vndbQuery || candidate.title;
  candidate.matchStatus = "searching";
  renderImportCandidates();

  const result = await api.searchVndb(query);
  if (!result.ok) {
    candidate.vndbMatches = [];
    candidate.selectedVndbId = "";
    candidate.matchStatus = "failed";
    candidate.vndbStatus = `搜索失败：${result.message}`;
    renderImportCandidates();
    return;
  }

  candidate.vndbMatches = result.results;
  candidate.selectedVndbId = result.results[0]?.vndbId ?? "";
  candidate.matchStatus = result.results.length ? "matched" : "unmatched";
  candidate.vndbStatus = result.results.length ? `找到 ${result.results.length} 个候选` : "没有匹配结果";
  renderImportCandidates();
}

async function launchSelectedGame(gameId) {
  const result = await api.launchGame(gameId);
  if (result.ok && result.tracking) {
    runningGames.set(gameId, result.startedAt || new Date().toISOString());
    const game = catalog.games.find((item) => item.id === gameId);
    if (game && normalizeProgressStatus(game.progressStatus ?? game.status) === "not_started") {
      game.progressStatus = "playing";
      game.status = legacyStatus("playing");
    }
    render();
    scheduleRunningRefresh(gameId);
  }
  showToast(result.message, result.ok ? "ok" : "error");
}

async function refreshCatalog(options = {}) {
  try {
    const { silent = false } = options;
    const before = new Map((catalog.games ?? []).map((game) => [game.id, game.lastPlayedAt || ""]));
    catalog = await api.refreshCatalog();
    for (const [gameId, startedAt] of runningGames.entries()) {
      const game = catalog.games.find((item) => item.id === gameId);
      const previousLastPlayed = before.get(gameId) || "";
      if (game?.lastPlayedAt && game.lastPlayedAt !== previousLastPlayed && new Date(game.lastPlayedAt) >= new Date(startedAt)) {
        runningGames.delete(gameId);
      }
    }
    render();
    if (!silent) showToast("状态已刷新。");
  } catch (error) {
    showToast(`刷新失败：${error.message}`, "error");
  }
}

function scheduleRunningRefresh(gameId) {
  setTimeout(async () => {
    if (!runningGames.has(gameId)) return;
    await refreshCatalog({ silent: true });
    if (runningGames.has(gameId)) scheduleRunningRefresh(gameId);
  }, 4000);
}

async function openGameFolder(game) {
  const result = await api.openPath(game.installPath);
  showToast(result.message, result.ok ? "ok" : "error");
}

function closeDialog() {
  els.dialog.close();
  els.form.reset();
}

function setPickedPath(input, value) {
  if (value) input.value = value;
}

function handleSearchInput() {
  const firstVisible = getVisibleGames()[0];
  if (firstVisible) selectedGameId = firstVisible.id;
  isDetailOpen = false;
  render();
}

function scrollLibraryTop() {
  els.library.scrollTo({ top: 0, behavior: "smooth" });
}

function getVisibleGames() {
  return filterGames(catalog, {
    ...activeFilter,
    search: els.searchInput.value
  });
}

function getSelectedGame() {
  return getActiveGames().find((game) => game.id === selectedGameId);
}

function getActiveGames() {
  return (catalog.games ?? []).filter((game) => !game.isDeleted);
}

function getPreferences() {
  return {
    shelfName: catalog.preferences?.shelfName || "葉の棚",
    shelfSubtitle: catalog.preferences?.shelfSubtitle || "Private Visual Novel Archive",
    avatarPath: catalog.preferences?.avatarPath || "",
    hasSeenBetaNotice: Boolean(catalog.preferences?.hasSeenBetaNotice)
  };
}

function navGroup(items, kind, iconFor = () => "•", valueFor = (item) => item.label) {
  return items.map((item) => navButton(iconFor(item.label), item.label, item.count, { kind, value: valueFor(item) })).join("");
}

function navButton(icon, label, count, filter) {
  const active = activeFilter.kind === filter.kind && (activeFilter.value ?? "") === (filter.value ?? "");
  return `
    <button class="nav-item ${active ? "active" : ""}" data-filter-kind="${escapeHtml(filter.kind)}" data-filter-value="${escapeHtml(filter.value ?? "")}" type="button" title="${escapeHtml(label)}">
      <i>${escapeHtml(icon)}</i>
      <span>${escapeHtml(label)}</span>
      <b>${count}</b>
    </button>
  `;
}

function progressIcon(label) {
  return ({ "进行中": "◷", "未开始": "▢", "已完成": "☑", "已搁置": "◇", "已弃坑": "⊘" })[label] ?? "•";
}

function companyIcon(label) {
  return (label || "社").slice(0, 1).toLocaleUpperCase();
}

function collectionIcon(label) {
  return (label || "目").slice(0, 1);
}

function sisterIcon(label) {
  return ({ "有妹": "妹", "无妹": "无", "未设置": "?" })[label] ?? "?";
}

function sisterLabel(value, options = {}) {
  if (options.hideUnknown && (!value || value === "unknown")) return "";
  return ({ yes: "有妹", no: "无妹", unknown: "未设置" })[value] ?? value ?? "未设置";
}

function sisterValue(label) {
  return ({ "有妹": "yes", "无妹": "no", "未设置": "unknown" })[label] ?? label;
}

function imageOrPlaceholder(game, path, className) {
  const placeholder = imagePlaceholder(game, className);
  if (!path) return placeholder;
  return `<img src="${escapeHtml(fileUrl(path))}" alt="${escapeHtml(game.title)}" onerror="this.nextElementSibling.hidden=false;this.remove()" />${imagePlaceholder(game, className, true)}`;
}

function imagePlaceholder(game, className, hidden = false) {
  return `<div class="image-placeholder ${escapeHtml(className)}" ${hidden ? "hidden" : ""}><span>${escapeHtml(firstCharacter(game.title || "葉"))}</span></div>`;
}

function thumbnailMarkup(game, path) {
  return `<div class="detail-thumb">${imageOrPlaceholder(game, path, "thumb")}</div>`;
}

function normalizeOldStatus(status) {
  return normalizeProgressStatus(status);
}

function legacyStatus(progressStatus) {
  return ({
    not_started: "未开始",
    playing: "游玩中",
    completed: "已通关",
    paused: "已搁置",
    dropped: "已弃坑"
  })[normalizeProgressStatus(progressStatus)] ?? "未开始";
}

function launchButtonLabel(game) {
  return normalizeProgressStatus(game?.progressStatus ?? game?.status) === "not_started" && !Number(game?.playTimeMinutes)
    ? "开始"
    : "继续游戏";
}

function formatHours(minutes) {
  return ((Number(minutes) || 0) / 60).toFixed(1).replace(/\.0$/, "");
}

function formatRelativeDate(value) {
  if (!value) return "未记录";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未记录";
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
  if (days === 0) return "今天";
  if (days === 1) return "昨天";
  if (days < 30) return `${days} 天前`;
  return `${Math.floor(days / 30)} 个月前`;
}

function heroArchiveNote(game) {
  if (normalizeProgressStatus(game.progressStatus ?? game.status) === "paused" && game.updatedAt) {
    return `已搁置 ${daysSince(game.updatedAt)} 天`;
  }
  if (game.lastPlayedAt) {
    return `最后打开：${formatRelativeDate(game.lastPlayedAt)}`;
  }
  if (game.createdAt) {
    return `第一次收录：${formatDate(game.createdAt)}`;
  }
  return "尚未留下游玩记录";
}

function daysSince(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 0;
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未记录";
  return date.toISOString().slice(0, 10);
}

function fileUrl(path) {
  if (!path) return "";
  path = String(path);
  if (/^https?:\/\//i.test(path) || /^file:\/\//i.test(path)) return path;
  return `file:///${path.replaceAll("\\", "/").replace(/^([A-Za-z]):/, "$1:")}`;
}

function cssUrl(path) {
  return fileUrl(path).replaceAll("'", "%27").replaceAll(")", "%29");
}

function showToast(message, tone = "ok") {
  els.toast.textContent = message;
  els.toast.dataset.tone = tone;
  els.toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2600);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function arrayOf(value) {
  return Array.isArray(value) ? value : [];
}

function firstCharacter(value) {
  return String(value ?? "葉").slice(0, 1) || "葉";
}
