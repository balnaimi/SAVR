# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project
follows [Semantic Versioning](https://semver.org/).

## Versioning policy

- **Major** (`X.0.0`): incompatible storage, cryptographic, or vault-format changes, or releases
  that require users to migrate.
- **Minor** (`X.Y.0`): new features and meaningful workflow improvements that remain compatible
  with existing vaults.
- **Patch** (`X.Y.Z`): bug fixes, security hardening, copy changes, and documentation updates.

Every user-visible release updates this file and `package.json` in the same commit and is tagged
`vX.Y.Z`. The entry for the next release is written under `## [Unreleased]` before the release.
Run `npm run release:patch`, `npm run release:minor`, or `npm run release:major` to prepare a
release.

## [Unreleased]

## [1.0.0] - 2026-12-23

### Added

- **A new browser-native backup vault named SAVR** (Store And Verify, Restore), rebuilt from
  scratch from the legacy Hafiza desktop app.
- **Folder vaults** through the File System Access API, including an empty-folder safety check and
  direct restoration to a chosen folder.
- **Browser vaults** backed by the Origin Private File System for browsers that cannot use a folder
  picker.
- **Local encryption and credential handling**:
  - AES-256-GCM for stored objects.
  - PBKDF2-HMAC-SHA256 with 600,000 iterations by default.
  - A random 256-bit master key wrapped by a password-derived key, with separate encryption,
    object-ID, and root-authentication subkeys.
  - Authenticated root metadata and versioned vault headers.
- **Content-defined chunking and deduplication** across snapshots, using deterministic FastCDC-style
  boundaries with 64 KiB minimum, 256 KiB target, and 1 MiB maximum chunks.
- **Compression** with gzip when it makes an object smaller.
- **Snapshot creation** from one or more folders, with:
  - prefix-safe paths and empty-directory preservation;
  - default junk exclusions and editable glob patterns;
  - optional hidden-file skipping;
  - selection preview, file and byte counts, exclusion reports, and unreadable/unsafe-name warnings;
  - live progress, cancellation, and file-change detection.
- **Snapshot browser** with folder navigation, in-snapshot search, folder and file selection, and
  selected-file counts.
- **Restoration**:
  - whole snapshot or selected files;
  - direct folder restoration with a skip-existing option;
  - in-memory ZIP download with a clear size limit.
- **Verification**:
  - full-vault verification of the index, manifests, referenced chunks, and all stored objects;
  - snapshot-level verification;
  - persisted last-verification results, readable error details, and verified badges.
- **Storage maintenance**:
  - snapshot deletion;
  - conservative cleanup of objects that no current index, manifest, or chunk reference uses;
  - clear reporting of removed and retained objects.
- **Vault operations**:
  - rename the vault;
  - change the password by rewrapping the master key without re-encrypting snapshots;
  - remove a browser vault from Settings with an explicit destructive confirmation;
  - lock and unlock with an in-memory-only session;
  - remember only the last vault location, never the password.
- **English-first interface** with a complete Arabic translation stored separately in
  [`src/i18n/ar.ts`](src/i18n/ar.ts), switchable from a button, with RTL layout support.
- **Light, dark, and system themes**, responsive layouts, keyboard-friendly dialogs, and focus
  management.
- **Installable PWA** with a web manifest, generated icons, and offline caching of the app shell,
  fonts, and static assets.
- **Guide page** covering storage, verification, restore steps, browser support, security,
  privacy, and recovery drills.
- **Public repository hygiene**:
  - secret and forbidden-path scanning in `npm run security:check`;
  - security policy and threat model documentation;
  - GitHub Actions CI for formatting, types, lint, unit tests, browser tests, and security checks;
  - automatic deployment to GitHub Pages.
- **Documentation**:
  - README with local setup, deployment, browser support, and prior-art notes;
  - architecture, vault-format, security, browser-support, and releasing documents;
  - a product roadmap with features and scenarios inspired by open-source backup tools.

### Changed

- Replaced the Electron and restic runtime with a static, local-first web application that runs in
  the browser and can be installed as a PWA.
- Replaced the legacy restic repository format with a browser-native encrypted vault format. Hafiza
  and restic repositories are intentionally not read by SAVR; use Hafiza or the restic CLI to open
  them until the data has been copied into a new SAVR vault.
- Default interface language is English instead of the system language. The chosen language is
  remembered locally after an explicit switch.

### Security

- Encryption keys, index contents, snapshot labels, and file names never leave the local device.
- Provider tokens and other secrets are excluded from the repository; a local security check scans
  tracked and untracked candidate files for common credential patterns and forbidden paths.
- A strict Content Security Policy is injected into production builds.

### Known limitations

- Browser vaults cannot currently be exported as a portable folder; use a folder vault when the
  archive must be copied or synced outside the browser.
- Scheduling and unattended background backups are not available in this web version.
- Browsers do not allow a web app to write original file modification times on restore.
- Legacy Hafiza and restic repositories are not imported.
