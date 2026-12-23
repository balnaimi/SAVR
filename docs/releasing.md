# Releasing

SAVR uses semantic versioning and a changelog-driven release process. The initial public release
is `1.0.0`.

## Version policy

| Change             | Version bump | Examples                                                             |
| ------------------ | ------------ | -------------------------------------------------------------------- |
| Breaking           | Major        | New vault format, changed key derivation, incompatible object layout |
| Feature            | Minor        | New restore mode, backup profiles, additional verification controls  |
| Fix or maintenance | Patch        | Bug fix, security hardening, documentation, copy change              |

Do not bump the version without adding the matching section to `CHANGELOG.md`. The unit suite
checks that `package.json`, `package-lock.json`, and the current changelog entry agree.

## Preparing a release

1. Make sure all intended changes are merged and the working tree is clean.
2. Add user-visible notes under `## [Unreleased]` in `CHANGELOG.md`. Use the Keep a Changelog
   sections (`Added`, `Changed`, `Fixed`, `Removed`, `Security`).
3. Run the full verification suite:

   ```bash
   npm run verify
   ```

   `verify` runs format checking, type checking, lint, unit/integration tests, the production build,
   and the Playwright browser suite.

4. Run the repository security check:

   ```bash
   npm run security:check
   ```

5. Choose the bump:

   ```bash
   npm run release:patch
   npm run release:minor
   npm run release:major
   ```

The release script:

- refuses to run on a dirty tree or an existing tag;
- runs `npm run verify` and `npm run security:check` unless `--skip-checks` is passed;
- moves the Unreleased notes into a dated version section;
- updates `package.json`, `package-lock.json`, and `CHANGELOG.md`;
- commits `chore(release): vX.Y.Z`, creates an annotated tag, and pushes branch and tag when a
  remote is configured.

Useful flags:

```bash
node scripts/release.mjs patch --dry-run
node scripts/release.mjs minor --no-push
node scripts/release.mjs major --skip-checks
```

`--skip-checks` is intended for environments where CI will run the checks immediately; prefer the
default locally. If Playwright's browser cache is in a custom location, export
`PLAYWRIGHT_BROWSERS_PATH` before running the script.

The dry run only prints the next version. `--no-push` leaves the commit and tag ready for manual
publishing.

## Deployment

Pushing to `main` runs `.github/workflows/pages.yml`. The workflow:

1. installs locked dependencies;
2. runs formatting, types, lint, unit tests, and security checks;
3. builds with `BASE_PATH` set to the repository name;
4. uploads the Pages artifact;
5. deploys with the official GitHub Pages action.

Enable Pages with source **GitHub Actions** before the first deployment. The build path is derived
from the repository name, so a fork named differently still deploys correctly.

The release commit changes `package.json`; the deployed page shows the version in Settings, the
guide footer, and the site footer. Pushing the tag alone does not deploy; the main branch commit
does.

## GitHub release notes

If you publish a GitHub Release, use the matching changelog section as the release body. There is no
compiled binary artifact for this web application; the live deployment is the release.

## Dependency policy

- Runtime and development dependencies are upgraded to current stable releases, with the lockfile
  committed.
- Dependabot opens grouped minor/patch update pull requests.
- Dependabot skips TypeScript major upgrades until the stable TypeScript ESLint parser supports
  them.
- Major upgrades are reviewed individually and must pass the full verification suite.
- TypeScript is held at 6.0.3 because the current stable `typescript-eslint` release supports
  TypeScript below 6.1. It should be advanced once upstream support is available.
- Workbox's transitive `glob` dependency is overridden to `15.0.10` in `package.json` to clear a
  known advisory in the build tooling. Recheck the override when `workbox-build` updates; remove it
  once the upstream range is patched, and confirm the generated service worker still precaches the
  app by running the PWA browser test.
- Run `npm audit` after dependency changes. The lockfile for this release reports no vulnerabilities.

## Do not commit

- `.cache/`, including the local GitHub token cache;
- `.reference/` or any legacy checkout;
- `.env` files, private keys, or tokens;
- `dist/`, `coverage/`, `test-results/`, or `playwright-report/`;
- npm caches and local browser binaries.
