import { mkdir, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";

const CONTENT_TYPE_EXTENSIONS = new Map([
  ["image/jpeg", ".jpg"],
  ["image/jpg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/gif", ".gif"]
]);

export async function cacheRemoteImage(url, {
  assetDir,
  slot = "image",
  fetchImpl = globalThis.fetch
} = {}) {
  const parsed = new URL(String(url ?? ""));
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only http and https image URLs are supported");
  }
  if (!assetDir) {
    throw new Error("assetDir is required");
  }
  if (!fetchImpl) {
    throw new Error("fetch is not available in this runtime");
  }

  const response = await fetchImpl(parsed.href);
  if (!response.ok) {
    throw new Error(`Image download failed: ${response.status}`);
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  const extension = getImageExtension(response, parsed);
  const safeSlot = safePart(slot || "image");
  const sourceName = safePart(basename(parsed.pathname, extname(parsed.pathname)) || "remote");
  const fileName = `${Date.now()}-${safeSlot}-${sourceName}${extension}`;
  const targetPath = join(assetDir, fileName);

  await mkdir(assetDir, { recursive: true });
  await writeFile(targetPath, bytes);
  return targetPath;
}

function getImageExtension(response, parsedUrl) {
  const contentType = response.headers?.get?.("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (CONTENT_TYPE_EXTENSIONS.has(contentType)) return CONTENT_TYPE_EXTENSIONS.get(contentType);

  const pathExtension = extname(parsedUrl.pathname).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(pathExtension)) {
    return pathExtension === ".jpeg" ? ".jpg" : pathExtension;
  }
  return ".jpg";
}

function safePart(value) {
  return String(value ?? "")
    .replace(/[^a-z0-9_-]/gi, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "image";
}

