const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("galgameLibrary", {
  loadCatalog: () => ipcRenderer.invoke("catalog:load"),
  refreshCatalog: () => ipcRenderer.invoke("catalog:refresh"),
  saveGame: (game) => ipcRenderer.invoke("catalog:save-game", game),
  savePreferences: (preferences) => ipcRenderer.invoke("preferences:save", preferences),
  deleteGame: (gameId) => ipcRenderer.invoke("catalog:delete-game", gameId),
  deleteGames: (gameIds) => ipcRenderer.invoke("catalog:delete-games", gameIds),
  scanImportDirectory: (rootPath) => ipcRenderer.invoke("import:scan-directory", rootPath),
  searchVndb: (title) => ipcRenderer.invoke("vndb:search", title),
  getVndbDetails: (vndbId) => ipcRenderer.invoke("vndb:get-details", vndbId),
  cacheRemoteImage: (url, options) => ipcRenderer.invoke("assets:cache-remote-image", url, options),
  launchGame: (gameId) => ipcRenderer.invoke("catalog:launch", gameId),
  openPath: (targetPath) => ipcRenderer.invoke("catalog:open-path", targetPath),
  openUserDataDirectory: () => ipcRenderer.invoke("system:open-user-data-directory"),
  exportArchive: () => ipcRenderer.invoke("archive:export"),
  importArchive: () => ipcRenderer.invoke("archive:import"),
  pickExecutable: () =>
    ipcRenderer.invoke("dialog:pick-file", {
      filters: [
        { name: "Windows 程序", extensions: ["exe"] },
        { name: "所有文件", extensions: ["*"] }
      ]
    }),
  pickCover: () =>
    ipcRenderer.invoke("dialog:import-image", { slot: "cover" }),
  pickHeroImage: () => ipcRenderer.invoke("dialog:import-image", { slot: "hero" }),
  pickThumbnail: () => ipcRenderer.invoke("dialog:import-image", { slot: "thumbnail" }),
  pickAvatar: () => ipcRenderer.invoke("dialog:import-image", { slot: "avatar" }),
  pickCharacterAvatar: () => ipcRenderer.invoke("dialog:import-image", { slot: "character" }),
  pickFolder: () => ipcRenderer.invoke("dialog:pick-folder")
});
