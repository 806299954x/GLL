const VNDB_ENDPOINT = "https://api.vndb.org/kana/vn";

const SEARCH_FIELDS = [
  "id",
  "title",
  "alttitle",
  "released",
  "image.thumbnail",
  "developers.name"
].join(",");

const DETAIL_FIELDS = [
  "id",
  "title",
  "alttitle",
  "aliases",
  "released",
  "image.url",
  "developers.name",
  "staff.name",
  "staff.role",
  "va.character.id",
  "va.character.name",
  "va.character.original",
  "va.character.image.url",
  "va.staff.name",
  "va.staff.original"
].join(",");

export function createVndbClient({ fetchImpl = globalThis.fetch } = {}) {
  if (!fetchImpl) {
    throw new Error("fetch is not available in this runtime");
  }

  return {
    async searchVisualNovels(title) {
      const query = String(title ?? "").trim();
      if (!query) {
        return [];
      }

      const payload = {
        filters: ["search", "=", query],
        fields: SEARCH_FIELDS,
        sort: "searchrank",
        results: 8
      };
      const data = await postVndb(fetchImpl, payload);
      return (data.results ?? []).map(mapVndbSearchResult);
    },

    async getVisualNovelDetails(vndbId) {
      const payload = {
        filters: ["id", "=", String(vndbId)],
        fields: DETAIL_FIELDS,
        results: 1
      };
      const data = await postVndb(fetchImpl, payload);
      return data.results?.[0] ?? null;
    }
  };
}

export function mapVndbSearchResult(item = {}) {
  return {
    vndbId: item.id ?? "",
    title: item.title ?? "",
    originalTitle: item.alttitle ?? "",
    releaseDate: item.released ?? "",
    company: item.developers?.[0]?.name ?? "",
    thumbnailUrl: item.image?.thumbnail ?? ""
  };
}

export function mapVndbDetailsToGamePatch(item = {}) {
  return {
    vndbId: item.id ?? "",
    metadataSource: "vndb",
    title: item.title ?? "",
    originalTitle: item.alttitle ?? "",
    aliases: Array.isArray(item.aliases) ? item.aliases : [],
    company: item.developers?.[0]?.name ?? "",
    releaseDate: item.released ?? "",
    coverSourceUrl: item.image?.url ?? "",
    illustrators: extractIllustrators(item.staff ?? []),
    characters: extractCharacters(item.va ?? [])
  };
}

async function postVndb(fetchImpl, payload) {
  const response = await fetchImpl(VNDB_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const body = typeof response.text === "function" ? await response.text() : "";
    throw new Error(`VNDB request failed: ${response.status} ${body}`.trim());
  }

  return response.json();
}

function extractIllustrators(staff) {
  const illustratorRoles = new Set(["art", "chardesign"]);
  return unique(staff
    .filter((person) => illustratorRoles.has(person.role))
    .map((person) => person.name)
    .filter(Boolean));
}

function extractCharacters(voiceActors) {
  return mergeCharacters(voiceActors
    .map((entry) => ({
      vndbCharacterId: entry.character?.id ?? "",
      characterName: entry.character?.name ?? "",
      characterOriginalName: entry.character?.original ?? "",
      castName: entry.staff?.name ?? "",
      castOriginalName: entry.staff?.original ?? "",
      avatarSourceUrl: entry.character?.image?.url ?? "",
      routeStatus: "未设置"
    }))
    .filter((entry) => entry.characterName || entry.characterOriginalName || entry.castName || entry.castOriginalName));
}

function unique(values) {
  return [...new Set(values)];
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
    existing.avatarSourceUrl ||= character.avatarSourceUrl;
    existing.castName = joinUnique(existing.castName, character.castName);
    existing.castOriginalName = joinUnique(existing.castOriginalName, character.castOriginalName);
  }
  return [...merged.values()].map(compactCharacter);
}

function joinUnique(current, next) {
  return unique([
    ...String(current ?? "").split(" / "),
    ...String(next ?? "").split(" / ")
  ].map((value) => value.trim()).filter(Boolean)).join(" / ");
}

function compactCharacter(character) {
  return Object.fromEntries(Object.entries(character).filter(([_key, value]) => value !== ""));
}
