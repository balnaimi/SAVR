# Architecture

SAVR is a static React application with a browser-native backup engine. There is no server-side
component and no network service between the UI and the data.

## Runtime layers

```text
React pages and dialogs
        |
        v
Vault session and UI orchestration (src/App.tsx, src/pages/*)
        |
        v
Vault engine (src/lib/vault.ts)
  |-- cryptography (src/lib/crypto.ts)
  |-- content-defined chunker (src/lib/chunker.ts)
  |-- validation, paths, manifests, tree helpers
  |-- restore and ZIP assembly (src/lib/restore.ts)
        |
        v
VaultStore interface (src/lib/store.ts)
  |-- FsaVaultStore for File System Access and OPFS handles
  |-- MemoryVaultStore for unit tests
```

Browser-only adapters sit beside the engine:

- `src/lib/files.ts` scans filesystem handles or picker files into a backup plan.
- `src/lib/locations.ts` manages browser vault discovery and IndexedDB handle persistence.
- `src/lib/fsRestore.ts` adapts a directory handle to the restore destination interface.
- `src/lib/browser.ts` contains feature detection, picker calls, downloads, and storage queries.
- `src/lib/locks.ts` wraps vault operations in a Web Lock.

The engine does not import React, DOM UI state, or localization. It throws `SavrError` codes that
the UI maps through the locale catalogs.

## Data model

The engine's central type is `VaultSession`:

```ts
interface VaultSession {
  store: VaultStore
  root: VaultRoot
  keys: VaultKeys
  index: VaultIndex
}
```

A `VaultStore` exposes root metadata, encrypted objects, object listing, and deletion. The root file
is JSON; objects are opaque encrypted files. The store knows nothing about snapshots or media
types.

`VaultIndex` holds the vault name and snapshot summaries. Each snapshot points to an encrypted
manifest object that lists files, chunks, sizes, timestamps, and directories. Chunk objects are
content-addressed by HMAC.

The browser layer keeps only a directory handle, not a password. The session keys and decrypted
index live in memory until the user locks the vault or reloads the page.

## Snapshot lifecycle

1. The UI builds a `BackupPlan` from filesystem handles or selected files. Scanning performs
   exclusion filtering, hidden-name filtering, metadata collection, and duplicate path checks.
2. `createSnapshot` refreshes the session from the current root and index.
3. It lists existing object IDs to initialize the deduplication set.
4. Each file is streamed through the chunker. New chunk IDs are encrypted and written once.
   Existing IDs are reused. A repeat of a new ID inside the same snapshot is also reused.
5. The manifest is serialized, compressed, encrypted, and written as an object.
6. A new snapshot summary is appended to the index, the index is encrypted and written as a new
   object, and finally the authenticated root file is updated to point at it.

The root file is written last. A crash before that leaves unreferenced objects but no incomplete
snapshot. Cleanup removes those objects conservatively.

## Verification

Full verification:

1. Refreshes the session and authenticates the root metadata.
2. Lists all objects.
3. Reads and decodes every manifest referenced by the index.
4. Builds the set of expected chunk sizes from those manifests.
5. Decodes every other object, including the current index and unreferenced objects.
6. Checks the decoded length against expected chunk sizes and parses the index object.
7. Reports missing manifests, missing chunks, corrupt objects, ID mismatches, and invalid data.
8. Persists a verification summary in the encrypted index and, on success, marks snapshots as
   verified.

Snapshot verification checks only that snapshot's manifest and referenced chunks.

## Cleanup

Cleanup builds a reference set from:

- the current index object;
- all manifests referenced by snapshots;
- all chunks referenced by those manifests.

If a referenced manifest is missing or unreadable, cleanup aborts instead of guessing. Only after
the complete reference graph is built does it delete objects outside the set. The root is
rechecked just before deletion starts.

## Concurrency and consistency

All mutating browser operations and verification/cleanup calls use a single Web Lock
(`savr:vault`), which serializes tabs sharing the same origin. The engine also refreshes the current
root and index at the start of operations and checks that the root still points at the same index
before committing a replacement.

A stale session can therefore see changes written by another tab. If a race still occurs outside
the lock's guarantees, the engine fails with `vault_changed` rather than overwriting the root. A
stale session never triggers a silent rollback.

File-system writes are not transactional across multiple objects. SAVR's commit point is the
last root write. Plain folder writes cannot be made atomic by a browser, so a lost device during a
write may leave garbage objects; verification and cleanup handle that condition.

## Scanning and source selection

Two source types are supported:

- **Directory handles** from the File System Access picker. Scanning reads metadata and keeps a
  captured `File` reference for each selected file. A later change to the file is rejected through
  a size/last-modified check.
- **Directory file picker entries** for browsers without the folder picker. The browser provides a
  snapshot of the selected files. Empty directories cannot be represented this way.

Exclusion patterns are matched against a basename when they contain no slash and against the path
inside the snapshot when they do. Directories are pruned before descent. Hidden names are tested
separately when the hidden-file option is enabled.

## UI composition

`App.tsx` owns the site/application mode, session, active route, dialogs, and long-running
verification and cleanup operations. Pages are presentational and call callbacks passed from the
app shell. Each major operation has its own dialog or progress panel:

- `BackupDialog` owns scan, review, storage, and completion states.
- `RestoreDialog` owns destination selection, restore progress, and ZIP delivery.
- `SettingsDialog` owns rename, password change, storage status, and local shortcut controls.
- `VerificationResultDialog` presents a summary for a completed check.

The UI is intentionally not a generic component library. Small shared pieces (modal, alert,
progress, badge, buttons) keep behavior consistent without adding a runtime dependency.

## Localization

The English catalog is the source of truth for key shape. The Arabic catalog is typed against the
English catalog, and a test checks key parity, placeholder parity, and that Arabic characters do
not appear outside `src/i18n/ar.ts`. The default language is English and is independent of browser
locale. An explicit choice is stored in `localStorage`.

## PWA and assets

`vite-plugin-pwa` generates a Workbox service worker and manifest at build time. The generated
worker precaches the JS, CSS, HTML, fonts, icons, and static files. The app registers the worker
with immediate updates in production. No runtime script, font, or analytics request goes to a
third-party origin.

The production build injects a Content Security Policy with same-origin defaults. Inline styles
are allowed because React sets progress widths and the document uses a small `noscript` fallback.
Scripts are restricted to the app's own bundle.

## Error handling and cancellation

Engine errors use codes such as `wrong_password`, `corrupt_object`, `missing_object`,
`file_changed`, `vault_changed`, and `zip_too_large`. Browser DOM exceptions are mapped by name in
`src/lib/errorText.ts`. Every long-running scan, backup, verification, restore, and cleanup accepts
an `AbortSignal`.

Cancellation is checked while scanning, chunking, reading objects, and writing restored files.
Once the final index/root commit has started, SAVR lets that commit finish so users never see a
half-committed snapshot. Cancelled work before that point leaves only unreferenced objects, which
storage cleanup removes.

## Testing strategy

- Unit tests run against real Web Crypto and compression streams in Node, with the production KDF
  iteration count reduced for speed.
- Integration-style tests exercise the full vault lifecycle through a `MemoryVaultStore`.
- Browser tests use Playwright Chromium with real OPFS and a stubbed directory picker backed by
  OPFS to exercise the folder paths deterministically.
- A service worker test loads the built app, waits for the worker, then reloads offline.

The browser suite blocks service workers by default to keep each test deterministic and allow
parallel tooling, except in the dedicated PWA test.
