# Architecture

SAVR is a Linux desktop application built with Electron. It is a focused front end around the
bundled [restic](https://restic.net) engine. There is no server, database, browser vault, or
network service owned by the project.

## Processes

```text
Electron main process (src/main)
  - restic child processes, repository/settings stores, systemd timers
  - restore safety, FUSE mounting, update checks, verified downloads, and AppImage replacement
  - IPC handlers and application window

Preload bridge (src/preload)
  - exposes a typed window.api to the renderer
  - every method returns Result<T>

Renderer (src/renderer)
  - React UI, pages, dialogs, English and Arabic catalogs
  - never accesses the filesystem or spawns a process itself

Shared contract (src/shared)
  - TypeScript request/response types and channel names
```

The browser window runs with `contextIsolation: true`, `sandbox: true`, and `nodeIntegration:
false`. The main process is the only place with filesystem, process, and keyring access.

## Repository and settings storage

Application data lives in Electron's user-data directory (`app.getPath('userData')`), which on Linux
is normally under `~/.config/SAVR`. The main process sets the name to SAVR before startup.

Typical files:

```text
~/.config/SAVR/
  settings.json
  repositories.json
  active-repository.json
  sets.json
  history.json
  maintenance.json           per-repository schedule, last check, last drill, last run
  mirror.json
  credentials.json          safeStorage-encrypted passwords on the local keyring
  password-<id>             private 0600 fallback for scheduled runs
  mirror-password           private 0600 fallback for the mirror
  restic-cache/             restic metadata cache
  logs/                     per-command logs
  tmp/                      temporary selection manifests
  updates/                  downloaded and verified AppImage updates
```

Repositories themselves live wherever the user configured them: a local folder, an SFTP target, or
a REST server. SAVR does not store snapshot data in its own data directory unless the user chose a
folder there.

Settings and metadata files are written through a temporary file followed by a rename, so an
interrupted write cannot truncate the previous JSON file. The files contain repository definitions,
backup sets, history, maintenance history, and app preferences; repository passwords are not written
to them.

## restic integration

`src/main/restic/binary.ts` finds the bundled binary:

- in a packaged app: `resources/restic`;
- in development: `vendor/restic` (installed by `npm run prepare:engine`).

The version and SHA-256 checksums are pinned in `vendor/versions.json`. The fetch script verifies the
archive checksum before extracting it. The binary is not committed to Git.

`src/main/restic/commands.ts` builds arguments as arrays, and `src/main/restic/runner.ts` starts the
process directly with `spawn`, without a shell. The runner:

- passes the repository location and restic cache path;
- sets `RESTIC_PASSWORD_FILE` to a temporary `0600` file;
- strips inherited restic password variables (see `src/main/restic/env.ts`);
- streams restic JSON output and progress to the job tracker;
- captures stdout/stderr in a per-command log file.

Repository checks, restores, and retention pass `--retry-lock 30s`, so a background stats refresh or
another short restic operation does not immediately turn into a lock failure.

Most restic commands return one JSON document. `restic ls` returns newline-delimited node records,
and `restic forget --prune` prints the forget groups followed by a prune summary. The runner exposes
both a single-document parser and a JSON-lines parser, so snapshot browsing, drills, and retention do
not depend on one output shape.

The password is never passed as a command-line argument. It is written to a temporary file and
removed when the command finishes. Password temporary directories live under the operating
system's temporary directory, not in the app data folder.

## File selection

SAVR does not use restic's include/exclude globs to select files. restic cannot re-include a file
under an excluded directory, which makes "only these file types" impossible to express reliably.
Instead:

1. `src/main/filter/walk.ts` walks the selected roots and applies the filter rules.
2. The scan can classify files by extension and, when enabled, by content signatures.
3. `src/main/filter/selection.ts` writes the selected paths into a NUL-separated manifest.
4. restic runs `backup --files-from-raw` with that manifest.

The preview shown before a backup uses the same scanner and rules, so the snapshot contains the
files the preview reported. The scan cache can reuse a previous scan when the rules and root metadata
have not changed.

## Backup jobs

`src/main/service.ts` coordinates jobs:

1. Resolve the backup set and its repository.
2. Refresh the selected files and write a temporary manifest.
3. Spawn restic with the set's tags, host, group-by, compression, and files-from arguments.
4. Stream progress to the renderer and append the final history entry.
5. Record the last snapshot and run time on the set.

Active jobs are held in a map by job id. Cancellation sends an interrupt to the child process,
disposes temporary files, and records a cancelled result. A cancelled backup can leave restic
objects in the repository; the user can prune or retain from the Health page.

History entries include file counts, added bytes, processed bytes, status, the set name, and a
reference to the log file. The History page reads these entries and drives snapshot comparison with
`restic diff`.

## Restore and browse

Restore uses `restic restore` with a destination and an overwrite policy. Before writing, SAVR
checks free space and resolves the set of files that would be replaced. `src/main/restore/keep.ts`
moves those files into `.savr-replaced/<timestamp>/` inside the destination, preserving their
relative layout, so a mistaken restore can be reversed.

Restore drills on the Health page choose a small deterministic sample from the newest snapshot,
restore one backup root into a temporary folder, and verify that the selected files exist with the
expected sizes. Restoring from `snapshot-id:<base-directory>` avoids replaying root-owned ancestor
directories, which would otherwise fail ownership changes when SAVR runs as a normal user. The
temporary folder is removed afterwards, while the report is kept in `maintenance.json`.

The Browse page has two independent paths:

- an in-app snapshot browser using `restic ls` and `restic dump` for file/folder export;
- a read-only FUSE mount through `restic mount`, when FUSE is installed.

Mount processes are tracked by the main process and stopped when the app exits.

## Scheduling and headless runs

The scheduler in `src/main/system/schedule.ts` writes systemd user units under the user's config
directory:

```text
savr-backup-<set-id>.service
savr-backup-<set-id>.timer
savr-maintenance-<repository-id>.service
savr-maintenance-<repository-id>.timer
```

The service runs the current app executable with `--run-set <set-id>`. `src/main/cli.ts` parses
that flag and runs one set without opening a window. Exit codes are:

- `0` success;
- `1` backup failed;
- `2` unknown set.

The timer uses `Persistent=true`, so a missed run starts when the machine becomes available again.
Scheduled runs read the password from the keyring or from the private `0600` fallback file.
Desktop notifications report success or failure.

Maintenance units run `--maintenance <repository-id>`. One run performs the configured subset of a
repository check, a restore drill, and retention pruning. Retention is skipped when the check or
drill fails. Exit codes are `0` success, `1` maintenance failed, and `2` unknown repository.

## State and IPC

The preload bridge exposes every supported operation as a typed method. Main-process handlers:

- validate input;
- call service functions;
- catch errors and return `Result<T>` with an error code and detail.

The renderer does not throw unhandled restic failures; it translates known error codes through the
locale catalogs and shows unknown codes with their detail. Read-only pages select a repository
explicitly; write operations use the set's own repository.

## Electron update check and download

On startup, and when the user selects **Check for updates** in Settings, the main process reads
GitHub Releases with an eight-second timeout. If an update is available, the sidebar UpdateNotice
shows its version and size. Startup checks fail silently when offline; manual checks report the
failure. The release page remains available as a fallback.

`src/main/updateDownload.ts` performs the download:

- fetches the release checksum file and requires a digest for the exact AppImage file name;
- streams the AppImage into `updates/` with progress and cancellation;
- hashes while streaming and compares the published SHA-256 before making the file executable;
- deletes mismatches and partial files;
- reuses an already verified copy of the same release.

When SAVR runs as an AppImage, **Install and restart** asks for confirmation, re-hashes the
downloaded file, and starts a detached helper. The helper waits for the current process to exit,
replaces the AppImage, and launches it. Unpacked and development builds offer the verified file and
the release page instead.

`SAVR_DISABLE_UPDATES=1` disables update checks (used by tests and offline demos).

## Website

The `site/` directory is a static React/Vite application. It has no API, no service worker, no
browser storage vault, and no backup functionality. It provides:

- landing sections and product screenshots;
- a download page linking to GitHub Releases;
- a guide for installation, repositories, backup sets, restore, scheduling, and security;
- English and Arabic content, with a language button and theme selector.

GitHub Actions builds it with the repository name as its base path and deploys it to GitHub Pages.
`site/public/sw.js` is a one-time migration worker for visitors who still have the withdrawn
browser-preview service worker registered. It clears the preview caches and replaces the old worker
without a fetch handler, allowing the old auto-update client to reload once into the current site.
The current page then unregisters that migration registration. The current site never registers a
service worker.

## Localization

The app and website each have an English source catalog and an Arabic catalog:

- app: `src/renderer/src/locales/{en,ar}.ts`;
- website: `site/src/i18n/{en,ar}.ts`.

`docs` and comments are English. A test scans text files for Arabic characters and permits them only
in the two Arabic catalogs. Both applications default to English; an explicit language choice is
stored locally.

## Desktop window shell

The desktop UI uses a sidebar for navigation (Home, Backup sets, Snapshots, Restore, Browse,
Activity, Health, Guide, Settings), theme controls, a language switch, the version, and an update
notice. The same navigation scrolls independently when the window is short. The renderer uses plain
CSS tokens in `src/renderer/src/styles/global.css`; there is no CSS framework and no emoji.

The app shell is desktop-only. It has no mobile viewport metadata, mobile navigation, or responsive
small-screen grid; the window minimum is 1000x640 so the four-column desktop layout always fits.
There is no mobile app, web app, or browser build of SAVR.

`src/renderer/src/components/GuideContent.tsx` holds the built-in user guide: a four-step quick
start and collapsible sections for repositories, backup sets, schedules, restore, health,
troubleshooting, settings, and backup habits. `GuidePage.tsx` places it in the main navigation;
`SetupPage.tsx` opens the same content in a dialog before a repository exists. When the guide is
rendered during setup, page shortcuts are hidden. All guide copy lives in the two app locale files.

## Interface modes

`Settings.interfaceMode` is either `simple` or `advanced` and is persisted in `settings.json`.
Fresh installations without a repository start in `simple`. Existing installations with a
repository default to `advanced` when the setting is missing, so an upgrade does not hide tools.
The first-run setup persists the chosen mode before it creates the repository.

Simple mode keeps Home, Backup sets, Snapshots, Restore, Health, Guide, and Settings. It hides
Browse and Activity, simplifies the Home dashboard and backup-set editor, hides snapshot browsing,
deletion, and retention, exposes only the default restore behavior, keeps Health checks and restore
drills without maintenance or retention, hides advanced Settings and setup fields, and removes
guide shortcuts to hidden pages. Health and settings still show the essentials. Advanced mode
renders the complete interface. If the current page becomes hidden, the app returns to Home.

Switching modes only changes what the renderer shows. Backups, schedules, passwords, repository
configuration, and all hidden settings remain untouched. The mode switch is available in the
sidebar, the Settings mode card, and the first-run screen.

## Build and packaging

`electron-vite` produces:

```text
out/main/index.js
out/preload/index.js
out/renderer/index.html and assets
```

`electron-builder` packages the app for Linux as an AppImage. The restic binary and icon are added
as extra resources. The AppImage name is `savr-<version>-linux-x86_64.AppImage`. Build inputs such as
restic and Electron are fetched from pinned releases; neither binary is committed.

The website builds separately into `site/dist`.

`scripts/check-package.mjs` runs after every AppImage build. It rejects an `app.asar` that contains
anything other than `out/` and `package.json`, checks that required resources and license files are
present, and compares the packaged restic binary with `vendor/restic`.

## Tests

- Unit tests run with Vitest and cover the engine, filters, restic arguments and parsing, restore
  safety, restore drills, maintenance storage, scheduling, IPC wiring, locales, the website, and
  localization boundaries, plus update checksum and streaming-download behavior and interface mode
  defaults and controls.
- `npm run test:integration` creates a real restic repository and exercises scanning, backup
  selection, progress totals, deduplication, scheduled checks, restore drills, and retention.
- `npm run test:e2e` launches the built Electron app through Playwright and verifies English
  startup, language switching, repository setup, the Health maintenance UI, and opening and
  navigating the user guide.
