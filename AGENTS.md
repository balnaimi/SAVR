# Agent guidance

Read this before changing SAVR.

## Project shape

SAVR is a Linux desktop backup application:

- `src/main/`: Electron main process, restic execution, repository stores, scheduling, and IPC.
- `src/preload/`: typed `window.api` bridge.
- `src/renderer/`: React interface.
- `site/`: static landing/download/guide website for GitHub Pages.
- `tests/`: Vitest suites plus the Playwright Electron test.

It is not a browser or mobile application. Do not add browser vaults, browser storage, PWA backup
features, or vault creation to the website.

## Required rules

- Use English for code, comments, documentation, tests, commits, and release notes.
- Arabic UI text belongs only in `src/renderer/src/locales/ar.ts` and `site/src/i18n/ar.ts`.
- Keep English as the default interface language.
- Put every interface string in the locale catalogs.
- Add tests for behavior changes. Run `npm run verify` before declaring work complete.
- Update `CHANGELOG.md` under `## [Unreleased]` for user-visible changes. Follow semantic versioning.
- Never commit secrets, `.cache`, `.reference`, downloaded binaries, or build output.
- Keep the repository public-safe.

## Technical constraints

- Preserve the Electron hardening in `src/main/index.ts` and `src/preload/`.
- restic runs without a shell; passwords travel through `RESTIC_PASSWORD_FILE` temporary files.
- Keep scheduling behavior and exit codes in `src/main/cli.ts` and `src/main/system/schedule.ts`.
- File selection and manifests belong to `src/main/filter/`.
- Keep the AppImage target and the bundled restic version pinned in `vendor/versions.json`.
- The website is static and must not create or store backups.
- The Electron app is desktop-only. Do not add mobile layouts, touch-first navigation, mobile
  viewports, responsive small-screen layouts, or mobile build targets.
- Keep the Simple/Advanced interface split. New pages and controls need an intentional placement:
  advanced-only tools stay hidden in Simple, and Simple must always offer a way back to Advanced.
- Avoid adding a styling framework; use the existing CSS tokens.

## Verification

```bash
npm run check
npm run test:integration
npm run test:e2e
npm run verify
```

`npm run test:e2e` needs a display; use `xvfb-run -a` on headless Linux.

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/releasing.md](docs/releasing.md).
