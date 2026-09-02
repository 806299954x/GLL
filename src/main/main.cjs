const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require("electron");
const { existsSync } = require("node:fs");
const { copyFile, mkdir } = require("node:fs/promises");
const { basename, dirname, extname, join } = require("node:path");
const { spawn } = require("node:child_process");

let mainWindow;
let catalog;
let catalogPath;
let modules;
const runningSessions = new Map();

async function loadModules() {
  if (!modules) {
    const store = await import("./catalog-store.mjs");
    const importScanner = await import("./import-scanner.mjs");
    const vndbClient = await import("./vndb-client.mjs");
    const assetCache = await import("./asset-cache.mjs");
    const archiveManager = await import("./archive-manager.mjs");
    const catalogTools = await import("../shared/catalog.mjs");
    modules = { ...store, ...importScanner, ...vndbClient, ...assetCache, ...archiveManager, ...catalogTools };
  }
  return modules;
}

async function createWindow() {
  catalogPath = join(app.getPath("userData"), "catalog.json");
  const tools = await loadModules();
  catalog = await tools.loadCatalog(catalogPath, { backupDir: join(app.getPath("userData"), "backups") });

  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 820,
    minWidth: 1040,
    minHeight: 680,
    title: "葉の棚 Beta",
    backgroundColor: "#171a1f",
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  await mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
}

async function persist(nextCatalog) {
  const tools = await loadModules();
  catalog = nextCatalog;
  await tools.saveCatalog(catalogPath, catalog);
  return catalog;
}

async function refreshCatalog() {
  const tools = await loadModules();
  catalog = await tools.loadCatalog(catalogPath, { backupDir: join(app.getPath("userData"), "backups") });
  return catalog;
}

async function settlePlaySession(gameId, endedAt = new Date()) {
  const session = runningSessions.get(gameId);
  if (!session) return { minutes: 0 };
  runningSessions.delete(gameId);

  const tools = await loadModules();
  const result = tools.recordPlaySession(catalog, gameId, {
    startedAt: session.startedAt,
    endedAt: endedAt.toISOString()
  });
  await persist(result.catalog);
  return { minutes: result.minutes };
}

function describeLaunchError(error) {
  if (error?.code === "EACCES") {
    return "启动失败：系统拒绝访问该启动程序。请检查文件权限、杀毒软件拦截，或在编辑里重新选择真正的游戏启动 exe。";
  }
  if (error?.code === "ENOENT") {
    return "启动失败：启动程序不存在，请在编辑里重新选择路径。";
  }
  return `启动失败：${error?.message ?? "未知错误"}`;
}

app.whenReady().then(async () => {
  await createWindow();

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

ipcMain.handle("catalog:load", async () => catalog);

ipcMain.handle("catalog:refresh", async () => refreshCatalog());

ipcMain.handle("system:open-user-data-directory", async () => {
  const result = await shell.openPath(app.getPath("userData"));
  return result ? { ok: false, message: result } : { ok: true, message: "已打开数据目录。" };
});

ipcMain.handle("catalog:save-game", async (_event, input) => {
  const tools = await loadModules();
  return persist(tools.upsertGame(catalog, input));
});

ipcMain.handle("preferences:save", async (_event, input) => {
  const tools = await loadModules();
  return persist(tools.updatePreferences(catalog, input));
});

ipcMain.handle("catalog:delete-game", async (_event, gameId) => {
  const tools = await loadModules();
  return persist(tools.deleteGame(catalog, gameId));
});

ipcMain.handle("catalog:delete-games", async (_event, gameIds) => {
  const tools = await loadModules();
  return persist(tools.deleteGames(catalog, gameIds));
});

ipcMain.handle("import:scan-directory", async (_event, rootPath) => {
  const tools = await loadModules();
  return tools.scanImportDirectory(rootPath, catalog);
});

ipcMain.handle("vndb:search", async (_event, title) => {
  try {
    const tools = await loadModules();
    const client = tools.createVndbClient();
    const results = await client.searchVisualNovels(title);
    return { ok: true, results };
  } catch (error) {
    return { ok: false, message: error.message };
  }
});

ipcMain.handle("vndb:get-details", async (_event, vndbId) => {
  try {
    const tools = await loadModules();
    const client = tools.createVndbClient();
    const details = await client.getVisualNovelDetails(vndbId);
    return { ok: true, patch: tools.mapVndbDetailsToGamePatch(details) };
  } catch (error) {
    return { ok: false, message: error.message };
  }
});

ipcMain.handle("assets:cache-remote-image", async (_event, url, options = {}) => {
  try {
    const tools = await loadModules();
    const assetDir = join(app.getPath("userData"), "assets");
    const path = await tools.cacheRemoteImage(url, {
      assetDir,
      slot: options.slot ?? "cover"
    });
    return { ok: true, path };
  } catch (error) {
    return { ok: false, message: error.message };
  }
});

ipcMain.handle("catalog:launch", async (_event, gameId) => {
  const tools = await loadModules();
  const game = catalog.games.find((item) => item.id === gameId);
  const validation = tools.validateLaunchTarget(game, existsSync);
  if (!validation.ok) return { ok: false, message: validation.reason };

  try {
    const startedAt = new Date().toISOString();
    const child = spawn(game.executablePath, [], {
      cwd: existsSync(game.installPath) ? game.installPath : dirname(game.executablePath),
      stdio: "ignore"
    });

    return await new Promise((resolve) => {
      let didResolve = false;
      child.once("error", (error) => {
        if (didResolve) {
          console.error("Game process emitted an error after launch", error);
          return;
        }
        didResolve = true;
        runningSessions.delete(game.id);
        resolve({ ok: false, message: describeLaunchError(error) });
      });
      child.once("spawn", () => {
        didResolve = true;
        runningSessions.set(game.id, {
          gameId: game.id,
          pid: child.pid,
          executablePath: game.executablePath,
          startedAt
        });
        child.once("exit", () => {
          settlePlaySession(game.id).catch((error) => {
            console.error("Failed to settle play session", error);
          });
        });
        resolve({ ok: true, tracking: true, startedAt, message: "游戏已启动并开始记录。" });
      });
    });
  } catch (error) {
    return { ok: false, message: describeLaunchError(error) };
  }
});

ipcMain.handle("catalog:open-path", async (_event, targetPath) => {
  if (!targetPath || !existsSync(targetPath)) {
    return { ok: false, message: "路径不存在，请先编辑游戏信息。" };
  }
  const result = await shell.openPath(targetPath);
  return result ? { ok: false, message: result } : { ok: true, message: "已打开。" };
});

ipcMain.handle("archive:export", async () => {
  try {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: "导出葉の棚档案",
      defaultPath: `葉の棚-${new Date().toISOString().slice(0, 10)}.yharchive`,
      filters: [
        { name: "葉の棚档案", extensions: ["yharchive"] },
        { name: "所有文件", extensions: ["*"] }
      ]
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true, message: "已取消导出。" };
    const tools = await loadModules();
    const archive = await tools.exportArchive({
      catalog,
      archivePath: result.filePath,
      userDataDir: app.getPath("userData")
    });
    return { ok: true, message: `已导出 ${archive.gameCount} 部作品。`, archive };
  } catch (error) {
    return { ok: false, message: `导出失败：${error.message}` };
  }
});

ipcMain.handle("archive:import", async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "导入葉の棚档案",
      properties: ["openFile"],
      filters: [
        { name: "葉の棚档案", extensions: ["yharchive"] },
        { name: "所有文件", extensions: ["*"] }
      ]
    });
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true, message: "已取消导入。" };

    const tools = await loadModules();
    const manifest = await tools.readArchiveManifest(result.filePaths[0]);
    const confirmation = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      buttons: ["导入并替换", "取消"],
      defaultId: 1,
      cancelId: 1,
      title: "导入档案会替换当前收藏库",
      message: "导入后将替换当前收藏库。",
      detail: `当前数据会自动备份，不会删除本地游戏文件。\n\n档案包含 ${manifest.gameCount ?? 0} 部作品，导出时间：${manifest.exportedAt ?? "未知"}。`
    });
    if (confirmation.response !== 0) return { ok: false, canceled: true, message: "已取消导入。" };

    if (existsSync(catalogPath)) {
      await tools.backupCatalog(catalogPath, join(app.getPath("userData"), "backups"), "archive-import");
    }
    const imported = await tools.importArchive({
      archivePath: result.filePaths[0],
      userDataDir: app.getPath("userData")
    });
    await persist(imported.catalog);
    return { ok: true, message: `已导入 ${imported.catalog.games.length} 部作品。`, catalog };
  } catch (error) {
    return { ok: false, message: `导入失败：${error.message}` };
  }
});

ipcMain.handle("dialog:pick-file", async (_event, options = {}) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openFile"],
    filters: options.filters ?? [{ name: "All Files", extensions: ["*"] }]
  });
  return result.canceled ? "" : result.filePaths[0];
});

ipcMain.handle("dialog:import-image", async (_event, options = {}) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openFile"],
    filters: [
      { name: "图片", extensions: ["jpg", "jpeg", "png", "webp", "gif"] },
      { name: "所有文件", extensions: ["*"] }
    ]
  });
  if (result.canceled || !result.filePaths[0]) return "";

  const sourcePath = result.filePaths[0];
  const safeSlot = String(options.slot || "image").replace(/[^a-z0-9_-]/gi, "");
  const extension = extname(sourcePath) || ".png";
  const fileName = `${Date.now()}-${safeSlot}-${basename(sourcePath, extension).replace(/[^a-z0-9_-]/gi, "_")}${extension}`;
  const assetDir = join(app.getPath("userData"), "assets");
  const targetPath = join(assetDir, fileName);
  await mkdir(assetDir, { recursive: true });
  await copyFile(sourcePath, targetPath);
  return targetPath;
});

ipcMain.handle("dialog:pick-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory"]
  });
  return result.canceled ? "" : result.filePaths[0];
});
