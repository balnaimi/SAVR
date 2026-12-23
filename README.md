# SAVR

**Store. Verify. Restore.** A private, local-first backup vault that runs in your browser.

[Open SAVR](https://balnaimi.github.io/SAVR/) · [Architecture](docs/architecture.md) · [Vault format](docs/vault-format.md) · [Security](SECURITY.md) · [Roadmap](ROADMAP.md)

[![CI](https://github.com/balnaimi/SAVR/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/balnaimi/SAVR/actions/workflows/ci.yml)
[![Deploy to GitHub Pages](https://github.com/balnaimi/SAVR/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/balnaimi/SAVR/actions/workflows/pages.yml)
[![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/license-CC%20BY--NC--SA%204.0-2f6f55.svg)](LICENSE)

![SAVR overview](docs/images/app-overview.png)

SAVR is a browser-native backup application. It stores encrypted snapshots of the folders you
choose in a vault you control, verifies that data later, and restores files or complete snapshots
without an account or server. It is installable as a PWA and continues working offline after the
first load.

SAVR is a clean rebuild of the legacy [Hafiza](https://git.majlis7.net/debe/hafiza) desktop app. The
name is an acronym of **Store And Verify, Restore**. The GitHub Pages site hosts the interface
only; your vault data never leaves your device.

The [landing page screenshot](docs/images/landing.png) shows the signed-out entry point.

## Highlights

- **Folder vaults or browser vaults**
  - Folder vaults use the File System Access API and live in a normal folder you can copy or sync.
  - Browser vaults use the Origin Private File System and work in more browsers.
- **Local encryption by default**
  - AES-256-GCM for every stored object.
  - A random 256-bit master key wrapped by a key derived from your passphrase with
    PBKDF2-HMAC-SHA256 (600,000 iterations by default).
  - Separate encryption, object-ID, and root-authentication subkeys derived with HKDF.
  - Encrypted index, manifests, labels, file names, and contents.
- **Deduplication across snapshots**
  - Content-defined chunking with 64 KiB to 1 MiB chunks.
  - Keyed content IDs let unchanged chunks and small edits reuse existing encrypted objects.
- **Compression**
  - Objects are gzip-compressed when doing so makes them smaller.
- **Careful backup selection**
  - Add folders or use the directory file picker.
  - Edit exclusion patterns, skip hidden files, preview totals, and see excluded, unreadable, and
    unsafe-name counts before storing.
  - Preserve empty directories and detect files that change during a run.
- **Browse and restore**
  - Browse a snapshot folder by folder, search inside it, and select individual files.
  - Restore the whole snapshot or the selection to a folder, with an option to skip existing files.
  - Download a ZIP archive as a portable fallback.
- **Verification with useful output**
  - Verify one snapshot or the whole vault.
  - Decrypt and hash objects, validate manifests and index data, and check every referenced chunk.
  - See counts, duration, error details, and the last verification time.
- **Maintenance**
  - Delete snapshots, clean up unreferenced encrypted objects safely, rename the vault, and change
    the password without re-encrypting snapshots. Browser vaults can also be removed from Settings.
- **English-first interface**
  - English is always the default on first visit.
  - Arabic is available from a button in the header; the translation lives only in
    [`src/i18n/ar.ts`](src/i18n/ar.ts), never in components.
  - Light, dark, and system themes, responsive layout, RTL support, and keyboard-friendly dialogs.
- **Offline PWA**
  - The app shell and fonts are precached; the interface and backup operations work without a
    network after the first visit.

## Browser support

| Feature                               | Chrome / Edge desktop | Firefox                  | Safari             | Mobile browsers             |
| ------------------------------------- | --------------------- | ------------------------ | ------------------ | --------------------------- |
| Browser vault (OPFS)                  | Yes                   | Yes                      | Yes                | Yes                         |
| Folder vault and folder source picker | Yes                   | No                       | No                 | Generally no                |
| Directory file picker fallback        | Yes                   | Yes                      | Yes                | Varies                      |
| Restore directly to a folder          | Yes                   | No                       | No                 | Generally no                |
| ZIP download                          | Yes                   | Yes                      | Yes                | Yes                         |
| Offline PWA                           | Yes                   | Service worker supported | Add to Home Screen | Installable where supported |

Folder support requires the File System Access API. Where it is unavailable, SAVR keeps working
with browser storage, the directory file picker, and ZIP downloads. See
[docs/browser-support.md](docs/browser-support.md) for the complete feature detection and
fallback matrix.

The automated browser suite currently runs on Chromium. The other paths are designed around
feature detection but are not yet covered by CI.

## Quick start

Requirements: Node.js 22.12 or newer and npm.

```bash
npm ci
npm run dev
```

Then open the local URL printed by Vite. To produce and preview the production build:

```bash
npm run build
npm run preview
```

The production build uses `/SAVR/` as its base path by default. Override it when hosting under a
different path:

```bash
BASE_PATH=/my-vault/ npm run build
```

The first browser session needs a secure context (`https://` or `localhost`) for Web Crypto, the
File System Access API, and service workers.

## Testing and quality checks

```bash
npm run format:check   # Prettier
npm run typecheck      # TypeScript
npm run lint           # ESLint
npm test               # Unit, integration, locale, and repository checks
npm run test:e2e       # Playwright browser tests
npm run security:check # Secret and forbidden-path scan
npm run verify         # All of the above, including the browser suite
```

Playwright needs its browser installed once:

```bash
npx playwright install chromium
```

If your Playwright browsers are stored in a custom directory, set
`PLAYWRIGHT_BROWSERS_PATH` to that directory before running the browser suite.

The unit suite covers chunking, encryption, vault lifecycle, verification, cleanup, restore, ZIP
creation, locale key parity, localization isolation, theme handling, and version metadata. The
browser suite covers a browser vault from creation through verification, ZIP restore, deletion and
cleanup; a folder vault with direct restoration, settings changes and remembered unlocking; the
English-to-Arabic switch against mobile overflow; and offline loading through the service worker.

The security check scans every candidate file for common credential formats, forbidden filenames,
and the actual local GitHub token when a `.cache/github-token` file is present. It never prints the
token.

## How it works

1. Pick a vault folder (or choose browser storage) and set a vault password.
2. Choose source folders in **New snapshot**. SAVR scans metadata locally and shows a preview.
3. Storing a snapshot splits files into content-defined chunks, removes duplicates, compresses
   useful chunks, encrypts every object, and writes new objects plus a manifest. A small encrypted
   index records the snapshot.
4. **Verify** reads stored objects, checks authentication tags and content IDs, validates
   manifests, and reports anything missing or damaged.
5. **Restore** decrypts only the files being restored and writes them to a folder or a ZIP.

All engine code runs in the tab. Vault objects are content-addressed encrypted files under
`objects/`; the non-secret `savr.json` root file stores the KDF parameters, wrapped master key,
current index reference, and an authenticated MAC. The exact layout is documented in
[docs/vault-format.md](docs/vault-format.md).

## Privacy and security

- No accounts, telemetry, analytics, uploads, or third-party scripts.
- Passwords are used only in memory and are never stored. The app remembers the last vault
  location (a browser handle or a browser-storage marker) in IndexedDB to make unlocking easier.
- The production HTML includes a strict Content Security Policy. Assets, fonts, and the service
  worker are served from the same origin.
- GitHub Pages only serves the static application. There is no backend that can receive your vault.
- The password is the only way to decrypt a vault. There is no recovery key, so keep it safe.
- See [SECURITY.md](SECURITY.md) and [docs/security.md](docs/security.md) for the threat model,
  browser limitations, and reporting instructions.

## Known limitations

- A vault password cannot be recovered.
- Browser vaults cannot currently be exported as a portable folder. They can be deleted from
  Settings, and folder vaults are removed by deleting their folder. Folder vaults are recommended
  for important data.
- Scheduled and background backups are not available in this web version.
- Original modification timestamps are shown from snapshots but cannot be written back by a web
  app; restored files receive the time of restoration.
- SAVR does not read legacy Hafiza or restic repositories. Keep those backups with Hafiza or the
  restic CLI until their data has been copied into a new SAVR vault and verified.
- Symlink metadata and mount-level browsing (such as FUSE) are not available through browser
  filesystem APIs; SAVR relies on the handles the browser exposes.

## Versioning and releases

SAVR follows [Semantic Versioning](https://semver.org/):

- **Major** for incompatible storage, cryptographic, or vault-format changes.
- **Minor** for new features and compatible workflow improvements.
- **Patch** for fixes, hardening, copy changes, and documentation.

```bash
npm run release:patch
npm run release:minor
npm run release:major
```

The release script requires a clean working tree, runs the full verification suite, updates
`package.json`, `package-lock.json`, and `CHANGELOG.md`, then commits and tags `vX.Y.Z`. It pushes
when a remote is available. See [docs/releasing.md](docs/releasing.md) for the complete checklist.

The runtime and toolchain use current stable releases. TypeScript is intentionally pinned to
6.0.3, the newest release supported by the current stable `typescript-eslint` parser; it will be
advanced when upstream support is available. Dependabot handles grouped minor and patch updates.
`npm audit` reports no vulnerabilities for runtime or development dependencies at this release.

## Deployment

The repository ships two GitHub Actions workflows:

- `.github/workflows/ci.yml` runs formatting, type checking, lint, unit tests, security checks,
  the production build, and the browser suite for pushes and pull requests.
- `.github/workflows/pages.yml` builds the app for the repository base path and deploys `dist` to
  GitHub Pages after checks pass.

Enable GitHub Pages with **GitHub Actions** as the source. The workflow derives the base path from
the repository name, so forks under a different repository name work without code changes.

## Project structure

```text
src/
  App.tsx              App shell, navigation, and operation orchestration
  components/          Shared UI: header, modal, icons, toasts, progress, dialogs
  i18n/                English catalog and isolated Arabic catalog
  lib/                 Vault engine, cryptography, chunking, storage adapters, restore, validation
  pages/               Landing, vault pages, creation, backup, restore, settings, guide
  styles/              Tokens, base components, landing, and app styles
  theme/               Light, dark, and system theme provider
tests/
  unit/                Vitest suites for the engine, UI helpers, and repository policy
  e2e/                 Playwright browser tests
  fixtures/            Small non-sensitive test data
docs/                  Architecture, format, security, browser support, and release docs
scripts/               Icon generation, social image generation, security check, release automation
```

## Prior art and inspiration

The product direction is informed by open-source backup tools and the lessons they have already
taught the community:

- [restic](https://restic.net) for encrypted content-addressed snapshots and regular
  `check --read-data` style verification.
- [BorgBackup](https://www.borgbackup.org), [Vorta](https://vorta.borgbase.com), and
  [Pika Backup](https://apps.gnome.org/PikaBackup/) for approachable backup plans and restore
  workflows.
- [Kopia](https://kopia.io) for exposing compression, verification, and repository maintenance as
  first-class controls.
- [Duplicati](https://duplicati.com) for broad storage scenarios and retention policies.
- [Backrest](https://github.com/garethgeorge/backrest) for a clear, browser-based operations view.

These projects inspired ideas and product choices; SAVR does not copy their code and is not wire
compatible with their repositories. [ROADMAP.md](ROADMAP.md) records the priorities that came out
of this comparison.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Repository-wide rules include:

- All code, comments, documentation, commit messages, and release notes are English.
- Arabic UI strings live only in `src/i18n/ar.ts`; add new keys to both locale catalogs.
- The interface defaults to English and remembers an explicit language change.
- Tests are required for behavior changes; run `npm run verify` before opening a pull request.
- Never commit secrets, credentials, local caches, reference repositories, or generated artifacts.

## License

The application code is licensed under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Third-party components retain
their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the `licenses/`
directory.

SAVR is an independent rebuild. The original Hafiza project was created by the same author.
