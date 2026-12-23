# Roadmap

This roadmap collects product ideas that would make SAVR more useful in more real recovery
scenarios. It is a working list, not a promise of dates. Priorities are reviewed after each
release, and breaking format work only happens under a new major version.

## Guiding principles

- Local-first by default: data is encrypted on the user's device before it reaches storage.
- The vault is a normal folder whenever the browser allows it.
- Verification and restoration are first-class features, not hidden diagnostics.
- The interface should stay simple enough for a non-technical person to understand.
- No accounts, no telemetry, and no silent uploads.

## Shipped in 1.0.0

- Folder and browser vaults.
- Encrypted, content-addressed chunk storage with deduplication and optional gzip compression.
- Snapshot creation with preview, exclusions, hidden-file skipping, progress, cancellation, and
  change detection.
- Snapshot browsing, file and folder selection, search, direct folder restore, and ZIP download.
- Snapshot and full-vault verification with persisted results.
- Snapshot deletion, conservative storage cleanup, rename, and password change.
- Browser vault removal from Settings.
- English-first interface, separate Arabic locale, RTL, themes, responsive layout, and offline PWA.

## Next: high-value additions

### 1. Saved backup plans

**Scenario:** a user backs up the same project folders or photo library every week.

Persist source folder handles, exclusion rules, hidden-file settings, and defaults as a named plan.
Show which sources need permission again after a browser restart. A plan should never store the
vault password.

**Why it matters:** choosing the same folders every time is the largest source of friction for a
backup habit.

**Inspired by:** Pika Backup and Vorta backup profiles, Kopia policies, and Duplicati backup jobs.

### 2. Browser vault export and import

**Scenario:** browser storage must be cleared, a browser profile is being retired, or the user
wants the same vault in another browser.

Add an export that streams the encrypted vault into a portable archive without decrypting it, and
an import action for a new folder or browser vault. Folder vaults already solve portability for
Chromium users; this closes the gap for browser vaults. Removing a browser vault is already
available in Settings.

**Why it matters:** avoids a browser vault becoming trapped in one browser profile.

**Inspired by:** restic's portable repository folders and the general expectation that a backup
can be moved independently of the app that created it.

### 3. Retention policies

**Scenario:** daily snapshots should not live forever, but monthly and weekly checkpoints should.

Add per-vault retention such as "keep last N", "keep daily N", "keep weekly N", and "keep monthly
N". Preview what would be deleted before applying it. Reuse the existing conservative cleanup path
after index updates.

**Why it matters:** storage grows without a bounded policy, and manual deletion is error-prone.

**Inspired by:** restic `forget`, Kopia policies, and Duplicati retention options.

### 4. Snapshot diff and restore preview

**Scenario:** a user wants to know what changed since the last good snapshot or what conflicts will
be overwritten by a restore.

Compare two snapshots by path and content ID, showing added, removed, and changed entries. Add a
restore dry run with a conflict list for the selected destination. On a destination with folder
access this could report existing files without writing anything.

**Why it matters:** recovery decisions are easier with a preview than with a progress bar and a
post-hoc result.

**Inspired by:** restic `diff`, Backrest snapshot operations, and Borg/Vorta archive browsing.

### 5. Backup reminders and a visible backup age

**Scenario:** a user opens the app after several weeks without a snapshot.

Show the age of the newest snapshot on the overview and offer local reminder controls while the
app is open. A PWA can use notifications where the browser supports them, but it cannot guarantee
unattended notifications while closed; any wording should make that limit clear.

**Why it matters:** a backup that is never run is not a backup. The app should make drift visible.

**Inspired by:** scheduled policies in Kopia and Duplicati, and the visible status approach in
Backrest dashboards.

### 6. Finer selection rules

**Scenario:** a user wants images larger than 2 MB from the last year, or wants to exclude build
directories in several projects.

Add optional size range, modification-age, and file-category filters alongside the current path
patterns and hidden-file option. Store the same rules in preview output so users can see why each
thing was included or skipped.

**Why it matters:** not every backup should include every file in a folder.

**Inspired by:** Hafiza's original filter set and Kopia's policy model.

## Later: deeper platform and format work

### 7. Streaming browser vault portability

Export and import browser vaults through a streaming `FileSystemWritableFileStream` path where
available, then fall back to a download. This belongs with item 2, but the streaming part is
separate because it needs careful memory and ZIP handling.

### 8. Off-main-thread processing and packed objects

Move chunking and object encoding into Web Workers and process independent files in parallel.
Consider packing many small chunks into immutable pack files to reduce object count and storage
overhead. A pack format changes the storage layout and would require a new major version with a
migration plan.

**Why it matters:** large medical, research, or media archives can produce enormous numbers of
small files. One object per chunk is simple and robust but not always efficient.

**Inspired by:** restic pack files and Kopia's repository internals.

### 9. Stronger KDF and optional recovery key

Adopt Argon2id through a reviewed WebAssembly implementation, with versioned KDF fields and a
local migration path. Separately, consider an opt-in recovery key: a random key shown once and
wrapped for storage, so a forgotten password is not always an automatic loss. It must be clearly
explained and never silently created.

**Why it matters:** memory-hard KDFs raise the cost of offline guessing; recovery keys can prevent
irrecoverable loss when used safely.

**Inspired by:** Kopia's user-controlled keys and password-change story, and common recovery-key
designs in encrypted backup tools.

### 10. Compression beyond gzip

Offer zstd or another modern compressor through a vetted WebAssembly build, with a compression
setting per snapshot and clear defaults. Keep gzip support for existing objects. New compression
flags must be validated by the format before use.

**Why it matters:** text-heavy archives compress better and faster with modern codecs.

**Inspired by:** Kopia's selectable compression algorithms and restic's repository compression.

### 11. Remote targets and mirrors

**Scenario:** a user wants a copy outside the house without trusting SAVR with a password.

Direct browser uploads to S3-compatible storage, Backblaze B2, or WebDAV are possible only where
the provider allows browser CORS and signing without exposing credentials in a way the vault
cannot protect. A local companion process is a more reliable route for SFTP, local network
servers, or cloud drives.

Add a mirror operation that copies missing encrypted objects to a second vault without decrypting
them. Keep the primary local copy first and make remote failures explicit.

**Why it matters:** an offline copy protects against device loss, theft, and ransomware.

**Inspired by:** restic `copy`, Kopia's storage backends, and Duplicati's broad destination list.

### 12. Desktop or platform companion

A small optional companion could reuse the same engine and provide:

- scheduled and trigger-based runs;
- background verification and cleanup reports;
- folder mounting or read-only filesystem access;
- SFTP, REST, and local-network target support;
- a Share target or quick-backup action from the operating system.

It should remain optional. The browser app must continue to work without it, and any companion
should be transparent about what it can access.

**Why it matters:** browsers intentionally cannot provide reliable background scheduling or native
filesystem mounting. A companion solves those limits without putting a server in the middle.

**Inspired by:** restic, Vorta, Backrest, and Duplicati deployment models.

### 13. Mobile quick capture

Use a PWA share target to send selected photos or documents into a browser vault with a quick
label. The target would be useful for field photos and receipts, while full vault portability
still depends on the browser storage work in item 2.

### 14. Additional languages and accessibility refinements

Add more locale catalogs, language metadata, and pluralization support where needed. Continue
auditing focus order, keyboard shortcuts, contrast, reduced-motion behavior, and screen-reader
announcements.

### 15. Import from Hafiza and restic

The browser cannot open restic repositories. A companion CLI integration could read a restic
repository and write into a SAVR vault, or import source selections from Hafiza metadata. This is
intentionally a compatibility feature, not a change to the browser-native format.

## Non-goals

- A hosted SAVR service that receives users' passwords or plaintext.
- Silent background uploading to a vendor account.
- A proprietary format that requires SAVR to restore ordinary files.
- Guaranteeing recovery from a lost password without a user-held recovery secret.

## How ideas are chosen

The priority order favors work that improves the reliability of everyday backups, reduces the
chance of irreversible loss, or removes a browser limitation without weakening the local
encryption model. New features should fit one of the existing user journeys:

1. Choose where the vault lives.
2. Choose what to protect.
3. Store it.
4. Prove it is readable.
5. Restore it.

Features that do not strengthen one of those steps need an especially clear reason to exist.
