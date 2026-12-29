# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project follows
[Semantic Versioning](https://semver.org/).

## Versioning policy

- **Major** (`X.0.0`): incompatible storage, repository, IPC, or workflow changes.
- **Minor** (`X.Y.0`): new features and compatible improvements.
- **Patch** (`X.Y.Z`): bug fixes, security hardening, copy changes, and documentation.

Every release updates this file and `package.json`, runs the full verification suite, and is tagged
`vX.Y.Z`. Run `npm run release:patch`, `npm run release:minor`, or `npm run release:major` to prepare
a release.

## [Unreleased]

### Changed

- Clarified in the README and on the website that SAVR is a personal project built for the
  author's own needs, shared for learning and reuse.

## [2.4.0] - 2026-12-29

### Added

- **Simple and Advanced interface modes**. Simple mode keeps the core workflow and safe defaults:
  Home, backup sets, snapshots, restore, basic health checks, the guide, and settings. Advanced
  mode reveals Browse and Activity, plus file-type filters, compression, retention, repository
  management, mirroring, imports, and maintenance.
- New installations start in Simple mode. Existing installations that already have a repository
  stay in Advanced mode until the user chooses otherwise. Switching modes is available from the
  sidebar, Settings, and the first-run screen; it persists and never changes backups, passwords,
  or schedules.
- The in-app guide and website explain both modes.

## [2.3.1] - 2026-12-26

### Changed

- **Desktop-only interface**. Removed the mobile viewport hint and small-window responsive grid,
  and raised the minimum window size to 1000x640 so the app always uses its desktop layout. SAVR
  has no browser or mobile build.

## [2.3.0] - 2026-12-25

### Added

- **In-app update checks and downloads**. SAVR checks GitHub Releases at startup and can check
  again from **Check for updates** in Settings. When a newer release is available, the update card
  downloads its AppImage inside the app with progress, cancellation, and a SHA-256 verification
  step. The verified file can be shown in the file manager, and when SAVR is running as an AppImage
  it can replace itself and restart after a confirmation.
- Update errors and statuses are available in English and Arabic, and the release page remains
  available as a fallback.

## [2.2.0] - 2026-12-25

### Added

- **Built-in user guide**. A new Guide page in the sidebar gives users a four-step quick start and
  detailed sections for repositories and passwords, backup sets, scheduling, snapshots and restore,
  health and maintenance, troubleshooting, settings, and reliable backup habits. The guide can also
  be opened from the first-run repository screen, uses collapsible sections and selectable text, and
  is fully translated into Arabic.

## [2.1.0] - 2026-12-25

### Added

- **Restore drills** on the Health page. SAVR restores a small deterministic sample from the newest
  snapshot into a temporary folder, verifies the restored files, and keeps the result, including
  failures. The sample is scoped to one backup root so root-owned ancestor directories do not make
  a valid drill fail.
- **Scheduled repository maintenance**. Each repository can now run a repository check (optionally
  with the five-percent data-read pass), a restore drill, and optional retention pruning on its own
  systemd user timer. Retention is skipped when the check or drill fails.
- **Manual maintenance runs** from the Health page, with a confirmation before retention is applied.
- **Persistent health history**: the last repository check, restore drill, and maintenance run are
  saved per repository in `maintenance.json`. The schedule and next timer run are shown live on the
  Health page.
- The headless `--maintenance <repository-id>` command used by maintenance timers.

### Fixed

- Snapshot browsing and restore drills now handle `restic ls --json` output, which is newline-delimited
  JSON rather than one JSON document.
- Retention previews, pruning, and snapshot removal now handle the prune summary that restic prints
  after its JSON forget results.
- Repository checks, restores, and retention now wait up to 30 seconds when another restic process
  holds the repository lock, instead of failing immediately during a background stats refresh.

## [2.0.1] - 2026-12-25

### Changed

- The project is now licensed under GPL-3.0-or-later. The public contact address is
  bghub@balnaimi.com.

### Fixed

- An earlier browser preview left a service worker registered for returning visitors.
  The site now ships a one-time cache-clearing worker that lets the old auto-update client reload
  into the desktop site, after which the new page removes the migration registration.

## [2.0.0] - 2026-12-23

### Added

- **SAVR is a Linux desktop application** built with Electron 45 and powered by restic 0.20.0.
- **Repository management**:
  - local folders, SFTP, and REST repositories;
  - multiple repositories with a sidebar switcher;
  - repository creation, connection tests, renames, and password updates;
  - mirror copies to a second repository;
  - existing restic repositories.
- **Backup sets**:
  - folder selection, file categories, custom extensions, exclusions, size and age filters;
  - hidden-file handling and content-based file detection;
  - selection preview with excluded-file reasons;
  - compression selection per set;
  - group-by settings for restic's parent snapshot behavior.
- **Backup operations**:
  - live scan, transfer, and deduplication progress;
  - cancellation;
  - per-run history, error logs, and a twelve-week activity calendar;
  - stale-set warnings and configurable history limits.
- **Verification and maintenance**:
  - repository checks, optionally with a five-percent data read pass;
  - the Health page with last-check results and problem details;
  - retention previews and pruning;
  - stored-password status and recovery of stale repository locks.
- **Restore and browse**:
  - snapshot browser with filtering, navigation, and file/folder export;
  - read-only FUSE mounting;
  - whole-snapshot and selected-file restore;
  - overwrite policies, space checks, and `.savr-replaced/` conflict preservation.
- **Scheduling**:
  - per-set systemd user timers;
  - headless `--run-set` execution while the GUI is closed;
  - missed-run catch-up and desktop notifications.
- **Desktop integration**:
  - background operation of scheduled backup sets;
  - AppImage packaging for x86_64 Linux;
  - update checks from GitHub Releases.
- **Interface**:
  - English-first startup with a complete Arabic translation in a dedicated file;
  - light, dark, and system themes;
  - the SAVR brand mark, icon set, fonts, and redesigned color system.
- **Website**:
  - a separate static React/Vite site in `site/`;
  - landing page, feature sections, application screenshots, download section, and guide;
  - English and Arabic language switching with light and dark themes.
- **Engineering**:
  - Electron end-to-end test through Playwright;
  - real restic integration tests;
  - site unit tests and a localization isolation test;
  - pinned restic download with SHA-256 verification;
  - AppImage release workflow and GitHub Pages deployment.

### Changed

- The application language defaults to English. The first-run language chooser was removed; the
  setup screen has a small language switch, and the sidebar keeps the full switch.
- The color scheme, app icon, and typography now match the SAVR identity.

### Fixed

- Repository setup now works when no system keyring is available: with the user's consent it can
  store the password in a private local file (`0600`) and use it for initial repository creation.
- The Home statistic that previously displayed an always-zero file count now shows the number of
  backup sets instead.
- Localized labels and setup behavior were cleaned up after the desktop migration.

### Security

- External links are now restricted to `http` and `https`, new windows are denied, and the renderer
  cannot navigate away from the local application page.
- The packaged application is checked to ensure its `app.asar` contains only compiled output and
  `package.json`, with no source trees, tests, or local reference checkouts.

[2.0.0]: https://github.com/balnaimi/SAVR/releases/tag/v2.0.0
[2.0.1]: https://github.com/balnaimi/SAVR/releases/tag/v2.0.1
[2.1.0]: https://github.com/balnaimi/SAVR/releases/tag/v2.1.0
[2.2.0]: https://github.com/balnaimi/SAVR/releases/tag/v2.2.0
[2.3.0]: https://github.com/balnaimi/SAVR/releases/tag/v2.3.0
[2.3.1]: https://github.com/balnaimi/SAVR/releases/tag/v2.3.1
[Unreleased]: https://github.com/balnaimi/SAVR/compare/v2.4.0...HEAD
[2.4.0]: https://github.com/balnaimi/SAVR/releases/tag/v2.4.0
