# Contributing

Thanks for considering a contribution to SAVR. The project values careful, testable changes over
large rewrites.

## Ground rules

- Everything committed to the repository is written in English: code, comments, identifiers, tests,
  commit messages, documentation, and release notes.
- Arabic interface text lives only in [`src/i18n/ar.ts`](src/i18n/ar.ts). Do not put Arabic in
  components, comments, test assertions, or documentation.
- New interface text must be added to both [`src/i18n/en.ts`](src/i18n/en.ts) and
  [`src/i18n/ar.ts`](src/i18n/ar.ts). The unit suite checks key parity, placeholder parity, and the
  localization boundary.
- The default interface language remains English on a first visit. An explicit user choice is
  remembered locally.
- Never commit secrets, credentials, tokens, `.env` files, `.cache` directories, local reference
  checkouts, build output, or test artifacts.
- Run `npm run verify` before opening a pull request. Add tests for every behavior change.
- Never use real personal or customer data in fixtures. Use synthetic content.

## Development setup

```bash
npm ci
npx playwright install chromium
npm run dev
```

Node.js 22.12 or newer is required. The repository's CI uses Node.js 24.

## Useful commands

```bash
npm run dev            # Vite development server
npm run build          # production build
npm run preview        # serve the production build
npm run typecheck
npm run lint
npm run format         # format files
npm test               # unit, integration, and repository policy tests
npm run test:e2e       # Playwright browser suite
npm run security:check # credential and forbidden-path scan
npm run verify         # full local verification
```

## Architecture rules

- The vault engine in `src/lib/` must not depend on React, CSS, or localized UI state. It throws
  `SavrError` codes; the UI maps them to locale strings.
- All browser-specific APIs belong behind feature detection and adapters. Do not assume the File
  System Access API exists.
- Keep the storage adapters behind the `VaultStore` interface so the engine remains testable with
  `MemoryVaultStore`.
- Cryptographic changes require tests, a format-version review, and an update to
  [docs/vault-format.md](docs/vault-format.md) and [docs/security.md](docs/security.md).
- Changes to how a session is locked, refreshed, or checked for stale roots need cross-tab and
  cancellation consideration.
- Use the existing CSS custom properties rather than adding a styling framework or a second design
  system.
- Icons are stroke-based inline SVGs in `src/components/Icon.tsx`. Do not introduce emoji.

## Tests

Unit tests use Vitest with Web Crypto and compression streams running in Node. Browser tests use
Playwright Chromium. The test suite intentionally reduces the PBKDF2 iteration count for speed;
production vaults continue to use 600,000 iterations.

When adding a browser API path, test it in Playwright. When adding a deterministic engine rule, add
a unit test that fails without the change. When adding a locale key, add both catalogs and let the
key-parity test protect them.

The E2E suite uses an explicit OPFS-backed picker stub for folder flows. This is intentional: the
native directory picker cannot be driven reliably by automation, while the adapter and storage code
below it are the same code used with real handles.

## Localization workflow

1. Add the English key to `src/i18n/en.ts`.
2. Add the same key and placeholder set to `src/i18n/ar.ts`.
3. Use the key through `useI18n().t`.
4. Keep numbers, dates, and byte units formatted with `src/lib/format.ts` and `Intl`.
5. Do not concatenate translated sentence fragments unless the sentence is intentionally built from
   labels and data; prefer complete translated messages with placeholders.

English is the key-shape source. A missing Arabic key fails type checking and the catalog test.

## Commit and pull request style

Use concise imperative commit subjects, optionally with a conventional prefix:

```text
fix: reject a stale root before committing an index
feat: add restore dry runs
docs: explain browser vault cleanup
```

In a pull request, describe the user problem, the approach, the tests run, and any migration or
compatibility impact. Link related issues. Screenshots are welcome for visual changes.

## Versioning

See [docs/releasing.md](docs/releasing.md). Add user-visible changes under `## [Unreleased]` in
`CHANGELOG.md`. Do not bump the version in a feature pull request unless the maintainers ask for it.

## Reporting security issues

Do not open a public issue for a vulnerability. Follow [SECURITY.md](SECURITY.md).

## License

By contributing, you agree that your contributions are licensed under the repository's
CC BY-NC-SA 4.0 license. Third-party code must have a compatible license and be recorded in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
