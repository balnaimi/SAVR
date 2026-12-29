# SAVR

**Store. Verify. Restore.** A private, local-first backup desktop app for Linux, powered by
[restic](https://restic.net).

[Website](https://balnaimi.github.io/SAVR/) · [Releases](https://github.com/balnaimi/SAVR/releases) · [Guide](https://balnaimi.github.io/SAVR/#guide) · [Architecture](docs/architecture.md) · [Security](docs/security.md) · [Roadmap](ROADMAP.md)

[![CI](https://github.com/balnaimi/SAVR/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/balnaimi/SAVR/actions/workflows/ci.yml)
[![Deploy website](https://github.com/balnaimi/SAVR/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/balnaimi/SAVR/actions/workflows/pages.yml)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-2f6f55.svg)](LICENSE)

![SAVR desktop home screen](docs/images/home.png)

SAVR is a **Linux desktop application**, not a browser or mobile application. It wraps the restic
backup engine in a focused Electron interface for repositories, backup sets, snapshots,
verification, restore drills, scheduled maintenance, browsing, retention, and scheduled runs. The
interface defaults to English and can be switched to Arabic from the sidebar.

This repository also contains the static product website in [`site/`](site/). GitHub Pages serves
only that landing, download, and guide site; it does not create or store backups. The website is a
responsive information page, not a browser or mobile version of the app.

## About this project

SAVR is a personal project. I built it for my own backup needs and as a way to learn how to build
software. It follows my own requirements and workflow; I can only design around the needs I know,
so it is not a general-purpose product meant to cover everyone's needs. I published it in case
someone else wants something similar or wants to learn from it. The goal is to learn and make
something useful for myself.

## Features

- **Desktop application** for Linux x86_64. No server, account, browser storage, or mobile app.
- **restic 0.20.0** bundled and checksum-verified at build time.
- **Multiple repositories** on local disks, SFTP servers, or REST servers.
- **Deduplication and compression** across snapshots, with a compression selector per set.
- **Precise backup sets**:
  - choose folders, file categories, extensions, and exclusions;
  - set size and age limits;
  - include hidden files when needed;
  - preview the selection and exclusion reasons before a run.
- **Live progress and history**:
  - scan and transfer progress;
  - cancellation;
  - run logs with per-file errors;
  - a twelve-week activity view and per-set health status.
- **Verification and restore drills**:
  - repository checks, optionally with a sampled full-data pass;
  - last-check status and readable errors;
  - retention previews and pruning on the Health page;
  - a restore drill that restores a small sample from the newest snapshot into a temporary folder
    and verifies the files, with the last result kept per repository.
- **Restore with recoverable conflicts**:
  - restore a whole snapshot or selected files;
  - preview overwrite policy and destination space;
  - files that would be replaced are moved to `.savr-replaced/` inside the destination first.
- **Browsing without restoring**:
  - built-in snapshot browser with filtering, navigation, and file/folder export;
  - read-only FUSE mount for use in the file manager, when FUSE is available.
- **Scheduling**:
  - systemd user timers per backup set;
  - headless `savr --run-set <id>` execution while the window is closed;
  - desktop notifications for scheduled outcomes.
- **Scheduled maintenance**:
  - per-repository systemd user timers for repository checks, restore drills, and optional
    retention pruning;
  - headless `savr --maintenance <repository-id>` runs;
  - retention is skipped if the check or restore drill fails.
- **Built-in user guide**:
  - a Guide page in the sidebar with a quick start and sections for repositories, backup sets,
    scheduling, restore, health, troubleshooting, settings, and backup habits;
  - the same guide opens from the first-run repository screen;
  - collapsible sections, selectable text, and English/Arabic content.
- **Verified in-app updates**:
  - checks for a newer release at startup and from **Check for updates** in Settings;
  - downloads the release AppImage inside the app with progress and cancellation;
  - verifies the published SHA-256 hash before offering **Install and restart** when running as an
    AppImage.
- **Simple and Advanced modes**:
  - Simple mode shows only the core workflow and safe defaults for new users;
  - Advanced mode exposes repository management, filters, compression, retention, Browse,
    Activity, and maintenance;
  - switching modes works from the sidebar, Settings, and first-run setup, and never changes
    backups, passwords, or schedules.
- **Migrations**:
  - several repositories with a switcher in the sidebar;
  - mirror copies to a second repository;
  - import folder selections from Pika Backup and Vorta as a starting point.
- **Privacy**:
  - restic encryption and your repository password;
  - no account, no telemetry, and no SAVR cloud service;
  - update checks contact GitHub; automatic checks fail silently.
- **English and Arabic**:
  - English is the default on first launch;
  - switch languages from the setup screen or sidebar;
  - Arabic strings live in dedicated locale files only:
    `src/renderer/src/locales/ar.ts` and `site/src/i18n/ar.ts`.

## Download

Get the AppImage from the [latest release](https://github.com/balnaimi/SAVR/releases/latest):

```bash
chmod +x savr-*-linux-x86_64.AppImage
./savr-*-linux-x86_64.AppImage
```

If FUSE is unavailable on the system, run it as:

```bash
./savr-*-linux-x86_64.AppImage --appimage-extract-and-run
```

The current release targets x86_64 Linux. Scheduling requires systemd user timers; read-only
mounting requires FUSE.

## Quick start

1. **Add a repository.** Pick a local folder, SFTP, or REST target and set its password. You can
   create a new repository or open an existing restic repository.
2. **Create a backup set.** Choose folders and file types, then preview the selection.
3. **Back it up.** Run the set immediately or schedule it with a systemd timer.
4. **Verify it.** Use the Health page to check the repository, run a restore drill, and decide whether
   scheduled maintenance should also apply retention.
5. **Restore it.** Open a snapshot, browse its files, and restore what you need or mount the
   repository read-only.

If you are new, open **Guide** in the sidebar, or **User guide** on the first-run screen, for a
step-by-step walkthrough of these workflow steps.

The [website guide](https://balnaimi.github.io/SAVR/#guide) covers the same workflow with more
detail.

## Existing restic repositories

SAVR uses restic, so it can open existing restic repositories. In the setup screen choose **Use an
existing repository** and enter the repository location and password.

Your existing snapshots remain untouched. SAVR starts with its own settings, so old backup sets,
schedules, and saved passwords from another backup application are not imported automatically;
recreate those sets in SAVR. The restic command line can still inspect and maintain the same
repositories.

## Security and privacy

- Snapshot data, file names, and repository metadata are encrypted by restic.
- The repository password stays local. SAVR can save it in the system keyring, and also writes a
  private `0600` file for scheduled runs that start without an unlocked keyring. If no keyring is
  available, SAVR can store the password in that private file with the user's explicit choice.
  Scheduled maintenance runs use the same stored password.
- The Electron renderer runs with `contextIsolation` and `sandbox` enabled, without Node
  integration. All restic and filesystem access goes through a typed, validated IPC surface in the
  main process.
- restic runs without a shell. The password is passed through a temporary `0600` file referenced
  by `RESTIC_PASSWORD_FILE`.
- There is no telemetry or analytics. Update checks contact the public GitHub Releases API; a
  downloaded update only fetches its release assets over HTTPS and is verified against the
  published SHA-256 hash before installation. `SAVR_DISABLE_UPDATES=1` disables update checks.
- The password is the only key. There is no recovery key.

See [SECURITY.md](SECURITY.md) and [docs/security.md](docs/security.md) for the full model.

## Development

Requirements:

- Node.js 22.12 or newer (CI uses Node.js 24);
- npm;
- Linux desktop with a display for the Electron UI tests;
- the restic binary is fetched with a pinned SHA-256 checksum.

```bash
npm ci
npm run prepare:electron   # fetch the Electron runtime if it is not installed
npm run prepare:engine     # fetch restic 0.20.0 and verify its checksum
npm run dev
```

The website and desktop app are both in this package:

```bash
npm run site:dev       # landing site at http://localhost:4174/
npm run site:build     # production website into site/dist
npm run build          # Electron main, preload, and renderer into out/
npm run package:linux  # Linux AppImage into release/ (includes a package-content check)
```

The screenshots in [docs/images](docs/images) are generated from a demo repository; no personal data
is included.

## Testing and quality checks

```bash
npm run check           # format, types, lint, unit tests, app build, site build, security scan
npm run test:integration # real restic 0.20.0 backup, scan, and dedupe tests
npm run test:e2e        # Electron smoke test; requires a display
npm run verify          # all of the above
```

On a headless Linux machine, run the UI test through Xvfb:

```bash
xvfb-run -a npm run test:e2e
```

The test suite covers selection rules, content detection, restic argument construction, parsing,
restore safety, scheduling/CLI behavior, IPC wiring, locale parity, website behavior, Arabic
localization isolation, interface-mode defaults and controls, and release metadata. The restic
integration suite creates a real
repository and verifies that backups contain exactly the selected files, deduplicate correctly, and
that scheduled checks, restore drills, and retention pruning work. The Electron test opens the guide
from first-run setup and verifies its navigation from the sidebar, mode switching, and health
flows. Update download tests cover streaming, cancellation, checksum verification, and invalid
release assets.

## Architecture

The app is split into three processes:

```text
src/main/       Electron main process, restic runner, repository stores, scheduling, IPC
src/preload/    Typed contextBridge API exposed as window.api
src/renderer/   React UI (English/Arabic, light/dark themes)
src/shared/     Shared types and IPC channel names
site/           Static React/Vite landing website for GitHub Pages
```

The renderer never spawns a process and never sees a repository password. Main-process functions
validate every IPC request, and every response is a typed result. For details, read
[docs/architecture.md](docs/architecture.md).

## Versioning and releases

SAVR follows [Semantic Versioning](https://semver.org/):

- **Major** for incompatible storage, IPC, or workflow changes.
- **Minor** for new features and compatible improvements.
- **Patch** for fixes, hardening, and documentation.

```bash
npm run release:patch
npm run release:minor
npm run release:major
```

The release script requires a clean tree, runs the full verification suite, moves `CHANGELOG.md`
notes into a dated section, updates `package.json` and `package-lock.json`, then commits and tags
`vX.Y.Z`. The release workflow builds the AppImage and attaches it, plus a SHA-256 checksum, to the
GitHub release. See [docs/releasing.md](docs/releasing.md).

Dependencies follow current stable releases. TypeScript is pinned to 6.0.3 because the current
stable TypeScript ESLint parser supports versions below 6.1; `@types/node` tracks the Node.js 24
runtime bundled by Electron. Dependabot is configured to skip those major updates until upstream
support lands. Restic is pinned in [`vendor/versions.json`](vendor/versions.json).

## Website

The `site/` directory contains the landing page, download section, and guide. It is built with
Vite and React, uses the same English/Arabic and light/dark preferences, and imports the application
screenshots. The GitHub Pages workflow builds it with the repository name as the base path. The site
has no backup or storage functionality.

## Prior art

SAVR uses restic and borrows product ideas from the open-source backup community:

- [restic](https://restic.net) for encrypted, deduplicated snapshots and repository checks.
- [BorgBackup](https://www.borgbackup.org), [Vorta](https://vorta.borgbase.com), and
  [Pika Backup](https://apps.gnome.org/PikaBackup/) for backup sets, schedules, and restore
  workflows.
- [Kopia](https://kopia.io) for exposing retention, compression, and verification as first-class
  controls.
- [Duplicati](https://duplicati.com) for multiple repositories, retention policies, and broad
  destination choices.
- [Backrest](https://github.com/garethgeorge/backrest) for presenting backup operations, history,
  and health in one clear UI.

The [roadmap](ROADMAP.md) lists the next product improvements.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Repository rules include:

- all code, comments, documentation, commit messages, and release notes are English;
- Arabic UI text lives only in the two dedicated `ar.ts` locale files;
- the desktop app defaults to English and the website keeps an explicit language switch;
- tests are required for behavior changes; run `npm run verify` before opening a pull request;
- never commit secrets, `.cache`, `.reference`, downloaded binaries, or build output.

## License

The application and website code is licensed under
[GPL-3.0-or-later](https://www.gnu.org/licenses/gpl-3.0.html). The project copyright and
or-later notice are in [NOTICE](NOTICE); the contact address is bghub@balnaimi.com. The bundled
restic engine is licensed under BSD-2-Clause. Electron, Chromium, and other third-party components
keep their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the `licenses/`
directory.
