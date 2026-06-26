import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createVndbClient,
  mapVndbDetailsToGamePatch,
  mapVndbSearchResult
} from "../src/main/vndb-client.mjs";

test("searchVisualNovels posts a VNDB search request and maps compact results", async () => {
  const requests = [];
  const client = createVndbClient({
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return jsonResponse({
        results: [
          {
            id: "v22230",
            title: "RIDDLE JOKER",
            alttitle: "リドルジョーカー",
            released: "2018-03-30",
            image: { thumbnail: "https://t.vndb.org/cv/30/22230.jpg" },
            developers: [{ name: "Yuzusoft" }]
          }
        ]
      });
    }
  });

  const results = await client.searchVisualNovels("RIDDLE JOKER");

  assert.equal(requests[0].url, "https://api.vndb.org/kana/vn");
  assert.equal(requests[0].options.method, "POST");
  assert.deepEqual(JSON.parse(requests[0].options.body).filters, ["search", "=", "RIDDLE JOKER"]);
  assert.deepEqual(results, [
    {
      vndbId: "v22230",
      title: "RIDDLE JOKER",
      originalTitle: "リドルジョーカー",
      releaseDate: "2018-03-30",
      company: "Yuzusoft",
      thumbnailUrl: "https://t.vndb.org/cv/30/22230.jpg"
    }
  ]);
});

test("getVisualNovelDetails maps VNDB metadata into local game fields", async () => {
  const client = createVndbClient({
    fetchImpl: async () => jsonResponse({
      results: [
        {
          id: "v22230",
          title: "RIDDLE JOKER",
          alttitle: "リドルジョーカー",
          aliases: ["Riddle Joker"],
          released: "2018-03-30",
          image: { url: "https://t.vndb.org/cv/30/22230.jpg" },
          developers: [{ name: "Yuzusoft" }],
          staff: [
            { name: "こぶいち", role: "art" },
            { name: "むりりん", role: "chardesign" },
            { name: "天宮りつ", role: "scenario" }
          ],
          va: [
            {
              character: {
                name: "三司 あやせ",
                image: { url: "https://t.vndb.org/ch/01/1.jpg" }
              },
              staff: { name: "遥 そら" }
            }
          ]
        }
      ]
    })
  });

  const details = await client.getVisualNovelDetails("v22230");
  const patch = mapVndbDetailsToGamePatch(details);

  assert.equal(patch.vndbId, "v22230");
  assert.equal(patch.metadataSource, "vndb");
  assert.equal(patch.title, "RIDDLE JOKER");
  assert.equal(patch.originalTitle, "リドルジョーカー");
  assert.deepEqual(patch.aliases, ["Riddle Joker"]);
  assert.equal(patch.company, "Yuzusoft");
  assert.equal(patch.releaseDate, "2018-03-30");
  assert.deepEqual(patch.illustrators, ["こぶいち", "むりりん"]);
  assert.equal(patch.coverSourceUrl, "https://t.vndb.org/cv/30/22230.jpg");
  assert.deepEqual(patch.characters, [
    {
      characterName: "三司 あやせ",
      castName: "遥 そら",
      avatarSourceUrl: "https://t.vndb.org/ch/01/1.jpg",
      routeStatus: "未设置"
    }
  ]);
});

test("VNDB client reports non-ok responses with a useful message", async () => {
  const client = createVndbClient({
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      text: async () => "rate limit"
    })
  });

  await assert.rejects(() => client.searchVisualNovels("RIDDLE JOKER"), /VNDB request failed: 429 rate limit/);
});

test("searchVisualNovels skips blank titles", async () => {
  let requestCount = 0;
  const client = createVndbClient({
    fetchImpl: async () => {
      requestCount += 1;
      return jsonResponse({ results: [] });
    }
  });

  assert.deepEqual(await client.searchVisualNovels("   "), []);
  assert.equal(requestCount, 0);
});

test("mapVndbSearchResult tolerates missing optional fields", () => {
  assert.deepEqual(mapVndbSearchResult({ id: "v1", title: "A" }), {
    vndbId: "v1",
    title: "A",
    originalTitle: "",
    releaseDate: "",
    company: "",
    thumbnailUrl: ""
  });
});

test("mapVndbDetailsToGamePatch keeps original names and merges duplicate cast rows", () => {
  const patch = mapVndbDetailsToGamePatch({
    va: [
      {
        character: {
          id: "c10",
          name: "Yatsuzuka Machi",
          original: "八束 真知",
          image: { url: "https://t.vndb.org/ch/10/10.jpg" }
        },
        staff: { name: "Mizusawa Kei", original: "水沢 けい" }
      },
      {
        character: {
          id: "c10",
          name: "Yatsuzuka Machi",
          original: "八束 真知",
          image: { url: "https://t.vndb.org/ch/10/10.jpg" }
        },
        staff: { name: "Kawashima Rino", original: "かわしまりの" }
      }
    ]
  });

  assert.equal(patch.characters.length, 1);
  assert.equal(patch.characters[0].vndbCharacterId, "c10");
  assert.equal(patch.characters[0].characterName, "Yatsuzuka Machi");
  assert.equal(patch.characters[0].characterOriginalName, "八束 真知");
  assert.equal(patch.characters[0].castName, "Mizusawa Kei / Kawashima Rino");
  assert.equal(patch.characters[0].castOriginalName, "水沢 けい / かわしまりの");
});

function jsonResponse(body) {
  return {
    ok: true,
    status: 200,
    json: async () => body
  };
}
