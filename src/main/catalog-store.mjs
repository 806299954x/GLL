import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { createEmptyCatalog, migrateCatalog } from "../shared/catalog.mjs";

export async function loadCatalog(filePath, options = {}) {
  let parsed;
  try {
    const raw = await readFile(filePath, "utf8");
    parsed = JSON.parse(raw);
  } catch {
    return createEmptyCatalog();
  }

  const result = normalizeCatalog(parsed);
  if (result.changed) {
    try {
      await backupCatalog(filePath, options.backupDir);
      await saveCatalog(filePath, result.catalog);
    } catch (error) {
      console.warn("Failed to persist migrated catalog", error);
    }
  }
  return result.catalog;
}

export async function saveCatalog(filePath, catalog) {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(normalizeCatalog(catalog).catalog, null, 2)}\n`, "utf8");
}

function normalizeCatalog(value) {
  return migrateCatalog(value);
}

export async function backupCatalog(filePath, backupDir, reason = "schema") {
  const targetDir = backupDir || join(dirname(filePath), "backups");
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  await mkdir(targetDir, { recursive: true });
  await copyFile(filePath, join(targetDir, `catalog-before-${reason}-${timestamp}-${basename(filePath)}`));
}
