# Contributing

Thanks for considering a contribution to SAVR. The project values careful, testable changes.

## Ground rules

- Everything in the repository is written in English: code, comments, identifiers, tests, commit
  messages, documentation, and release notes.
- Arabic interface text lives only in the two dedicated catalogs:
  - `src/renderer/src/locales/ar.ts` for the desktop app;
  - `site/src/i18n/ar.ts` for the website.
- Do not put Arabic text in components, comments, test assertions, screenshots descriptions, or
  documentation. A test enforces the localization boundary.
- Keep English as the default interface language on first launch. Language changes are explicit and
  remembered locally.
- Never commit tokens, credentials, passwords, `.env` files, `.cache`, `.reference`, downloaded
  binaries, or generated build output.
- Never test with personal data. Use synthetic fixtures only.
- Run `npm run verify` before opening a pull request. Add tests for behavior changes.

## Development setup

SAVR is a Linux desktop application. It needs Node.js 22.12 or newer, npm, and a desktop display for
the Electron UI test. CI uses Node.js 24.

```bash
npm ci
npm run prepare:electron   # downloads the Electron runtime if necessary
npm run prepare:engine     # downloads restic 0.20.0 and verifies its checksum
npm run dev
```

The website is part of this package:

```bash
npm run site:dev       # Vite dev server for site/
npm run site:build     # static website build in site/dist
```

The GitHub repository uses the SHA-256 Git object format. Use a recent Git client; older clients
that do not understand SHA-256 repositories cannot fetch or push it.

## Useful commands

```bash
npm run dev              # Electron development app
npm run build            # Electron main, preload, and renderer
npm run typecheck        # node, renderer, and website TypeScript projects
npm run lint
npm run format
npm run test             # Vitest unit, integration-style, and website tests
npm run test:integration # real restic 0.20.0 tests
npm run test:e2e         # Electron smoke test through Playwright
npm run check            # format, types, lint, tests, app build, site build, security scan
npm run verify           # check plus restic integration and Electron end-to-end tests
npm run security:check
npm run package:linux    # AppImage in release/
```

On a headless Linux machine the Electron test needs Xvfb:

```bash
xvfb-run -a npm run test:e2e
```

## Architecture rules

- Keep the stack: Electron, electron-vite, React, and TypeScript. Styling is plain CSS with the
  existing tokens; do not add a styling framework.
- All backup, restore, mounting, scheduling, and repository logic belongs in `src/main/`.
- The renderer talks to the main process only through the typed `window.api` preload bridge. Every
  call returns a `Result`.
- restic runs without a shell. The password is passed through a temporary `0600` file referenced by
  `RESTIC_PASSWORD_FILE`. Do not pass passwords as command-line arguments or inject them through
  environment strings.
- File selection belongs to SAVR, not to restic's exclude patterns. See the comments in
  `src/main/filter/` before changing it.
- Scheduling uses systemd user timers and `savr --run-set <id>` headless runs. Preserve the exit
  codes and the `0600` password fallback behavior.
- Preserve Electron hardening: `contextIsolation`, sandboxed renderer, no Node integration, and a
  narrow IPC surface.
- Keep the SAVR brand in `brand/` and generate app icons from it with `npm run gen:icon`.
- Website content lives in `site/`; it is a static landing page and must never create or store
  backups in the browser.

## Tests

- **Unit tests** cover scanning, file types, content detection, command construction, parsing,
  store persistence, scheduling, restore safety, IPC wiring, locale parity, and localization
  boundaries.
- **Integration tests** drive the real restic binary: `npm run test:integration`.
- **Electron end-to-end** tests launch the built app and verify setup, language switching, and
  repository creation: `npm run test:e2e`. They need a working Electron binary and a display.
- **Website tests** render the landing site in jsdom and check default English, language switching,
  guide navigation, download links, and the absence of any browser vault action.

Test files that use the DOM need `// @vitest-environment jsdom` at the top. Do not use real
repositories or personal data in tests.

## Localization workflow

The English catalogs define the key shape:

- desktop: `src/renderer/src/locales/en.ts` and `ar.ts`;
- website: `site/src/i18n/en.ts` and `ar.ts`.

Add the English key first, then add the same key and placeholders to the Arabic catalog. The test
suite checks key parity, placeholder parity, and the Arabic isolation boundary. Interface strings
belong in those catalogs, not in components.

Language names follow the current pattern: the English interface uses Latin-script labels only,
while the Arabic interface may use the Arabic language name for its own label. Do not leak Arabic
strings into English catalogs.

## Commits and pull requests

Use concise imperative subjects, optionally with a conventional prefix:

```text
fix: reject an empty repository path during setup
feat: add import of Hafiza backup sets
docs: explain the restic password fallback
```

Describe the user problem, the approach, the tests run, and any migration or compatibility impact.
Screenshots are welcome for visual changes.

## Versioning

See [docs/releasing.md](docs/releasing.md). User-visible changes go under `## [Unreleased]` in
`CHANGELOG.md`. Do not bump versions in feature pull requests unless maintainers ask.

## Security reporting

Do not open a public issue for a vulnerability. Follow [SECURITY.md](SECURITY.md).

## License

By contributing, you agree that your contributions are licensed under the repository's
CC BY-NC-SA 4.0 license. Third-party code must have a compatible license and be recorded in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
