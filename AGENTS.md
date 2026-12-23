# Agent guidance

This file describes the repository rules for coding agents and contributors.

## Start here

1. Read [README.md](README.md) for the product and commands.
2. Read [docs/architecture.md](docs/architecture.md) and [docs/vault-format.md](docs/vault-format.md)
   before changing storage, cryptography, or snapshot behavior.
3. Read [CONTRIBUTING.md](CONTRIBUTING.md) for repository rules.

## Non-negotiable rules

- Use English for code, comments, documentation, tests, commits, and release notes.
- Arabic UI text lives only in `src/i18n/ar.ts`. Do not add Arabic anywhere else.
- Keep English as the default interface language.
- Store every interface string in the locale catalogs, not in components.
- Include unit tests and, when browser behavior changes, Playwright coverage.
- Run `npm run verify` (formatting, types, lint, unit tests, build, and browser tests) before
  declaring a change complete.
- Follow semantic versioning. Update `CHANGELOG.md` under `## [Unreleased]`; do not invent a version
  without maintainer direction.
- Never commit secrets, `.cache/`, `.reference/`, generated output, or local browser caches. Use
  `npm run security:check`.
- Keep public repositories free of private data.

## Engineering constraints

- The engine in `src/lib/` is UI-agnostic and testable with `MemoryVaultStore`.
- All browser-only APIs need feature detection and a fallback where feasible.
- Do not replace the content-defined chunker, encryption, or session semantics without a format
  version and migration plan.
- Cross-tab consistency relies on the Web Lock and root/index freshness checks. Preserve both.
- Production builds must keep the injected Content Security Policy and offline service worker.
- The default KDF is PBKDF2-SHA256 with 600,000 iterations. Tests may use fewer iterations for
  speed; production code must not lower the default.

## Verification commands

```bash
npm run check
npm run test:e2e
npm run security:check
npm run verify
```

See [docs/releasing.md](docs/releasing.md) for release automation.
