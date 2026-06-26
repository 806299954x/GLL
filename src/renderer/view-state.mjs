import { filterGames, getProgressLabel } from "../shared/catalog.mjs";

export function getInitialSelection(catalog, filter) {
  return filterGames(catalog, filter)[0]?.id ?? "";
}

export function getNavigationSelectionState(catalog, filter, fallbackSelectedGameId = "") {
  return {
    activeFilter: filter,
    selectedGameId: getInitialSelection(catalog, filter) || fallbackSelectedGameId || "",
    search: "",
    isDetailOpen: false
  };
}

export function getGameSelectionState(catalog, currentFilter, gameId, options = {}) {
  const { globalEntry = false, search = "" } = options;
  const selectedGameId = (catalog.games ?? []).some((game) => game.id === gameId && !game.isDeleted) ? gameId : "";
  const visibleInCurrentFilter = filterGames(catalog, currentFilter).some((game) => game.id === selectedGameId);
  const shouldLeaveFilter = globalEntry && selectedGameId && !visibleInCurrentFilter;

  return {
    activeFilter: shouldLeaveFilter ? { kind: "all" } : currentFilter,
    selectedGameId,
    search: shouldLeaveFilter ? "" : search,
    isDetailOpen: Boolean(selectedGameId)
  };
}

export function getResultNotice({ totalGames = 0, visibleGames = 0, search = "", filter = { kind: "all" } } = {}) {
  if (!totalGames || visibleGames) return "";
  if (String(search ?? "").trim()) return "没有匹配的搜索结果";
  if (filter?.kind && filter.kind !== "all") return "当前分类没有作品";
  return "";
}

export function getViewTitle(filter) {
  if (!filter?.kind || filter.kind === "all") return "全部作品";
  if (filter.kind === "favorites") return "收藏";
  if (filter.kind === "company") return `公司 / ${filter.value}`;
  if (filter.kind === "year") return `年份 / ${filter.value}`;
  if (filter.kind === "tag") return `标签 / ${filter.value}`;
  if (filter.kind === "status") return `状态 / ${filter.value}`;
  if (filter.kind === "progress") return `游玩状态 / ${getProgressLabel(filter.value)}`;
  if (filter.kind === "collection") return `个人目录 / ${filter.value}`;
  if (filter.kind === "sister") return `是否有妹 / ${sisterLabel(filter.value)}`;
  return "全部作品";
}

export function toGameForm(game = {}, tags = []) {
  return {
    id: game.id ?? "",
    title: game.title ?? "",
    company: game.company ?? "",
    releaseDate: game.releaseDate ?? "",
    installPath: game.installPath ?? "",
    executablePath: game.executablePath ?? "",
    coverPath: game.coverPath ?? "",
    description: game.description ?? "",
    status: game.status ?? "未开始",
    isFavorite: Boolean(game.isFavorite),
    tags: tags.join(", ")
  };
}

export function toTagInput(value) {
  return String(value ?? "")
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export function parseCharacterLines(value) {
  return String(value ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [characterName = "", castName = "", routeStatus = "未设置", avatarPath = ""] = line
        .split("|")
        .map((part) => part.trim());
      return {
        characterName,
        castName,
        routeStatus: routeStatus || "未设置",
        avatarPath
      };
    });
}

export function stringifyCharacterLines(characters) {
  return (characters ?? [])
    .map((character) => {
      const parts = [
        character.characterName,
        character.castName,
        character.routeStatus || "未设置",
        character.avatarPath
      ].filter((part, index) => index < 3 || part);
      return parts.join(" | ");
    })
    .join("\n");
}

function sisterLabel(value) {
  return ({ yes: "有妹", no: "无妹", unknown: "未设置" })[value] ?? value ?? "未设置";
}
