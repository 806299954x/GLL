export const CURRENT_SCHEMA_VERSION = 1;
export const CURRENT_APP_VERSION = "0.1.0-beta";
export const GAME_STATUSES = ["未开始", "游玩中", "已通关", "已全通", "已搁置", "已弃坑"];
export const PROGRESS_STATUSES = ["not_started", "playing", "completed", "paused", "dropped"];
export const PROGRESS_LABELS = {
  not_started: "未开始",
  playing: "进行中",
  completed: "已完成",
  paused: "已搁置",
  dropped: "已弃坑"
};
export const HAS_SISTER_VALUES = ["yes", "no", "unknown"];
export const ROUTE_STATUSES = ["已通关", "未通关", "未设置"];

export function createEmptyCatalog() {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appVersion: CURRENT_APP_VERSION,
    version: 1,
    preferences: defaultPreferences(),
    games: [],
    tags: [],
    gameTags: []
  };
}

export function migrateCatalog(rawCatalog) {
  const empty = createEmptyCatalog();
  if (!rawCatalog || typeof rawCatalog !== "object") {
    return { catalog: empty, changed: true };
  }

  const hadSchemaVersion = Number(rawCatalog.schemaVersion) === CURRENT_SCHEMA_VERSION;
  const hadAppVersion = rawCatalog.appVersion === CURRENT_APP_VERSION;
  const migrated = cloneCatalog({
    ...empty,
    ...rawCatalog,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appVersion: CURRENT_APP_VERSION,
    version: Number(rawCatalog.version) || 1,
    preferences: normalizePreferences(rawCatalog.preferences),
    games: Array.isArray(rawCatalog.games) ? rawCatalog.games.map(normalizeGameRecord) : [],
    tags: Array.isArray(rawCatalog.tags) ? rawCatalog.tags.map((tag) => ({
      id: clean(tag.id) || createId("tag"),
      name: clean(tag.name)
    })).filter((tag) => tag.name) : [],
    gameTags: Array.isArray(rawCatalog.gameTags) ? rawCatalog.gameTags.map((link) => ({
      gameId: clean(link.gameId),
      tagId: clean(link.tagId)
    })).filter((link) => link.gameId && link.tagId) : []
  });

  const changed = !hadSchemaVersion || !hadAppVersion || JSON.stringify(rawCatalog) !== JSON.stringify(migrated);
  return { catalog: migrated, changed };
}

export function upsertGame(catalog, input, now = new Date()) {
  const next = cloneCatalog(catalog);
  const existingIndex = next.games.findIndex((game) => game.id === input.id);
  const existing = existingIndex >= 0 ? next.games[existingIndex] : null;
  const id = existing?.id ?? createId("game");
  const timestamp = now.toISOString();
  const isFavorite = Boolean(input.isFavorite);
  const favoriteOrder = isFavorite
    ? existing?.favoriteOrder || getNextFavoriteOrder(next.games)
    : 0;

  const progressStatus = normalizeProgressStatus(input.progressStatus ?? input.status);
  const game = {
    id,
    title: clean(input.title) || "未命名游戏",
    company: clean(input.company),
    releaseDate: clean(input.releaseDate),
    releaseYear: getReleaseYear(input.releaseDate),
    installPath: clean(input.installPath),
    executablePath: clean(input.executablePath),
    coverPath: clean(input.coverPath),
    heroImagePath: clean(input.heroImagePath),
    thumbnailPath: clean(input.thumbnailPath),
    iconPath: clean(input.iconPath),
    coverSourceUrl: clean(input.coverSourceUrl),
    vndbId: clean(input.vndbId),
    metadataSource: clean(input.metadataSource) || "local",
    originalTitle: clean(input.originalTitle),
    aliases: uniqueNames(input.aliases ?? []),
    description: clean(input.description),
    status: legacyStatus(progressStatus),
    progressStatus,
    hasSister: HAS_SISTER_VALUES.includes(input.hasSister) ? input.hasSister : "unknown",
    personalCollections: uniqueNames(input.personalCollections ?? []),
    illustrators: uniqueNames(input.illustrators ?? []),
    playTimeMinutes: normalizeNumber(input.playTimeMinutes),
    lastPlayedAt: clean(input.lastPlayedAt),
    characters: normalizeCharacters(input.characters ?? []),
    isDeleted: Boolean(input.isDeleted),
    isFavorite,
    favoriteOrder,
    createdAt: existing?.createdAt ?? timestamp,
    updatedAt: timestamp
  };

  if (existingIndex >= 0) {
    next.games[existingIndex] = game;
  } else {
    next.games.push(game);
  }

  if (Array.isArray(input.tags)) {
    next.gameTags = next.gameTags.filter((link) => link.gameId !== id);
    const tagNames = uniqueNames(input.tags);
    for (const tagName of tagNames) {
      const tag = getOrCreateTag(next, tagName);
      next.gameTags.push({ gameId: id, tagId: tag.id });
    }
  }

  return next;
}

export function deleteGame(catalog, gameId) {
  return deleteGames(catalog, [gameId]);
}

export function deleteGames(catalog, gameIds, now = new Date()) {
  const next = cloneCatalog(catalog);
  const ids = new Set((gameIds ?? []).filter(Boolean));
  const timestamp = now.toISOString();
  next.games = next.games.map((game) => ids.has(game.id)
    ? { ...game, isDeleted: true, updatedAt: timestamp }
    : game);
  return next;
}

export function updatePreferences(catalog, input = {}) {
  return {
    ...cloneCatalog(catalog),
    preferences: normalizePreferences({
      ...catalog?.preferences,
      ...input
    })
  };
}

export function recordPlaySession(catalog, gameId, session = {}) {
  const startedAt = new Date(session.startedAt);
  const endedAt = new Date(session.endedAt);
  if (!gameId || Number.isNaN(startedAt.getTime()) || Number.isNaN(endedAt.getTime())) {
    return { catalog: cloneCatalog(catalog), minutes: 0 };
  }

  const elapsedMs = Math.max(0, endedAt.getTime() - startedAt.getTime());
  const minutes = Math.max(0, Math.round(elapsedMs / 60000));
  if (!minutes) return { catalog: cloneCatalog(catalog), minutes: 0 };

  const next = cloneCatalog(catalog);
  const game = next.games.find((item) => item.id === gameId && !item.isDeleted);
  if (!game) return { catalog: next, minutes: 0 };

  game.playTimeMinutes = normalizeNumber(game.playTimeMinutes) + minutes;
  game.lastPlayedAt = endedAt.toISOString();
  game.updatedAt = endedAt.toISOString();
  if (normalizeProgressStatus(game.progressStatus ?? game.status) === "not_started") {
    game.progressStatus = "playing";
    game.status = legacyStatus("playing");
  }
  return { catalog: next, minutes };
}

export function filterGames(catalog, filters = {}) {
  const query = clean(filters.search).toLocaleLowerCase();
  return activeGames(catalog)
    .filter((game) => matchesKind(catalog, game, filters))
    .filter((game) => {
      if (!query) return true;
      const tagText = getGameTags(catalog, game.id).join(" ");
      const characterText = normalizeCharacters(game.characters)
        .map((character) => `${character.characterName} ${character.characterOriginalName} ${character.castName} ${character.castOriginalName}`)
        .join(" ");
      return [
        game.title,
        game.company,
        game.releaseYear,
        game.status,
        getProgressLabel(game.progressStatus),
        tagText,
        ...arrayOf(game.personalCollections),
        ...arrayOf(game.illustrators),
        characterText
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query);
    })
    .sort(sortGames);
}

export function getNavigationGroups(catalog) {
  const games = activeGames(catalog);
  return {
    companies: countBy(games.map((game) => clean(game.company)).filter(Boolean)),
    years: countBy(games.map((game) => clean(game.releaseYear)).filter(Boolean)).sort((a, b) =>
      b.label.localeCompare(a.label)
    ),
    tags: countBy(arrayOf(catalog.tags).flatMap((tag) => {
      const activeIds = new Set(games.map((game) => game.id));
      const count = arrayOf(catalog.gameTags).filter((link) => link.tagId === tag.id && activeIds.has(link.gameId)).length;
      return Array.from({ length: count }, () => clean(tag.name)).filter(Boolean);
    })),
    collections: countBy(games.flatMap((game) => arrayOf(game.personalCollections))),
    progresses: PROGRESS_STATUSES.map((status) => ({
      label: getProgressLabel(status),
      value: status,
      count: games.filter((game) => normalizeProgressStatus(game.progressStatus ?? game.status) === status).length
    })),
    sister: HAS_SISTER_VALUES.map((value) => ({
      label: value,
      count: games.filter((game) => (game.hasSister ?? "unknown") === value).length
    })),
    statuses: GAME_STATUSES.map((status) => ({
      label: status,
      count: games.filter((game) => game.status === status).length
    }))
  };
}

export function getStats(catalog) {
  const byStatus = Object.fromEntries(GAME_STATUSES.map((status) => [status, 0]));
  const games = activeGames(catalog);
  for (const game of games) {
    const status = GAME_STATUSES.includes(game.status) ? game.status : legacyStatus(game.progressStatus);
    byStatus[status] += 1;
  }

  return {
    total: games.length,
    favorites: games.filter((game) => game.isFavorite).length,
    byStatus
  };
}

export function getGameTags(catalog, gameId) {
  const tagIds = arrayOf(catalog.gameTags).filter((link) => link.gameId === gameId).map((link) => link.tagId);
  return arrayOf(catalog.tags).filter((tag) => tagIds.includes(tag.id)).map((tag) => clean(tag.name)).filter(Boolean);
}

export function getDisplayImages(game = {}) {
  const cover = clean(game.coverPath);
  const hero = clean(game.heroImagePath) || cover;
  const thumbnail = clean(game.thumbnailPath) || cover;
  return {
    cover,
    hero,
    thumbnail,
    hasAnyImage: Boolean(cover || hero || thumbnail)
  };
}

export function validateLaunchTarget(game, exists = () => true) {
  if (!clean(game?.executablePath)) {
    return { ok: false, reason: "启动程序路径为空，请先编辑游戏信息。" };
  }
  if (!exists(game.executablePath)) {
    return { ok: false, reason: "启动程序不存在，请重新选择路径。" };
  }
  return { ok: true, reason: "" };
}

function matchesKind(catalog, game, filters) {
  if (!filters.kind || filters.kind === "all") return true;
  if (filters.kind === "favorites") return game.isFavorite;
  if (filters.kind === "company") return game.company === filters.value;
  if (filters.kind === "year") return game.releaseYear === filters.value;
  if (filters.kind === "status") return game.status === filters.value;
  if (filters.kind === "progress") return normalizeProgressStatus(game.progressStatus ?? game.status) === normalizeProgressStatus(filters.value);
  if (filters.kind === "collection") return arrayOf(game.personalCollections).includes(filters.value);
  if (filters.kind === "sister") return (game.hasSister ?? "unknown") === filters.value;
  if (filters.kind === "tag") return getGameTags(catalog, game.id).includes(filters.value);
  return true;
}

function sortGames(a, b) {
  if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
  if (a.isFavorite && b.isFavorite) return a.favoriteOrder - b.favoriteOrder;
  return clean(b.updatedAt).localeCompare(clean(a.updatedAt));
}

function getOrCreateTag(catalog, name) {
  const existing = catalog.tags.find((tag) => tag.name === name);
  if (existing) return existing;
  const tag = { id: createId("tag"), name };
  catalog.tags.push(tag);
  return tag;
}

function getNextFavoriteOrder(games) {
  return Math.max(0, ...games.map((game) => game.favoriteOrder || 0)) + 1;
}

function getReleaseYear(releaseDate) {
  const value = clean(releaseDate);
  const match = value.match(/\d{4}/);
  return match?.[0] ?? "";
}

export function getProgressLabel(value) {
  return PROGRESS_LABELS[normalizeProgressStatus(value)] ?? PROGRESS_LABELS.not_started;
}

export function normalizeProgressStatus(value) {
  if (PROGRESS_STATUSES.includes(value)) return value;
  if (value === "进行中" || value === "游玩中") return "playing";
  if (value === "未开始") return "not_started";
  if (value === "已完成" || value === "已通关" || value === "已全通") return "completed";
  if (value === "已搁置") return "paused";
  if (value === "已弃坑") return "dropped";
  return "not_started";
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

function normalizeCharacters(values) {
  if (!Array.isArray(values)) return [];
  return mergeCharacters(values.map((character) => ({
    id: clean(character.id) || createId("character"),
    vndbCharacterId: clean(character.vndbCharacterId),
    characterName: clean(character.characterName),
    characterOriginalName: clean(character.characterOriginalName),
    castName: clean(character.castName),
    castOriginalName: clean(character.castOriginalName),
    avatarPath: clean(character.avatarPath),
    avatarSourceUrl: clean(character.avatarSourceUrl),
    routeStatus: ROUTE_STATUSES.includes(character.routeStatus) ? character.routeStatus : "未设置"
  })).filter((character) => character.characterName || character.characterOriginalName || character.castName || character.castOriginalName));
}

function normalizeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
}

function mergeCharacters(characters) {
  const merged = new Map();
  for (const character of characters) {
    const key = character.vndbCharacterId || character.characterOriginalName || character.characterName;
    if (!key) continue;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...character });
      continue;
    }
    existing.characterName ||= character.characterName;
    existing.characterOriginalName ||= character.characterOriginalName;
    existing.avatarPath ||= character.avatarPath;
    existing.avatarSourceUrl ||= character.avatarSourceUrl;
    existing.castName = joinUnique(existing.castName, character.castName);
    existing.castOriginalName = joinUnique(existing.castOriginalName, character.castOriginalName);
  }
  return [...merged.values()];
}

function joinUnique(current, next) {
  return uniqueNames([
    ...String(current ?? "").split(" / "),
    ...String(next ?? "").split(" / ")
  ]).join(" / ");
}

function uniqueNames(values) {
  return [...new Set(arrayOf(values).map(clean).filter(Boolean))];
}

function countBy(values) {
  const counts = new Map();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function cloneCatalog(catalog) {
  return {
    schemaVersion: catalog?.schemaVersion ?? CURRENT_SCHEMA_VERSION,
    appVersion: catalog?.appVersion ?? CURRENT_APP_VERSION,
    version: catalog?.version ?? 1,
    preferences: normalizePreferences(catalog?.preferences),
    games: [...(catalog?.games ?? [])].map((game) => ({ ...game })),
    tags: [...(catalog?.tags ?? [])].map((tag) => ({ ...tag })),
    gameTags: [...(catalog?.gameTags ?? [])].map((link) => ({ ...link }))
  };
}

function normalizePreferences(preferences = {}) {
  const defaults = defaultPreferences();
  return {
    shelfName: clean(preferences.shelfName) || defaults.shelfName,
    shelfSubtitle: clean(preferences.shelfSubtitle) || defaults.shelfSubtitle,
    avatarPath: clean(preferences.avatarPath),
    hasSeenBetaNotice: Boolean(preferences.hasSeenBetaNotice)
  };
}

function defaultPreferences() {
  return {
    shelfName: "葉の棚",
    shelfSubtitle: "Private Visual Novel Archive",
    avatarPath: "",
    hasSeenBetaNotice: false
  };
}

function normalizeGameRecord(input = {}) {
  const progressStatus = normalizeProgressStatus(input.progressStatus ?? input.status);
  const createdAt = clean(input.createdAt);
  const updatedAt = clean(input.updatedAt);
  return {
    id: clean(input.id) || createId("game"),
    title: clean(input.title) || "未命名游戏",
    company: clean(input.company),
    releaseDate: clean(input.releaseDate),
    releaseYear: clean(input.releaseYear) || getReleaseYear(input.releaseDate),
    installPath: clean(input.installPath),
    executablePath: clean(input.executablePath),
    coverPath: clean(input.coverPath),
    heroImagePath: clean(input.heroImagePath),
    thumbnailPath: clean(input.thumbnailPath),
    iconPath: clean(input.iconPath),
    coverSourceUrl: clean(input.coverSourceUrl),
    vndbId: clean(input.vndbId),
    metadataSource: clean(input.metadataSource) || "local",
    originalTitle: clean(input.originalTitle),
    aliases: uniqueNames(input.aliases ?? []),
    description: clean(input.description),
    status: legacyStatus(progressStatus),
    progressStatus,
    hasSister: HAS_SISTER_VALUES.includes(input.hasSister) ? input.hasSister : "unknown",
    personalCollections: uniqueNames(input.personalCollections ?? []),
    illustrators: uniqueNames(input.illustrators ?? []),
    playTimeMinutes: normalizeNumber(input.playTimeMinutes),
    lastPlayedAt: clean(input.lastPlayedAt),
    characters: normalizeCharacters(input.characters ?? []),
    isDeleted: Boolean(input.isDeleted),
    isFavorite: Boolean(input.isFavorite),
    favoriteOrder: normalizeNumber(input.favoriteOrder),
    createdAt,
    updatedAt
  };
}

function activeGames(catalog) {
  return arrayOf(catalog.games).filter((game) => game && typeof game === "object" && !game.isDeleted);
}

function clean(value) {
  return String(value ?? "").trim();
}

function arrayOf(value) {
  return Array.isArray(value) ? value : [];
}

function createId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}
