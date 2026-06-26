import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, dirname, join, normalize, sep } from "node:path";
import { CURRENT_APP_VERSION, CURRENT_SCHEMA_VERSION, migrateCatalog } from "../shared/catalog.mjs";

const ASSET_FIELDS = ["coverPath", "heroImagePath", "thumbnailPath", "iconPath"];

export async function exportArchive({ catalog, archivePath, userDataDir }) {
  const assetDir = join(userDataDir, "assets");
  const assetMap = collectAssetMap(catalog, assetDir);
  const portableCatalog = rewriteCatalogAssetPaths(catalog, (value) => assetMap.get(value)?.entryName ?? value);
  const manifest = {
    kind: "yharchive",
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appVersion: CURRENT_APP_VERSION,
    exportedAt: new Date().toISOString(),
    gameCount: portableCatalog.games.length,
    assetCount: assetMap.size
  };
  const entries = [
    { name: "manifest.json", data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8") },
    { name: "catalog.json", data: Buffer.from(`${JSON.stringify(portableCatalog, null, 2)}\n`, "utf8") }
  ];
  for (const asset of assetMap.values()) {
    entries.push({ name: asset.entryName, data: await readFile(asset.path) });
  }

  await mkdir(dirname(archivePath), { recursive: true });
  await writeFile(archivePath, createZip(entries));
  return { ...manifest, archivePath, assetEntries: [...assetMap.values()].map((asset) => asset.entryName) };
}

export async function readArchiveManifest(archivePath) {
  const entries = readZip(await readFile(archivePath));
  const manifestEntry = entries.get("manifest.json");
  if (!manifestEntry) throw new Error("档案文件缺少 manifest.json。");
  const manifest = JSON.parse(manifestEntry.toString("utf8"));
  if (manifest.kind !== "yharchive") throw new Error("不是有效的葉の棚档案文件。");
  return manifest;
}

export async function importArchive({ archivePath, userDataDir }) {
  const entries = readZip(await readFile(archivePath));
  const manifestEntry = entries.get("manifest.json");
  const catalogEntry = entries.get("catalog.json");
  if (!manifestEntry || !catalogEntry) throw new Error("档案文件缺少 manifest.json 或 catalog.json。");
  const manifest = JSON.parse(manifestEntry.toString("utf8"));
  if (manifest.kind !== "yharchive") throw new Error("不是有效的葉の棚档案文件。");

  const assetDir = join(userDataDir, "assets");
  const copiedAssets = new Map();
  await mkdir(assetDir, { recursive: true });
  for (const [name, data] of entries.entries()) {
    if (!name.startsWith("assets/")) continue;
    const targetPath = join(assetDir, basename(name));
    await writeFile(targetPath, data);
    copiedAssets.set(name, targetPath);
  }

  const rawCatalog = JSON.parse(catalogEntry.toString("utf8"));
  const rewrittenCatalog = rewriteCatalogAssetPaths(rawCatalog, (value) => {
    const normalized = String(value ?? "").replace(/\\/g, "/");
    return copiedAssets.get(normalized) ?? value;
  });
  const migrated = migrateCatalog(rewrittenCatalog).catalog;
  return { manifest, catalog: migrated, copiedAssets: [...copiedAssets.values()] };
}

function collectAssetMap(catalog, assetDir) {
  const assets = new Map();
  visitCatalogAssetPaths(catalog, (value) => {
    if (!value || !isInsideAssetDir(value, assetDir) || !existsSync(value)) return value;
    const entryName = `assets/${basename(value)}`;
    assets.set(value, { path: value, entryName });
    return value;
  });
  return assets;
}

function rewriteCatalogAssetPaths(catalog, rewrite) {
  const next = structuredClone(catalog);
  visitCatalogAssetPaths(next, rewrite);
  return next;
}

function visitCatalogAssetPaths(catalog, visitor) {
  if (catalog.preferences) {
    catalog.preferences.avatarPath = visitor(catalog.preferences.avatarPath);
  }
  for (const game of catalog.games ?? []) {
    for (const field of ASSET_FIELDS) {
      game[field] = visitor(game[field]);
    }
    for (const character of game.characters ?? []) {
      character.avatarPath = visitor(character.avatarPath);
    }
  }
  return catalog;
}

function isInsideAssetDir(filePath, assetDir) {
  const normalizedFile = normalize(filePath);
  const normalizedAssetDir = normalize(assetDir);
  return normalizedFile === normalizedAssetDir || normalizedFile.startsWith(`${normalizedAssetDir}${sep}`);
}

function createZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = Buffer.from(entry.data);
    const crc = crc32(data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    localParts.push(local, data);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centralParts.push(central);
    offset += local.length + data.length;
  }

  const centralOffset = offset;
  const central = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([...localParts, central, end]);
}

function readZip(buffer) {
  const endOffset = findEndOfCentralDirectory(buffer);
  const entryCount = buffer.readUInt16LE(endOffset + 10);
  const centralOffset = buffer.readUInt32LE(endOffset + 16);
  const entries = new Map();
  let cursor = centralOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error("档案文件 central directory 损坏。");
    const method = buffer.readUInt16LE(cursor + 10);
    if (method !== 0) throw new Error("暂不支持压缩过的 yharchive。");
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    entries.set(name, Buffer.from(buffer.subarray(dataStart, dataStart + compressedSize)));
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function findEndOfCentralDirectory(buffer) {
  for (let offset = buffer.length - 22; offset >= 0; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  throw new Error("不是有效的 zip/yharchive 文件。");
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return crc >>> 0;
});
