import assert from "node:assert/strict";
import { test } from "node:test";
import { createEmptyCatalog, upsertGame } from "../src/shared/catalog.mjs";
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
} from "../src/renderer/view-state.mjs";

test("getInitialSelection picks the first filtered game", () => {
  let catalog = createEmptyCatalog();
  catalog = upsertGame(catalog, {
    title: "千恋万花",
    status: "已通关",
    tags: ["校园"]
  });

  assert.equal(getInitialSelection(catalog, { kind: "all" }), catalog.games[0].id);
  assert.equal(getInitialSelection(catalog, { kind: "status", value: "未开始" }), "");
});

test("getViewTitle names the active navigation scope", () => {
  assert.equal(getViewTitle({ kind: "all" }), "全部作品");
  assert.equal(getViewTitle({ kind: "favorites" }), "收藏");
  assert.equal(getViewTitle({ kind: "company", value: "Yuzusoft" }), "公司 / Yuzusoft");
  assert.equal(getViewTitle({ kind: "year", value: "2016" }), "年份 / 2016");
  assert.equal(getViewTitle({ kind: "tag", value: "校园" }), "标签 / 校园");
  assert.equal(getViewTitle({ kind: "status", value: "已通关" }), "状态 / 已通关");
  assert.equal(getViewTitle({ kind: "progress", value: "进行中" }), "游玩状态 / 进行中");
  assert.equal(getViewTitle({ kind: "collection", value: "妹妹系合集" }), "个人目录 / 妹妹系合集");
  assert.equal(getViewTitle({ kind: "sister", value: "yes" }), "是否有妹 / 有妹");
});

test("getNavigationSelectionState clears search and selects the first game in the chosen filter", () => {
  let catalog = createEmptyCatalog();
  catalog = upsertGame(catalog, {
    title: "RIDDLE JOKER",
    company: "Yuzusoft",
    progressStatus: "进行中"
  });
  catalog = upsertGame(catalog, {
    title: "Summer Pockets",
    company: "Key",
    progressStatus: "未开始"
  });

  assert.deepEqual(
    getNavigationSelectionState(catalog, { kind: "company", value: "Key" }, "old_selected"),
    {
      activeFilter: { kind: "company", value: "Key" },
      selectedGameId: catalog.games[1].id,
      search: "",
      isDetailOpen: false
    }
  );
});

test("getGameSelectionState keeps local selections inside the current filter", () => {
  let catalog = createEmptyCatalog();
  catalog = upsertGame(catalog, {
    title: "RIDDLE JOKER",
    progressStatus: "进行中"
  });

  assert.deepEqual(
    getGameSelectionState(catalog, { kind: "progress", value: "playing" }, catalog.games[0].id, { search: "" }),
    {
      activeFilter: { kind: "progress", value: "playing" },
      selectedGameId: catalog.games[0].id,
      search: "",
      isDetailOpen: true
    }
  );
});

test("getGameSelectionState moves global entries to all when outside the current filter", () => {
  let catalog = createEmptyCatalog();
  catalog = upsertGame(catalog, {
    title: "RIDDLE JOKER",
    progressStatus: "进行中"
  });
  catalog = upsertGame(catalog, {
    title: "Summer Pockets",
    progressStatus: "未开始"
  });

  assert.deepEqual(
    getGameSelectionState(catalog, { kind: "progress", value: "not_started" }, catalog.games[0].id, {
      globalEntry: true,
      search: "summer"
    }),
    {
      activeFilter: { kind: "all" },
      selectedGameId: catalog.games[0].id,
      search: "",
      isDetailOpen: true
    }
  );
});

test("getResultNotice only reports lightweight filtered or search misses", () => {
  assert.equal(getResultNotice({ totalGames: 0, visibleGames: 0, search: "", filter: { kind: "all" } }), "");
  assert.equal(getResultNotice({ totalGames: 5, visibleGames: 0, search: "", filter: { kind: "company", value: "Key" } }), "当前分类没有作品");
  assert.equal(getResultNotice({ totalGames: 5, visibleGames: 0, search: "riddle", filter: { kind: "all" } }), "没有匹配的搜索结果");
});

test("toGameForm converts a game and tags into editable form values", () => {
  const form = toGameForm(
    {
      id: "game_1",
      title: "Summer Pockets",
      company: "Key",
      releaseDate: "2018",
      installPath: "G:/gal/Summer Pockets",
      executablePath: "G:/gal/Summer Pockets/game.exe",
      coverPath: "",
      description: "夏日故事",
      status: "游玩中",
      isFavorite: true
    },
    ["泣きゲー", "纯爱"]
  );

  assert.equal(form.title, "Summer Pockets");
  assert.equal(form.tags, "泣きゲー, 纯爱");
  assert.equal(form.isFavorite, true);
});

test("toTagInput normalizes comma and Chinese comma separated tags", () => {
  assert.deepEqual(toTagInput("校园，纯爱, FD  "), ["校园", "纯爱", "FD"]);
});

test("character line helpers support optional avatar paths", () => {
  const lines = "三司 绫濑 | 遥 そら | 已通关 | G:/avatars/ayase.png\n在原 七海 | 雫 小雫";

  assert.deepEqual(parseCharacterLines(lines), [
    {
      characterName: "三司 绫濑",
      castName: "遥 そら",
      routeStatus: "已通关",
      avatarPath: "G:/avatars/ayase.png"
    },
    {
      characterName: "在原 七海",
      castName: "雫 小雫",
      routeStatus: "未设置",
      avatarPath: ""
    }
  ]);

  assert.equal(
    stringifyCharacterLines(parseCharacterLines(lines)),
    "三司 绫濑 | 遥 そら | 已通关 | G:/avatars/ayase.png\n在原 七海 | 雫 小雫 | 未设置"
  );
});
