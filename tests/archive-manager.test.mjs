import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { exportArchive, importArchive, readArchiveManifest } from "../src/main/archive-manager.mjs";
import { createEmptyCatalog, upsertGame, updatePreferences } from "../src/shared/catalog.mjs";

test("exportArchive writes a yharchive with manifest, catalog, and referenced assets", async () => {
  const dir = await mkdtemp(join(tmpdir(), "yharchive-export-"));
  try {
    const userDataDir = join(dir, "userData");
    const assetDir = join(userDataDir, "assets");
    await mkdir(assetDir, { recursive: true });
    const coverPath = join(assetDir, "cover.jpg");
    const avatarPath = join(assetDir, "avatar.png");
    await writeFile(coverPath, "cover-bytes");
    await writeFile(avatarPath, "avatar-bytes");

    let catalog = upsertGame(createEmptyCatalog(), {
      title: "RIDDLE JOKER",
      coverPath,
      thumbnailPath: coverPath,
      characters: [{ characterName: "三司 绫濑", castName: "遥 そら", avatarPath }]
    });
    catalog = updatePreferences(catalog, { avatarPath });

    const archivePath = join(dir, "archive.yharchive");
    const result = await exportArchive({ catalog, archivePath, userDataDir });
    const manifest = await readArchiveManifest(archivePath);

    assert.equal(result.gameCount, 1);
    assert.equal(manifest.kind, "yharchive");
    assert.equal(manifest.gameCount, 1);
    assert.deepEqual(result.assetEntries.sort(), ["assets/avatar.png", "assets/cover.jpg"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("importArchive restores catalog and rewrites asset paths into the current userData assets directory", async () => {
  const dir = await mkdtemp(join(tmpdir(), "yharchive-import-"));
  try {
    const sourceUserData = join(dir, "sourceUserData");
    const sourceAssets = join(sourceUserData, "assets");
    await mkdir(sourceAssets, { recursive: true });
    const coverPath = join(sourceAssets, "cover.jpg");
    const avatarPath = join(sourceAssets, "avatar.png");
    await writeFile(coverPath, "cover-bytes");
    await writeFile(avatarPath, "avatar-bytes");

    let catalog = upsertGame(createEmptyCatalog(), {
      title: "Summer Pockets",
      coverPath,
      heroImagePath: coverPath,
      thumbnailPath: coverPath,
      iconPath: coverPath,
      characters: [{ characterName: "鳴瀬 しろは", castName: "小原 好美", avatarPath }]
    });
    catalog = updatePreferences(catalog, { avatarPath });

    const archivePath = join(dir, "archive.yharchive");
    await exportArchive({ catalog, archivePath, userDataDir: sourceUserData });

    const targetUserData = join(dir, "targetUserData");
    const imported = await importArchive({ archivePath, userDataDir: targetUserData });
    const game = imported.catalog.games[0];
    const expectedCover = join(targetUserData, "assets", basename(coverPath));
    const expectedAvatar = join(targetUserData, "assets", basename(avatarPath));

    assert.equal(game.title, "Summer Pockets");
    assert.equal(game.coverPath, expectedCover);
    assert.equal(game.heroImagePath, expectedCover);
    assert.equal(game.thumbnailPath, expectedCover);
    assert.equal(game.iconPath, expectedCover);
    assert.equal(game.characters[0].avatarPath, expectedAvatar);
    assert.equal(imported.catalog.preferences.avatarPath, expectedAvatar);
    assert.equal(await readFile(expectedCover, "utf8"), "cover-bytes");
    assert.equal(await readFile(expectedAvatar, "utf8"), "avatar-bytes");
    assert.equal(existsSync(join(targetUserData, "assets")), true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
