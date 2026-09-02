import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GAME_STATUSES,
  HAS_SISTER_VALUES,
  CURRENT_APP_VERSION,
  CURRENT_SCHEMA_VERSION,
  PROGRESS_STATUSES,
  createEmptyCatalog,
  upsertGame,
  deleteGame,
  deleteGames,
  filterGames,
  getDisplayImages,
  getNavigationGroups,
  getProgressLabel,
  getStats,
  migrateCatalog,
  normalizeProgressStatus,
  recordPlaySession,
  updatePreferences,
  validateLaunchTarget
} from "../src/shared/catalog.mjs";

test("upsertGame creates a normalized game with tag relations", () => {
  const catalog = createEmptyCatalog();
  const next = upsertGame(catalog, {
    title: "千恋万花",
    company: "Yuzusoft",
    releaseDate: "2016-07-29",
    installPath: "G:/gal/SenrenBanka",
    executablePath: "G:/gal/SenrenBanka/SenrenBanka.exe",
    coverPath: "G:/covers/senren.jpg",
    description: "芳乃线通关。",
    status: "已通关",
    isFavorite: true,
    tags: ["校园", "纯爱", "校园"]
  });

  assert.equal(next.games.length, 1);
  assert.equal(next.games[0].title, "千恋万花");
  assert.equal(next.games[0].releaseYear, "2016");
  assert.equal(next.games[0].favoriteOrder, 1);
  assert.deepEqual(next.tags.map((tag) => tag.name), ["校园", "纯爱"]);
  assert.deepEqual(next.gameTags.map((link) => link.tagId), [next.tags[0].id, next.tags[1].id]);
});

test("createEmptyCatalog includes durable schema metadata", () => {
  const catalog = createEmptyCatalog();

  assert.equal(catalog.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(catalog.appVersion, CURRENT_APP_VERSION);
  assert.equal(catalog.version, 1);
});

test("migrateCatalog upgrades legacy catalog shape and normalizes existing games", () => {
  const migrated = migrateCatalog({
    version: 1,
    preferences: { shelfName: "鸫の棚" },
    games: [
      {
        id: "game_legacy",
        title: "RIDDLE JOKER",
        status: "已通关",
        characters: [{ characterName: "三司 绫濑", castName: "遥 そら" }]
      }
    ],
    tags: [],
    gameTags: []
  });

  assert.equal(migrated.catalog.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(migrated.catalog.appVersion, CURRENT_APP_VERSION);
  assert.equal(migrated.changed, true);
  assert.equal(migrated.catalog.games[0].progressStatus, "completed");
  assert.equal(migrated.catalog.games[0].status, "已通关");
  assert.equal(migrated.catalog.games[0].characters[0].routeStatus, "未设置");
  assert.equal(migrated.catalog.preferences.hasSeenBetaNotice, false);
});

test("catalog views tolerate malformed imported records without crashing", () => {
  const catalog = {
    ...createEmptyCatalog(),
    games: [
      {
        id: "bad_game",
        title: ["数组标题"],
        company: { name: "会社对象" },
        releaseYear: 2025,
        status: "未知状态",
        progressStatus: "weird",
        personalCollections: "不是数组",
        illustrators: "也不是数组",
        characters: { bad: true },
        updatedAt: 12345,
        isDeleted: false
      },
      {
        id: "good_game",
        title: "正常作品",
        company: "Key",
        updatedAt: "2026-06-25T12:00:00.000Z",
        isDeleted: false
      }
    ],
    tags: [{ id: "tag_1", name: { bad: true } }],
    gameTags: [{ gameId: "bad_game", tagId: "tag_1" }]
  };

  assert.doesNotThrow(() => filterGames(catalog, { kind: "all" }));
  assert.doesNotThrow(() => getStats(catalog));
  assert.doesNotThrow(() => getNavigationGroups(catalog));
  assert.deepEqual(filterGames(catalog, { search: "正常" }).map((game) => game.id), ["good_game"]);
});

test("upsertGame stores private shelf metadata, image slots, illustrators, and cast", () => {
  const catalog = createEmptyCatalog();
  const next = upsertGame(catalog, {
    title: "RIDDLE JOKER",
    company: "Yuzusoft",
    releaseDate: "2018-03-30",
    progressStatus: "进行中",
    hasSister: "yes",
    heroImagePath: "G:/assets/riddle-hero.png",
    thumbnailPath: "G:/assets/riddle-thumb.png",
    coverPath: "G:/assets/riddle-cover.png",
    personalCollections: ["补完优先", "妹妹系合集", "补完优先"],
    illustrators: ["こぶいち", "むりりん"],
    playTimeMinutes: 1476,
    lastPlayedAt: "2026-06-21T12:00:00.000Z",
    vndbId: "v22230",
    metadataSource: "vndb",
    originalTitle: "リドルジョーカー",
    aliases: ["Riddle Joker"],
    coverSourceUrl: "https://t.vndb.org/cv/30/22230.jpg",
    iconPath: "G:/assets/riddle-icon.png",
    characters: [
      {
        characterName: "三司 绫濑",
        castName: "遥 そら",
        avatarPath: "G:/assets/ayase.png",
        routeStatus: "已通关"
      }
    ]
  });

  assert.equal(next.games[0].progressStatus, "playing");
  assert.equal(getProgressLabel(next.games[0].progressStatus), "进行中");
  assert.equal(next.games[0].hasSister, "yes");
  assert.deepEqual(next.games[0].personalCollections, ["补完优先", "妹妹系合集"]);
  assert.deepEqual(next.games[0].illustrators, ["こぶいち", "むりりん"]);
  assert.equal(next.games[0].playTimeMinutes, 1476);
  assert.equal(next.games[0].vndbId, "v22230");
  assert.equal(next.games[0].metadataSource, "vndb");
  assert.equal(next.games[0].originalTitle, "リドルジョーカー");
  assert.deepEqual(next.games[0].aliases, ["Riddle Joker"]);
  assert.equal(next.games[0].coverSourceUrl, "https://t.vndb.org/cv/30/22230.jpg");
  assert.equal(next.games[0].iconPath, "G:/assets/riddle-icon.png");
  assert.equal(next.games[0].characters[0].characterName, "三司 绫濑");
});

test("upsertGame preserves original cast names and merges duplicate character rows", () => {
  const next = upsertGame(createEmptyCatalog(), {
    title: "Mashiroiro Symphony",
    characters: [
      {
        vndbCharacterId: "c10",
        characterName: "Yatsuzuka Machi",
        characterOriginalName: "八束 真知",
        castName: "Mizusawa Kei",
        castOriginalName: "水沢 けい",
        routeStatus: "未设置"
      },
      {
        vndbCharacterId: "c10",
        characterName: "Yatsuzuka Machi",
        characterOriginalName: "八束 真知",
        castName: "Kawashima Rino",
        castOriginalName: "かわしまりの",
        routeStatus: "未设置"
      }
    ]
  });

  assert.equal(next.games[0].characters.length, 1);
  assert.equal(next.games[0].characters[0].vndbCharacterId, "c10");
  assert.equal(next.games[0].characters[0].characterOriginalName, "八束 真知");
  assert.equal(next.games[0].characters[0].castName, "Mizusawa Kei / Kawashima Rino");
  assert.equal(next.games[0].characters[0].castOriginalName, "水沢 けい / かわしまりの");
});

test("upsertGame edits an existing game without duplicating tags", () => {
  const catalog = upsertGame(createEmptyCatalog(), {
    title: "Summer Pockets",
    company: "Key",
    releaseDate: "2018-06-29",
    status: "未开始",
    tags: ["泣きゲー"]
  });

  const edited = upsertGame(catalog, {
    id: catalog.games[0].id,
    title: "Summer Pockets REFLECTION BLUE",
    company: "Key",
    releaseDate: "2020-06-26",
    status: "游玩中",
    tags: ["泣きゲー", "FD"]
  });

  assert.equal(edited.games.length, 1);
  assert.equal(edited.games[0].title, "Summer Pockets REFLECTION BLUE");
  assert.equal(edited.games[0].status, "游玩中");
  assert.deepEqual(edited.tags.map((tag) => tag.name), ["泣きゲー", "FD"]);
  assert.equal(edited.gameTags.length, 2);
});

test("deleteGame soft deletes the game and hides it from active views", () => {
  const catalog = upsertGame(createEmptyCatalog(), {
    title: "RIDDLE JOKER",
    company: "Yuzusoft",
    status: "未开始",
    tags: ["校园", "悬疑"]
  });

  const deleted = deleteGame(catalog, catalog.games[0].id);

  assert.equal(deleted.games.length, 1);
  assert.equal(deleted.games[0].isDeleted, true);
  assert.equal(deleted.gameTags.length, 2);
  assert.deepEqual(filterGames(deleted).map((game) => game.title), []);
  assert.equal(deleted.tags.length, 2);
});

test("deleteGames soft deletes multiple games and stats ignore them", () => {
  let catalog = createEmptyCatalog();
  catalog = upsertGame(catalog, {
    title: "RIDDLE JOKER",
    company: "Yuzusoft",
    status: "未开始"
  });
  catalog = upsertGame(catalog, {
    title: "Summer Pockets",
    company: "Key",
    status: "未开始"
  });
  catalog = upsertGame(catalog, {
    title: "千恋万花",
    company: "Yuzusoft",
    status: "已通关"
  });

  const deleted = deleteGames(catalog, [catalog.games[0].id, catalog.games[1].id]);

  assert.deepEqual(deleted.games.map((game) => [game.title, game.isDeleted]), [
    ["RIDDLE JOKER", true],
    ["Summer Pockets", true],
    ["千恋万花", false]
  ]);
  assert.deepEqual(filterGames(deleted).map((game) => game.title), ["千恋万花"]);
  assert.equal(getStats(deleted).total, 1);
  assert.deepEqual(getNavigationGroups(deleted).companies, [{ label: "Yuzusoft", count: 1 }]);
});

test("updatePreferences stores local archive personalization", () => {
  const catalog = createEmptyCatalog();
  const updated = updatePreferences(catalog, {
    shelfName: "鸫の棚",
    shelfSubtitle: "Private Visual Novel Archive",
    avatarPath: "G:/assets/avatar.png",
    hasSeenBetaNotice: true
  });

  assert.deepEqual(updated.preferences, {
    shelfName: "鸫の棚",
    shelfSubtitle: "Private Visual Novel Archive",
    avatarPath: "G:/assets/avatar.png",
    hasSeenBetaNotice: true
  });
  assert.deepEqual(catalog.preferences, {
    shelfName: "葉の棚",
    shelfSubtitle: "Private Visual Novel Archive",
    avatarPath: "",
    hasSeenBetaNotice: false
  });
});

test("recordPlaySession adds elapsed minutes and updates last played time", () => {
  let catalog = createEmptyCatalog();
  catalog = upsertGame(catalog, {
    title: "RIDDLE JOKER",
    playTimeMinutes: 10,
    lastPlayedAt: "2026-06-20T10:00:00.000Z"
  });

  const result = recordPlaySession(catalog, catalog.games[0].id, {
    startedAt: "2026-06-25T12:00:00.000Z",
    endedAt: "2026-06-25T12:05:29.000Z"
  });

  assert.equal(result.minutes, 5);
  assert.equal(result.catalog.games[0].playTimeMinutes, 15);
  assert.equal(result.catalog.games[0].lastPlayedAt, "2026-06-25T12:05:29.000Z");
  assert.equal(result.catalog.games[0].progressStatus, "playing");
  assert.equal(result.catalog.games[0].status, "游玩中");
});

test("recordPlaySession does not override explicit terminal progress states", () => {
  let catalog = createEmptyCatalog();
  catalog = upsertGame(catalog, {
    title: "Finished Work",
    progressStatus: "completed",
    playTimeMinutes: 60
  });

  const result = recordPlaySession(catalog, catalog.games[0].id, {
    startedAt: "2026-06-25T12:00:00.000Z",
    endedAt: "2026-06-25T12:10:00.000Z"
  });

  assert.equal(result.minutes, 10);
  assert.equal(result.catalog.games[0].progressStatus, "completed");
  assert.equal(result.catalog.games[0].playTimeMinutes, 70);
});

test("progress helpers normalize legacy Chinese values to internal enums", () => {
  assert.equal(normalizeProgressStatus("未开始"), "not_started");
  assert.equal(normalizeProgressStatus("进行中"), "playing");
  assert.equal(normalizeProgressStatus("游玩中"), "playing");
  assert.equal(normalizeProgressStatus("已完成"), "completed");
  assert.equal(normalizeProgressStatus("已通关"), "completed");
  assert.equal(normalizeProgressStatus("已搁置"), "paused");
  assert.equal(normalizeProgressStatus("已弃坑"), "dropped");
  assert.equal(getProgressLabel("paused"), "已搁置");
});

test("filterGames supports search, favorites, company, year, tag, and status", () => {
  let catalog = createEmptyCatalog();
  catalog = upsertGame(catalog, {
    title: "千恋万花",
    company: "Yuzusoft",
    releaseDate: "2016-07-29",
    status: "已通关",
    isFavorite: true,
    tags: ["校园", "纯爱"]
  });
  catalog = upsertGame(catalog, {
    title: "Summer Pockets",
    company: "Key",
    releaseDate: "2018-06-29",
    status: "游玩中",
    tags: ["泣きゲー"]
  });

  assert.deepEqual(filterGames(catalog, { search: "yuzu" }).map((game) => game.title), ["千恋万花"]);
  assert.deepEqual(filterGames(catalog, { kind: "favorites" }).map((game) => game.title), ["千恋万花"]);
  assert.deepEqual(filterGames(catalog, { kind: "company", value: "Key" }).map((game) => game.title), ["Summer Pockets"]);
  assert.deepEqual(filterGames(catalog, { kind: "year", value: "2016" }).map((game) => game.title), ["千恋万花"]);
  assert.deepEqual(filterGames(catalog, { kind: "tag", value: "泣きゲー" }).map((game) => game.title), ["Summer Pockets"]);
  assert.deepEqual(filterGames(catalog, { kind: "status", value: "已通关" }).map((game) => game.title), ["千恋万花"]);
});

test("filterGames supports progress, personal collection, sister presence, illustrator, and cast search", () => {
  let catalog = createEmptyCatalog();
  catalog = upsertGame(catalog, {
    title: "RIDDLE JOKER",
    company: "Yuzusoft",
    progressStatus: "进行中",
    hasSister: "yes",
    personalCollections: ["妹妹系合集"],
    illustrators: ["こぶいち"],
    characters: [{ characterName: "在原 七海", castName: "雫 小雫", routeStatus: "未通关" }]
  });
  catalog = upsertGame(catalog, {
    title: "Summer Pockets",
    company: "Key",
    progressStatus: "已完成",
    hasSister: "no",
    personalCollections: ["夏天再玩"],
    illustrators: ["Na-Ga"],
    characters: [{ characterName: "鸣濑 白羽", castName: "小原好美", routeStatus: "已通关" }]
  });

  assert.deepEqual(filterGames(catalog, { kind: "progress", value: "playing" }).map((game) => game.title), ["RIDDLE JOKER"]);
  assert.deepEqual(filterGames(catalog, { kind: "progress", value: "进行中" }).map((game) => game.title), ["RIDDLE JOKER"]);
  assert.deepEqual(filterGames(catalog, { kind: "collection", value: "妹妹系合集" }).map((game) => game.title), ["RIDDLE JOKER"]);
  assert.deepEqual(filterGames(catalog, { kind: "sister", value: "yes" }).map((game) => game.title), ["RIDDLE JOKER"]);
  assert.deepEqual(filterGames(catalog, { search: "こぶいち" }).map((game) => game.title), ["RIDDLE JOKER"]);
  assert.deepEqual(filterGames(catalog, { search: "七海" }).map((game) => game.title), ["RIDDLE JOKER"]);
});

test("navigation groups and stats reflect the current catalog", () => {
  let catalog = createEmptyCatalog();
  catalog = upsertGame(catalog, {
    title: "千恋万花",
    company: "Yuzusoft",
    releaseDate: "2016-07-29",
    status: "已通关",
    isFavorite: true,
    tags: ["校园", "纯爱"]
  });
  catalog = upsertGame(catalog, {
    title: "RIDDLE JOKER",
    company: "Yuzusoft",
    releaseDate: "2018-03-30",
    status: "未开始",
    tags: ["校园"]
  });

  assert.deepEqual(getNavigationGroups(catalog).companies, [{ label: "Yuzusoft", count: 2 }]);
  assert.deepEqual(getNavigationGroups(catalog).years, [{ label: "2018", count: 1 }, { label: "2016", count: 1 }]);
  assert.deepEqual(getNavigationGroups(catalog).tags, [{ label: "校园", count: 2 }, { label: "纯爱", count: 1 }]);
  assert.equal(getStats(catalog).total, 2);
  assert.equal(getStats(catalog).favorites, 1);
  assert.equal(getStats(catalog).byStatus["已通关"], 1);
  assert.equal(getStats(catalog).byStatus["未开始"], 1);
  assert.deepEqual(Object.keys(getStats(catalog).byStatus), GAME_STATUSES);
});

test("navigation groups expose progress, personal collections, and sister filters", () => {
  let catalog = createEmptyCatalog();
  catalog = upsertGame(catalog, {
    title: "RIDDLE JOKER",
    company: "Yuzusoft",
    progressStatus: "进行中",
    hasSister: "yes",
    personalCollections: ["妹妹系合集", "补完优先"]
  });
  catalog = upsertGame(catalog, {
    title: "Summer Pockets",
    company: "Key",
    progressStatus: "已完成",
    hasSister: "unknown",
    personalCollections: ["补完优先"]
  });

  const groups = getNavigationGroups(catalog);
  assert.deepEqual(groups.progresses.map((item) => item.value), PROGRESS_STATUSES);
  assert.deepEqual(groups.progresses.map((item) => item.label), ["未开始", "进行中", "已完成", "已搁置", "已弃坑"]);
  assert.deepEqual(groups.collections, [{ label: "补完优先", count: 2 }, { label: "妹妹系合集", count: 1 }]);
  assert.deepEqual(groups.sister.map((item) => item.label), HAS_SISTER_VALUES);
  assert.equal(groups.sister.find((item) => item.label === "yes").count, 1);
});

test("getDisplayImages falls back from hero and thumbnail to cover and placeholders", () => {
  assert.deepEqual(getDisplayImages({ coverPath: "cover.png", heroImagePath: "hero.png", thumbnailPath: "thumb.png" }), {
    cover: "cover.png",
    hero: "hero.png",
    thumbnail: "thumb.png",
    hasAnyImage: true
  });
  assert.deepEqual(getDisplayImages({ coverPath: "cover.png" }), {
    cover: "cover.png",
    hero: "cover.png",
    thumbnail: "cover.png",
    hasAnyImage: true
  });
  assert.deepEqual(getDisplayImages({}), {
    cover: "",
    hero: "",
    thumbnail: "",
    hasAnyImage: false
  });
});

test("validateLaunchTarget reports missing executables clearly", () => {
  assert.deepEqual(validateLaunchTarget({ executablePath: "" }), {
    ok: false,
    reason: "启动程序路径为空，请先编辑游戏信息。"
  });

  assert.deepEqual(validateLaunchTarget({ executablePath: "G:/missing/game.exe" }, () => false), {
    ok: false,
    reason: "启动程序不存在，请重新选择路径。"
  });

  assert.deepEqual(validateLaunchTarget({ executablePath: "G:/gal/game.exe" }, () => true), {
    ok: true,
    reason: ""
  });
});
