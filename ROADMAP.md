# Roadmap

SAVR 2.0.0 is the Linux desktop rebuild of Hafiza. This roadmap collects improvements that make the
desktop workflow more reliable and comfortable without weakening the restic format or turning SAVR
into a hosted service.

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

## Next

### 1. Import existing Hafiza settings

Users who already have Hafiza repositories can add them with **Use an existing repository**, but
their backup sets, schedules, and other settings start from scratch. Add an explicit migration flow
that:

- finds an existing Hafiza data directory;
- copies repository definitions and backup sets after showing a preview;
- asks for passwords again rather than relying on app-bound encrypted credentials;
- re-creates systemd timers and reports which schedules were migrated.

This keeps the snapshot data identical while removing the most common upgrade friction.

### 2. Tray and background presence

SAVR can run scheduled sets headlessly, but closing the window ends the visible application. Add a
system tray option with:

- a menu for backup now, open, pause schedules, and quit;
- minimize-to-tray behavior;
- clear indication that closing the window keeps schedules active;
- a real "quit" action that shuts down timers or leaves them installed, chosen explicitly.

This is inspired by Vorta and desktop backup tools that make schedule state visible without a
permanently open window.

### 3. More repository backends

restic already supports many backends. SAVR exposes local folders, SFTP, and REST. Add guided setup
for:

- S3 and S3-compatible object storage;
- Backblaze B2;
- WebDAV;
- provider-specific examples for common self-hosted targets.

The UI should keep credentials out of repository configuration files and explain which fields are
stored in the local app configuration.

### 4. Scheduled maintenance and clearer health

Scheduling currently covers backup sets. Add schedule choices for:

- repository checks;
- retention and pruning;
- mirror copies;
- a weekly summary of last successful backups and failures.

The Health page should also show when the last check or prune ran and what the next planned
maintenance operation is. This follows the maintenance-oriented design of restic wrappers such as
Backrest.

### 5. In-app update download and verification

The update notice currently opens the GitHub release in the browser. Add an in-app flow that
downloads the AppImage and its SHA-256 file, verifies the checksum, and only then offers to replace
the current AppImage. Keep the option to open the release page. Any update mechanism must make the
verification result visible rather than silently replacing the executable.

### 6. Better restore reports

The restore flow already keeps overwritten files in `.savr-replaced/` and previews the destination.
Add:

- a conflict report that lists every file that would be replaced, skipped, or restored;
- a restore dry run;
- a cleanup action for old `.savr-replaced/` trees;
- a summary after restore with counts, bytes, and the exact recovery directory.

## Later

### 7. Cross-platform builds

The current release is Linux-only. If the app grows beyond Linux, add Windows and macOS installers
after verifying restic, systemd alternatives, keyring support, and filesystem path handling. This
does not change the repository format.

### 8. More languages

Keep English as the key-shape source and Arabic as the first complete translation. Add further
locale catalogs only when a maintainer can keep them in sync; the locale parity tests should expand
to every new catalog.

### 9. Accessibility and keyboard workflows

Add keyboard shortcuts for the main actions, improve landmark and heading semantics across every
page, review focus order in dialogs, and test with screen readers and high-contrast themes.

### 10. Repository and engine maintenance

- Surface restic version updates with a compatibility test against a real repository before
  promoting a new binary.
- Offer a repository metadata integrity report and guided repair commands.
- Add log export and a diagnostics bundle that excludes passwords and repository contents.
- Explore per-set include patterns for advanced users without replacing the preview-first selection
  model.

### 11. Performance for very large repositories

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
