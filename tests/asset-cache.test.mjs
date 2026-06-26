import assert from "node:assert/strict";
import { readFile, rm, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { test } from "node:test";
import { cacheRemoteImage } from "../src/main/asset-cache.mjs";

test("cacheRemoteImage downloads http images into the assets directory", async () => {
  const dir = await mkdtemp(join(tmpdir(), "galgame-assets-"));
  try {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const targetPath = await cacheRemoteImage("https://t.vndb.org/cv/30/22230.jpg", {
      assetDir: dir,
      slot: "cover",
      fetchImpl: async () => ({
        ok: true,
        headers: new Map([["content-type", "image/jpeg"]]),
        arrayBuffer: async () => bytes.buffer
      })
    });

    assert.equal(extname(targetPath), ".jpg");
    assert.match(targetPath, /cover/);
    assert.deepEqual(new Uint8Array(await readFile(targetPath)), bytes);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("cacheRemoteImage rejects non-http urls", async () => {
  await assert.rejects(
    () => cacheRemoteImage("file:///G:/covers/riddle.jpg", { assetDir: tmpdir() }),
    /Only http and https image URLs are supported/
  );
});

