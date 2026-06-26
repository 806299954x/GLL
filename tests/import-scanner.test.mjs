import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createEmptyCatalog, upsertGame } from "../src/shared/catalog.mjs";
import { scanImportDirectory } from "../src/main/import-scanner.mjs";

async function touch(path) {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, "", "utf8");
}

test("scanImportDirectory finds first and second level game folders with executable candidates", async () => {
  const root = await mkdtemp(join(tmpdir(), "gal-scan-"));
  try {
    await touch(join(root, "RIDDLE JOKER", "RiddleJoker.exe"));
    await touch(join(root, "Key", "Summer Pockets", "SiglusEngine.exe"));

    const candidates = await scanImportDirectory(root, createEmptyCatalog());

    assert.deepEqual(candidates.map((candidate) => candidate.title).sort(), ["RIDDLE JOKER", "Summer Pockets"]);
    assert.equal(candidates.find((candidate) => candidate.title === "RIDDLE JOKER").recommendedExe.endsWith("RiddleJoker.exe"), true);
    assert.equal(candidates.find((candidate) => candidate.title === "Summer Pockets").recommendedExe.endsWith("SiglusEngine.exe"), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("scanImportDirectory excludes installer, updater, config, and uninstall executables", async () => {
  const root = await mkdtemp(join(tmpdir(), "gal-scan-"));
  try {
    const gameDir = join(root, "千恋万花");
    await touch(join(gameDir, "setup.exe"));
    await touch(join(gameDir, "update.exe"));
    await touch(join(gameDir, "config.exe"));
    await touch(join(gameDir, "unins000.exe"));
    await touch(join(gameDir, "SenrenBanka.exe"));

    const [candidate] = await scanImportDirectory(root, createEmptyCatalog());

    assert.equal(candidate.title, "千恋万花");
    assert.deepEqual(candidate.exeCandidates.map((item) => item.fileName), ["SenrenBanka.exe"]);
    assert.equal(candidate.recommendedExe.endsWith("SenrenBanka.exe"), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("scanImportDirectory keeps multiple executable candidates and prefers non-engine names", async () => {
  const root = await mkdtemp(join(tmpdir(), "gal-scan-"));
  try {
    const gameDir = join(root, "月に寄りそう乙女の作法");
    await touch(join(gameDir, "BGI.exe"));
    await touch(join(gameDir, "TsukiOto.exe"));

    const [candidate] = await scanImportDirectory(root, createEmptyCatalog());

    assert.deepEqual(candidate.exeCandidates.map((item) => item.fileName).sort(), ["BGI.exe", "TsukiOto.exe"]);
    assert.equal(candidate.recommendedExe.endsWith("TsukiOto.exe"), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("scanImportDirectory marks candidates already present in the catalog", async () => {
  const root = await mkdtemp(join(tmpdir(), "gal-scan-"));
  try {
    const gameDir = join(root, "White Album 2");
    const exePath = join(gameDir, "WA2.exe");
    await touch(exePath);
    const catalog = upsertGame(createEmptyCatalog(), {
      title: "White Album 2",
      installPath: gameDir,
      executablePath: exePath
    });

    const [candidate] = await scanImportDirectory(root, catalog);

    assert.equal(candidate.isDuplicate, true);
    assert.equal(candidate.existingGameId, catalog.games[0].id);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("scanImportDirectory ignores soft deleted games when marking duplicates", async () => {
  const root = await mkdtemp(join(tmpdir(), "galgame-import-"));
  try {
    const gameDir = join(root, "Deleted Game");
    await mkdir(gameDir, { recursive: true });
    const exePath = join(gameDir, "game.exe");
    await writeFile(exePath, "fake");
    const catalog = {
      ...createEmptyCatalog(),
      games: [{ id: "game_deleted", installPath: gameDir, executablePath: exePath, isDeleted: true }]
    };

    const [candidate] = await scanImportDirectory(root, catalog);

    assert.equal(candidate.isDuplicate, false);
    assert.equal(candidate.existingGameId, "");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("scanImportDirectory exposes directory and executable names as search title candidates", async () => {
  const root = await mkdtemp(join(tmpdir(), "galgame-import-"));
  try {
    const gameDir = join(root, "恋天使");
    await mkdir(gameDir, { recursive: true });
    await writeFile(join(gameDir, "OreKoi.exe"), "fake");
    await writeFile(join(gameDir, "SiglusEngine.exe"), "fake");

    const [candidate] = await scanImportDirectory(root, createEmptyCatalog());

    assert.deepEqual(candidate.titleCandidates, ["恋天使", "OreKoi", "SiglusEngine"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
