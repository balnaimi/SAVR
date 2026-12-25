# Releasing

SAVR uses semantic versioning. SAVR 2.0.0 is the first Linux desktop release.

## Version policy

| Change             | Version bump | Examples                                                                             |
| ------------------ | ------------ | ------------------------------------------------------------------------------------ |
| Breaking           | Major        | New app architecture, incompatible IPC or repository workflow, migration requirement |
| Feature            | Minor        | New repository backend, new restore mode, new UI capability                          |
| Fix or maintenance | Patch        | Bug fix, security hardening, documentation, copy change                              |

The restic repository format itself is owned by restic; SAVR does not introduce a second format.

## Preparing a release

1. Ensure the intended changes are on `main` and the working tree is clean.
2. Add user-visible notes under `## [Unreleased]` in `CHANGELOG.md`.
3. Run the full suite:

   ```bash
   npm run verify
   ```

   This runs formatting, type checking, lint, unit tests, the Electron build, website build,
   security scan, real restic integration tests, and the Electron end-to-end test. The UI test needs
   a display; on a headless machine use `xvfb-run -a npm run verify`.

4. Choose the bump:

   ```bash
   npm run release:patch
   npm run release:minor
   npm run release:major
   ```

The release script:

- refuses to run on a dirty tree or an existing tag;
- runs `npm run verify` unless `--skip-checks` is used;
- moves the Unreleased notes into a dated section;
- updates `package.json`, `package-lock.json`, and `CHANGELOG.md`;
- commits `chore(release): vX.Y.Z`;
- creates an annotated tag and pushes it when a remote is configured.

Useful commands:

```bash
node scripts/release.mjs patch --dry-run
node scripts/release.mjs minor --no-push
node scripts/release.mjs major --skip-checks
```

`--skip-checks` is only for environments where CI will run immediately. Prefer the default locally.

## Release workflow

Pushing a tag matching `v*` runs `.github/workflows/release.yml`:

1. installs locked dependencies and the Electron runtime;
2. runs the full verification suite under Xvfb;
3. builds the Linux AppImage with the bundled restic binary;
4. checks that the tag matches `package.json`;
5. creates or updates the GitHub release with the matching CHANGELOG section;
6. uploads the AppImage and its SHA-256 checksum.

The artifact is named:

```text
savr-<version>-linux-x86_64.AppImage
```

The release also reveals the generated `APPIMAGE` file's SHA-256 on the release page. Verify it with:

```bash
sha256sum -c savr-<version>-linux-x86_64.AppImage.sha256
```

The application checks GitHub Releases at startup and from Settings. When a newer release includes
both the AppImage and its `.sha256` asset, SAVR can download and verify it in the app and offer
**Install and restart** when running as an AppImage. Keep both assets in every release; a release
without the checksum is not eligible for in-app download.

`npm run package:linux` ends with `scripts/check-package.mjs`. That check fails if `app.asar`
contains anything other than `out/` and `package.json`, if packaged resources are missing, if the
packaged restic binary differs from `vendor/restic`, or if the expected AppImage is not present.

## Website deployment

Pushing to `main` runs `.github/workflows/pages.yml`. It builds `site/` for the repository base path
and deploys it to GitHub Pages. The site is static and has no backup functionality.

## CI

`.github/workflows/ci.yml` runs on pushes and pull requests:

- format check;
- type checks for main, renderer, and website;
- lint;
- unit and website tests;
- production app build and website build;
- security scan;
- real restic integration tests;
- Electron end-to-end test under Xvfb.

## Dependency policy

- Dependencies use current stable releases and the lockfile is committed.
- Dependabot opens grouped minor and patch updates; major versions are reviewed individually.
- **TypeScript** is held at `~6.0.3` because the current stable TypeScript ESLint parser supports
  versions below 6.1. Dependabot skips TypeScript major updates until that support exists.
- **`@types/node`** tracks the Node.js 24 runtime bundled by Electron 45. Its major updates are
  skipped until Electron moves to a newer Node major. This avoids using Node 26-only APIs in the
  main process.
- Restic is pinned in [`vendor/versions.json`](../vendor/versions.json) and verified by SHA-256.
  Updating restic requires updating the version, asset names, and checksums, then running the real
  integration suite and an AppImage package test.
- Run `npm audit` after dependency changes. At the time of 2.0.0, advisories remain in
  electron-builder's build-only transitive dependencies (`tar`, `minimatch`, and `semver`). They
  are not shipped in the application: `scripts/check-package.mjs` requires `app.asar` to contain
  only `out/` and `package.json`. Do not run `npm audit fix --force` to downgrade electron-builder;
  revisit when its dependency ranges allow patched releases.

## Repository hygiene

Do not commit:

- `.cache/`, `.reference/`, or `.scratch/`;
- repository passwords, `.env` files, private keys, or tokens;
- downloaded Electron or restic binaries;
- `out/`, `release/`, `site/dist/`, coverage, or test results.

The release workflows use `GITHUB_TOKEN` only through the environment and never embed credentials in
the repository.
