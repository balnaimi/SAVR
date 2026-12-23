# Security model

SAVR is a local-first backup tool. This document describes what it protects, what it does not
protect, and the operational habits that make the most of it.

## Assets

- File contents and names inside snapshots.
- Snapshot labels, source folder labels, and the vault name.
- The backup selection, which is stored inside encrypted manifests and index data.
- The vault password and the random master key.

## Adversaries considered

- Someone who can read the vault files after they are written but does not know the password.
- Network observers: there is no upload path, so vault traffic is not part of the app's design.
- Accidental exposure through copied or synced vault folders: objects are encrypted, file names
  inside snapshots are not present in clear text.
- Tampering with a stored object, object name, manifest, index, or root pointer.

## Adversaries and scenarios not covered

- A compromised device, browser, operating system, or browser extension while the vault is
  unlocked.
- Malicious code served from the same origin, including a compromised hosting account or a
  tampered deployment. The app is static code; users who need stronger deployment assurance
  should self-host a reviewed build.
- A full rollback of the vault folder to a previous consistent state. Without an external
  freshness anchor, SAVR cannot distinguish an old valid root from the current one.
- An attacker who learns the password through phishing, keylogging, shoulder surfing, or reuse
  against another service.
- Total loss of the vault folder, browser storage, or password. Encryption protects
  confidentiality, not availability.
- Memory extraction after unlock. JavaScript cannot guarantee zeroization of all copies of keys
  or plaintext. Locking drops application references, but the browser process controls memory.

## Cryptography

The vault uses browser Web Crypto primitives:

- **Password KDF:** PBKDF2-HMAC-SHA256. Production vaults use 600,000 iterations and a random
  32-byte salt. Passwords are NFKC-normalized.
- **Master key:** a random 256-bit key generated with `crypto.getRandomValues`. It is wrapped with
  AES-256-GCM under a password-derived key. The wrap uses AAD `savr:key-wrap:v1:<vault id>`.
- **Subkeys:** HKDF-SHA-256 expands the master key into separate AES-GCM encryption, HMAC object-ID,
  and HMAC root-authentication keys. The HKDF salt is vault-specific and each purpose has its own
  `info` string.
- **Encryption:** AES-256-GCM with a fresh 12-byte nonce for every object write. The object header
  prefix and ASCII object ID are authenticated as additional data.
- **Integrity of IDs:** object IDs are HMAC-SHA-256 over uncompressed plaintext, truncated only by
  the standard SHA-256 output length (64 lowercase hexadecimal characters).
- **Root integrity:** a root MAC over the canonical root fields ties the KDF parameters, wrapped
  key, vault ID, timestamps, and current index pointer together.

No custom stream cipher, home-grown block cipher, or password hash is implemented here. The custom
parts are the format encoding, chunking, session lifecycle, and UI.

## Data at rest

The root file and encrypted objects sit in the chosen vault folder. Inside a browser vault they
live in the origin's private file system. The following are not encrypted:

- KDF salt and iteration count;
- vault ID and timestamps;
- the wrapped master key;
- the current index ID;
- object counts and encrypted object sizes;
- the fact that two chunks or objects are identical inside the same vault, because identical
  plaintext produces the same keyed ID.

File names, snapshot labels, source names, modification times, and directory structure are
encrypted inside the manifest or index object. SAVR does not attempt to hide access patterns,
storage volume, or the frequency of updates.

## Session handling

- A password is used in the unlock dialog and the create-vault form, then held only in component
  state until the form is discarded. It is not written to local storage, IndexedDB, cookies, logs, or
  the URL.
- The master key and subkeys exist in memory while the vault is unlocked. The browser's own
  password manager is outside SAVR's control.
- The last vault location is stored in IndexedDB so the user can return to it. For a folder vault,
  that means a directory handle, not a password. For a browser vault, it is a marker.
- Locking returns to the landing page and drops the session. The vault data remains on disk.
- The app makes no API calls to a backend. The browser may check for a new service worker or fetch
  static assets when online; the service worker also serves the app offline.

## Browser storage

Browser vaults are stored through the Origin Private File System. They are tied to the browser
profile and origin, are not visible in a normal file manager, and can be cleared by the user or
the browser. SAVR can request persistent storage, but persistence is a request, not a guarantee.

For important data, use a folder vault: it is a normal directory that can be copied to another
drive or synced by a separate tool. A browser vault should not be the only copy of anything
important.

## Integrity and recovery

- Verification detects corruption, missing objects, mismatched content IDs, and broken references.
  It cannot recreate data that is gone.
- Cleanup is conservative: if a manifest is missing or unreadable, cleanup aborts.
- A successful verification is a point-in-time result. It does not prevent later bit rot or
  deletion.
- Keep an independent copy of the vault folder. Encryption is not a substitute for a second copy.
- Test a restore periodically. A backup that has never been restored is an untested backup.

## Supply chain and repository hygiene

- The app has a small runtime dependency set: React, fflate, picomatch, Workbox, and two bundled
  font families. Source licenses are recorded in `THIRD_PARTY_NOTICES.md`.
- `npm audit` is run by contributors; the current lockfile reports no vulnerabilities for runtime
  or development dependencies. Dependabot proposes updates.
- `npm run security:check` scans candidate files for common token formats, private key blocks, and
  forbidden filenames or paths. If `.cache/github-token` exists locally, the actual token value is
  checked against the tree without ever being printed.
- No credentials, `.env` files, local caches, or reference checkouts are tracked by Git.
- The production HTML receives a restrictive Content Security Policy. Scripts are limited to the
  same origin and there are no inline event handlers.
- React escapes rendered file names and labels. SAVR does not use `dangerouslySetInnerHTML` to
  render vault data. Restore paths are validated and ZIP files are created, not extracted, by the
  app.

## Operational recommendations

- Use a long, unique passphrase stored in a password manager.
- Prefer a folder vault on a drive that is not the only location of the data; copy it to a second
  location after verifying a restore.
- Verify the vault after large imports and before relying on it for a restore.
- Use **Clean up unused data** after deleting snapshots to reclaim space.
- Keep the browser and operating system up to date.
- Do not paste recovery-critical passwords into untrusted sites and do not run modified copies of
  the app.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting for this repository:

[Report a security issue](https://github.com/balnaimi/SAVR/security/advisories/new)

Do not publish a working exploit before a fix is available. Include the affected version, browser,
steps to reproduce, and the security impact. Do not include real vault passwords or personal data
in reports; use synthetic test data.
