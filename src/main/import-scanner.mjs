import { readdir, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

const EXCLUDE_EXE_PATTERNS = [
  /^unins/i,
  /uninstall/i,
  /setup/i,
  /config/i,
  /update/i,
  /patch/i,
  /repair/i,
  /tool/i,
  /crash/i
];

const ENGINE_EXE_NAMES = new Set([
  "siglusengine.exe",
  "bgi.exe",
  "malie.exe",
  "rioishiina.exe",
  "krkr.exe",
  "kirikiri.exe"
]);

export async function scanImportDirectory(rootPath, catalog = { games: [] }, options = {}) {
  const maxDepth = options.maxDepth ?? 2;
  const root = resolve(rootPath);
  const gameDirs = await collectGameDirectories(root, maxDepth);
  const existing = getExistingPathMap(catalog);
  const candidates = [];

  for (const dir of gameDirs) {
    const exeCandidates = await findExecutableCandidates(dir);
    if (!exeCandidates.length) continue;

    const recommended = chooseRecommendedExe(exeCandidates);
    const duplicate = existing.get(normalizePath(dir)) || existing.get(normalizePath(recommended.path));
    candidates.push({
      id: createCandidateId(dir),
      title: basename(dir),
      titleCandidates: buildTitleCandidates(dir, exeCandidates),
      installPath: dir,
      exeCandidates,
      recommendedExe: recommended.path,
      isDuplicate: Boolean(duplicate),
      existingGameId: duplicate || ""
    });
  }

  return candidates.sort((a, b) => a.title.localeCompare(b.title));
}

async function collectGameDirectories(root, maxDepth) {
  const result = [];

  async function visit(dir, depth) {
    const entries = await safeReadDir(dir);
    const exeEntries = entries.filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".exe"));
    if (depth > 0 && exeEntries.length > 0) {
      result.push(dir);
      return;
    }
    if (depth >= maxDepth) return;

    for (const entry of entries) {
      if (entry.isDirectory()) {
        await visit(join(dir, entry.name), depth + 1);
      }
    }
  }

  await visit(root, 0);
  return result;
}

async function findExecutableCandidates(dir) {
  const entries = await safeReadDir(dir);
  const candidates = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".exe")) continue;
    if (isExcludedExe(entry.name)) continue;
    const path = join(dir, entry.name);
    const fileStat = await stat(path).catch(() => null);
    candidates.push({
      fileName: entry.name,
      path,
      size: fileStat?.size ?? 0,
      isEngine: ENGINE_EXE_NAMES.has(entry.name.toLowerCase())
    });
  }

  return candidates.sort((a, b) => Number(a.isEngine) - Number(b.isEngine) || a.fileName.localeCompare(b.fileName));
}

function chooseRecommendedExe(candidates) {
  return candidates.find((candidate) => !candidate.isEngine) ?? candidates[0];
}

function buildTitleCandidates(dir, exeCandidates) {
  return unique([
    basename(dir),
    ...exeCandidates.map((exe) => basename(exe.fileName, ".exe"))
  ].filter(Boolean));
}

function isExcludedExe(fileName) {
  return EXCLUDE_EXE_PATTERNS.some((pattern) => pattern.test(fileName));
}

async function safeReadDir(dir) {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function getExistingPathMap(catalog) {
  const map = new Map();
  for (const game of catalog.games ?? []) {
    if (game.isDeleted) continue;
    if (game.installPath) map.set(normalizePath(game.installPath), game.id);
    if (game.executablePath) map.set(normalizePath(game.executablePath), game.id);
  }
  return map;
}

function normalizePath(value) {
  return resolve(String(value ?? "")).toLowerCase();
}

function createCandidateId(dir) {
  return `candidate_${Buffer.from(dir).toString("base64url")}`;
}

function unique(values) {
  return [...new Set(values)];
}
