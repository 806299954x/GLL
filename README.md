# Galgame 收藏库

Windows desktop MVP for managing a local Galgame library.

## Features

- Cover wall as the default library view.
- Compact list view for management and path checks.
- Left navigation by all games, favorites, company, year, tag, and play status.
- Right detail panel with cover, metadata, tags, paths, launch, open folder, and edit actions.
- Add, edit, delete, search, favorite, and status management.
- Local JSON persistence under Electron's `userData` folder.

## Run

```powershell
npm.cmd install
npm.cmd start
```

`npm.cmd install` downloads Electron. The app stores catalog data locally on the current Windows user profile.

## Test

```powershell
npm.cmd test
```
