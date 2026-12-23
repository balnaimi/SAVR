# Browser support

SAVR is designed around feature detection rather than a user-agent list. The app requires a secure
context for Web Crypto, persistent storage, and service workers; `https://` and `localhost` both
qualify.

## Feature detection

| Capability                                  | Detection                        | Used for                                        |
| ------------------------------------------- | -------------------------------- | ----------------------------------------------- |
| Web Crypto                                  | required for the app to function | Key derivation, encryption, hashing, random IDs |
| Origin Private File System                  | `navigator.storage.getDirectory` | Browser vaults                                  |
| File System Access directory picker         | `window.showDirectoryPicker`     | Folder vaults, folder sources, folder restore   |
| Directory file input                        | `input[webkitdirectory]`         | Source fallback                                 |
| `CompressionStream` / `DecompressionStream` | runtime                          | Optional gzip compression of objects            |
| Web Locks                                   | `navigator.locks`                | Cross-tab vault write serialization             |
| Service Workers + Cache API                 | browser support                  | Offline PWA                                     |
| Persistent storage request                  | `navigator.storage.persist`      | Best-effort origin persistence                  |

If a capability is missing, the relevant control is disabled or hidden and a localized explanation
is shown. The app does not silently substitute a weaker security path.

## Supported paths

### Full path: desktop Chrome and Edge

- Create and open folder vaults using File System Access.
- Add source folders through the directory picker.
- Restore directly to a folder with an optional skip-existing rule.
- Use browser vaults, ZIP downloads, offline PWA behavior, and all verification and maintenance
  operations.

Chromium browsers may still ask again for folder permission after a browser restart. The app keeps
the handle and requests permission when necessary.

### Browser-storage path: current Firefox and Safari

- Create and open a browser vault through OPFS.
- Select source files through the directory file input.
- Restore through ZIP downloads. ZIP entries preserve folder paths.
- The folder picker, folder vault, and direct folder restore controls are unavailable because the
  File System Access API is not available there.
- PWA installation depends on the browser. Firefox supports service workers and offline caching;
  Safari supports service workers and Add to Home Screen.

### Mobile browsers

- The interface is responsive and supports touch-sized controls.
- Browser vaults, the directory file picker (where provided), ZIP restoration, and verification are
  usable.
- Folder vaults and direct folder restoration are generally unavailable because mobile browsers do
  not expose the desktop File System Access picker.

## Source selection fallback

The directory file input is a real fallback, not a degraded scan implementation:

- Every selected file is read and encrypted through the same chunker and vault engine.
- Empty directories cannot be represented by the file input and are therefore not preserved on
  that path. The folder picker path handles them.
- The file input gives the browser's selected file objects rather than a directory handle. A file
  that is modified after it was selected may therefore not be detected until the final length check.
  The folder-picker path adds an explicit size and modification-time check for every file.
- Only one directory tree is returned by a single `webkitdirectory` input in most browsers. Folder
  handles can be combined more flexibly.

## Browser vault limitations

- Browser vaults live in private site storage. They are not visible in the operating system's file
  manager and do not have an in-app export action in this release. They can be removed from
  Settings. Use a folder vault for data that must be copied, synced, or archived independently.
- The browser controls the storage quota. A quota error is reported as a localized message.
- Clearing site data, resetting the browser, or using a different browser profile can remove the
  vault. SAVR can ask for persistent storage but cannot guarantee it.
- Browser storage is shared by origin. All vaults created under the same site share that quota.
- Service workers can serve the last cached app shell offline. Keep the browser online periodically
  so it can pick up a newer deployment.

## Known platform limitations

- A web app cannot set original file modification times on restored files. SAVR preserves them in
  the snapshot for display.
- Browser filesystem APIs do not expose portable symlink metadata. SAVR backs up the handles the
  browser exposes. A directory tree that contains a symlinked cycle may hit the scanner's depth
  limit; the preview reports unreadable entries instead of claiming a complete scan.
- There is no background scheduler or wake-up mechanism in this version.
- Mounting a snapshot as a disk requires a native filesystem layer and is not available to a web
  app.

## Verified test environments

The automated browser suite runs on Playwright Chromium on Linux. It exercises:

- real Origin Private File System storage;
- a directory picker stub backed by OPFS to exercise folder vaults, source scanning, and direct
  restore deterministically;
- English and Arabic directions at a mobile viewport;
- offline reload after service-worker registration.

Firefox and Safari code paths are covered by feature detection, shared engine unit tests, and the
same TypeScript code, but they are not part of the current CI browser matrix. Contributions that
add browser coverage are welcome; see [CONTRIBUTING.md](../CONTRIBUTING.md).
