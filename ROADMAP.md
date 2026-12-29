# Roadmap

SAVR is a Linux desktop backup application. This roadmap collects improvements that make the desktop
workflow more reliable and comfortable without weakening the restic format or turning SAVR into a
hosted service.

## Shipped in 2.0.0

- Linux AppImage built with Electron and the bundled restic 0.20.0 engine.
- Local, SFTP, and REST repositories, multiple repositories, and mirror copies.
- Backup sets with file-type, extension, size, age, hidden-file, cache, and content-detection rules.
- Preview before backup, live progress, cancellation, history, error logs, and activity calendar.
- Repository checks, verification with an optional sampled data read, retention previews, pruning,
  and stale-lock recovery.
- Snapshot browsing, selective restore, safe replacement of existing files, FUSE mounting, and file
  export.
- Systemd scheduling with headless runs and desktop notifications.
- English-first interface, isolated Arabic translation, light/dark themes, and an SAVR website with
  a download section and guide.

## Shipped in 2.1.0

- Restore drills from the newest snapshot, with persisted results and readable problem details.
- Per-repository scheduled maintenance for checks, restore drills, and optional retention pruning.
- Headless `--maintenance` runs, timer status, last-run details, and remembered check/drill results.
- Snapshot listing and retention-prune handling for restic 0.20.0's JSON output shapes.

## Shipped in 2.2.0

- A built-in user guide in the sidebar and on the first-run screen, with quick-start steps,
  task-by-task instructions, troubleshooting, and backup habits in English and Arabic.

## Shipped in 2.3.0

- Startup and manual update checks, in-app AppImage downloads with progress and cancellation,
  SHA-256 verification, and an explicit Install and restart flow for AppImage builds.

## Shipped in 2.4.0

- Simple and Advanced interface modes, with a persisted switch in the sidebar, Settings, and
  first-run setup. Simple mode keeps the core workflow while Advanced mode exposes the full toolset.

## Next

### 1. Tray and background presence

SAVR can run scheduled sets headlessly, but closing the window ends the visible application. Add a
system tray option with:

- a menu for backup now, open, pause schedules, and quit;
- minimize-to-tray behavior;
- clear indication that closing the window keeps schedules active;
- a real "quit" action that shuts down timers or leaves them installed, chosen explicitly.

This is inspired by Vorta and desktop backup tools that make schedule state visible without a
permanently open window.

### 2. More repository backends

restic already supports many backends. SAVR exposes local folders, SFTP, and REST. Add guided setup
for:

- S3 and S3-compatible object storage;
- Backblaze B2;
- WebDAV;
- provider-specific examples for common self-hosted targets.

The UI should keep credentials out of repository configuration files and explain which fields are
stored in the local app configuration.

### 3. Mirror schedules and maintenance summaries

Repository checks, restore drills, and retention pruning now have their own per-repository schedule.
Still planned: scheduling mirror copies and a periodic summary of last successful backups and
failures.

### 4. Better restore reports

The restore flow already keeps overwritten files in `.savr-replaced/` and previews the destination.
Add:

- a conflict report that lists every file that would be replaced, skipped, or restored;
- a restore dry run;
- a cleanup action for old `.savr-replaced/` trees;
- a summary after restore with counts, bytes, and the exact recovery directory.

## Later

### 5. Cross-platform builds

The current release is Linux-only. If the app grows beyond Linux, add Windows and macOS installers
after verifying restic, systemd alternatives, keyring support, and filesystem path handling. This
does not change the repository format.

### 6. More languages

Keep English as the key-shape source and Arabic as the first complete translation. Add further
locale catalogs only when a maintainer can keep them in sync; the locale parity tests should expand
to every new catalog.

### 7. Accessibility and keyboard workflows

Add keyboard shortcuts for the main actions, improve landmark and heading semantics across every
page, review focus order in dialogs, and test with screen readers and high-contrast themes.

### 8. Repository and engine maintenance

- Surface restic version updates with a compatibility test against a real repository before
  promoting a new binary.
- Offer a repository metadata integrity report and guided repair commands.
- Add log export and a diagnostics bundle that excludes passwords and repository contents.
- Explore per-set include patterns for advanced users without replacing the preview-first selection
  model.

### 9. Performance for very large repositories

Review the main-process work for large scans and many snapshots. Candidate improvements include
incremental listing, cached counts per set, and streaming progress for very large directories. Keep
the typed IPC boundary and avoid exposing passwords to the renderer.

## Ideas from other tools

The product direction is informed by:

- restic: verification, prune, copy, retention, and repository portability;
- Vorta and Pika Backup: approachable backup sets, schedules, and restore flows;
- Kopia: explicit maintenance and verification controls;
- Duplicati: broad destination choices and retention policies;
- Backrest: a clear desktop/dashboard view of runs, repositories, and health.

These are product references, not code reuse.

## Not planned

- A browser-based vault or browser storage. SAVR is a desktop application.
- A hosted SAVR service that receives repository passwords or plaintext.
- A proprietary repository format that requires SAVR to restore ordinary files.
- Silent background uploads to a vendor account.
