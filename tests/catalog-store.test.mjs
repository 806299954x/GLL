import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadCatalog, saveCatalog } from "../src/main/catalog-store.mjs";
import { createEmptyCatalog, upsertGame } from "../src/shared/catalog.mjs";

test("loadCatalog creates an empty catalog when the file does not exist", async () => {
  const dir = await mkdtemp(join(tmpdir(), "galgame-catalog-"));
  try {
    const catalog = await loadCatalog(join(dir, "catalog.json"));
    assert.deepEqual(catalog, createEmptyCatalog());
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("saveCatalog persists games and loadCatalog reads them back", async () => {
  const dir = await mkdtemp(join(tmpdir(), "galgame-catalog-"));
  try {
    const filePath = join(dir, "nested", "catalog.json");
    const catalog = upsertGame(createEmptyCatalog(), {
      title: "千恋万花",
      company: "Yuzusoft",
      releaseDate: "2016",
      status: "已通关",
      tags: ["校园"]
    });

    await saveCatalog(filePath, catalog);
    const loaded = await loadCatalog(filePath);

    assert.equal(loaded.schemaVersion, 1);
    assert.equal(loaded.appVersion, "0.1.0-beta");
    assert.equal(loaded.games[0].title, "千恋万花");
    assert.equal(loaded.tags[0].name, "校园");
    assert.equal(loaded.gameTags.length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("loadCatalog migrates legacy files and creates a backup before saving migrated data", async () => {
  const dir = await mkdtemp(join(tmpdir(), "galgame-catalog-"));
  try {
    const filePath = join(dir, "catalog.json");
    const backupDir = join(dir, "backups");
    await writeFile(filePath, JSON.stringify({
      version: 1,
      games: [{ id: "game_1", title: "旧作品", status: "进行中" }],
      tags: [],
      gameTags: []
    }), "utf8");

    const loaded = await loadCatalog(filePath, { backupDir });
    const backupFiles = await readdir(backupDir);
    const reloaded = await loadCatalog(filePath, { backupDir });

    assert.equal(loaded.schemaVersion, 1);
    assert.equal(loaded.appVersion, "0.1.0-beta");
    assert.equal(loaded.games[0].progressStatus, "playing");
    assert.equal(backupFiles.length, 1);
    assert.match(backupFiles[0], /^catalog-before-schema-/);
    assert.equal(reloaded.games[0].title, "旧作品");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("loadCatalog falls back to an empty catalog when the file is invalid", async () => {
  const dir = await mkdtemp(join(tmpdir(), "galgame-catalog-"));
  try {
    const filePath = join(dir, "catalog.json");
    await mkdir(dir, { recursive: true });
    await writeFile(filePath, "{ not json", "utf8");

    const loaded = await loadCatalog(filePath);

    assert.deepEqual(loaded, createEmptyCatalog());
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
