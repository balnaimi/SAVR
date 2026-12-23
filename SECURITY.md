# Security policy

## Supported versions

| Version          | Supported |
| ---------------- | --------- |
| 1.0.x            | Yes       |
| Earlier versions | No        |

## Reporting a vulnerability

Please report security issues privately through GitHub:

[Open a private vulnerability report](https://github.com/balnaimi/SAVR/security/advisories/new)

Include:

- the SAVR version and browser/operating system;
- a description of the impact;
- steps to reproduce, using synthetic data;
- any suggested fix or mitigation.

Do not include real vault passwords or personal files. Do not open a public issue for a
vulnerability before a fix is available.

## Security model summary

SAVR is a local-first browser application. Vault contents are encrypted with AES-256-GCM and an
HMAC-authenticated content-addressed store. The password wraps a random master key using
PBKDF2-HMAC-SHA256. The app has no backend, no accounts, and no telemetry.

The full model, including what is visible in the encrypted vault folder and what is out of scope,
is in [docs/security.md](docs/security.md). The on-disk format is documented in
[docs/vault-format.md](docs/vault-format.md).

## Repository hygiene

The project is developed in public. Contributors must never commit tokens, passwords, private
keys, `.env` files, local caches, or reference checkouts. `npm run security:check` scans candidate
files for common credential formats and forbidden paths, and the CI workflow runs it on every push
and pull request.

## Out of scope

- Attacks that require the device or browser to already be compromised while the vault is unlocked.
- Recovery of a forgotten password. There is no recovery key in this release.
- Denial of service against the user's own local browser storage.
- Social engineering that obtains the vault password.
