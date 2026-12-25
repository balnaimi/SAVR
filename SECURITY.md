# Security policy

## Supported versions

| Version | Supported           |
| ------- | ------------------- |
| 2.3.x   | Yes                 |
| 2.2.x   | Security fixes only |

## Reporting a vulnerability

Report security issues privately through GitHub:

[Open a private vulnerability report](https://github.com/balnaimi/SAVR/security/advisories/new)

Please include:

- the SAVR version and Linux distribution;
- the security impact;
- steps to reproduce with synthetic data;
- any suggested fix or mitigation.

Do not include repository passwords, private keys, or personal files. Do not open a public issue
before a fix is available.

## Security model summary

- SAVR is a local-first Linux desktop application. It has no server, account system, or telemetry.
- Snapshots are stored in standard restic repositories. restic encrypts file contents, names, and
  repository metadata with the repository password.
- The repository password is used by the Electron main process. The renderer does not receive it.
- restic runs as a child process without a shell. Passwords travel through temporary `0600` files
  referenced by `RESTIC_PASSWORD_FILE`.
- Saved passwords use the system keyring through Electron `safeStorage`. A private `0600` file is
  also written for scheduled runs, because a systemd timer starts without an unlocked keyring. If no
  keyring is available, SAVR can use the same private file at the user's explicit choice.
- The Electron renderer is sandboxed with `contextIsolation` enabled and Node integration disabled.
- Update checks contact the public GitHub Releases API. An update is downloaded over HTTPS, verified
  against the release SHA-256 asset, and only installed after confirmation. Update checks and
  downloads can be disabled with `SAVR_DISABLE_UPDATES=1`. There is no analytics or error reporting
  service.
- The bundled restic binary is pinned in [`vendor/versions.json`](vendor/versions.json) and verified
  against its SHA-256 digest at build time. The binary is not committed to Git.

Read [docs/security.md](docs/security.md) for the full threat model and limitations.

## Out of scope

- Attacks that require an already compromised device, browser, Electron runtime, or operating
  system.
- Recovery of a forgotten repository password. There is no recovery key.
- Denial of service against local storage or a user's own repository.
- Social engineering that obtains a repository password.

## Repository hygiene

Never commit passwords, tokens, private keys, `.cache`, `.reference`, downloaded binaries, or build
output. `npm run security:check` scans candidate files for common credential patterns and forbidden
paths, and the GitHub Actions workflows run it on every push.
