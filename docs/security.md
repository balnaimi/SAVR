# Security model

SAVR is a local-first Linux desktop application. This document explains what it protects, which
boundaries it trusts, and which limitations remain.

## Assets

- Snapshot contents, file names, directories, and timestamps inside restic repositories.
- Repository passwords and mirror passwords.
- Local app configuration: repository definitions, backup sets, schedules, history, and run logs.
- The bundled restic engine and the integrity of its downloads.

## Trust boundaries

- The operating-system user account, its file permissions, and its system keyring.
- The local filesystem and any network destination the user explicitly configures.
- The GitHub account that controls the website, release workflow, and source repository.
- Electron, Chromium, Node.js, restic, and installed system libraries.

SAVR does not run a server and has no hosted account system.

## Encryption and repository protection

SAVR delegates repository cryptography to restic. The repository password encrypts file contents,
file names, and repository metadata. Restoring data without the password is not expected to be
feasible.

SAVR never implements a custom cipher or password hash. The security of the repository therefore
depends on restic and its cryptography, kept current through the pinned engine version.

The password is used by the main process:

- repository passwords are passed to restic through a temporary `0600` file referenced by
  `RESTIC_PASSWORD_FILE`;
- child processes are started without a shell;
- inherited restic password variables are removed from the child environment so an unrelated parent
  environment cannot override the configured password;
- temporary password files are deleted when the command finishes.

## Where passwords are stored

SAVR stores passwords only when the user chooses to remember them:

1. **System keyring.** Electron `safeStorage` encrypts the password and SAVR stores the ciphertext in
   `credentials.json` inside the app data folder. Decryption uses the OS keyring.
2. **Private fallback file.** SAVR also writes a `0600` file in its data directory so a systemd timer
   can run while the user's keyring is locked. The file is readable only by the same operating-system
   user.

If no system keyring is available, SAVR can use the private fallback file as the user's explicit
choice. The setup and settings screens label this option.

Scheduled backup and maintenance timers use the same stored password path. A maintenance timer can
run a repository check, a restore drill, and optionally pruning while no window is open.

Passwords are not stored in repository metadata, backup sets, settings, history, logs, or the
website. A password can still exist in process memory and in the input state of a form while it is
being edited.

## Electron hardening

The renderer window is created with:

- `contextIsolation: true`;
- `sandbox: true`;
- `nodeIntegration: false`;
- a preload script that exposes only the typed `window.api` bridge.

Every IPC channel validates its arguments in the main process and returns a typed result. The
renderer cannot spawn restic, read a repository path directly, or retrieve a stored password. The
main process owns process creation, filesystem access, and keyring access.

New windows are denied, external links are restricted to `http` and `https`, and the renderer cannot
navigate away from the local application page.

Mounted repositories are read-only and are disposed when the application quits.

## Network activity

The build fetches these inputs from the network:

- npm dependencies;
- Electron for the build and packaging;
- restic 0.20.0, verified against the SHA-256 digest in `vendor/versions.json`.

At runtime:

- local repositories require no network access;
- SFTP, REST, and mirror operations use the network only when configured by the user;
- update checks send an unauthenticated GET request to the public GitHub Releases API for this
  repository and stop after eight seconds; downloading an update fetches the selected release
  assets from the URLs returned by that API over HTTPS;
- SAVR has no telemetry, analytics, crash reporting, or remote logging.

`SAVR_DISABLE_UPDATES=1` disables the update check and in-app download. An offline environment can
remove it entirely.

## Update and release integrity

SAVR can check for a newer GitHub release and download its AppImage inside the app. The download is
accepted only when it matches the `.sha256` asset from the same release; the UI displays the
verified result and requires a separate confirmation before replacing the AppImage. Before
installation, the main process hashes the file again. A failed checksum fetch or verification
removes the partial download and does not offer installation.

The release workflow builds from the tagged commit and uploads both the AppImage and its SHA-256
file. There is no signed update feed: trust is anchored in HTTPS, the GitHub account, and the
release assets. If that account or release is compromised, an attacker could replace both the
AppImage and its checksum. Treat the release page, its assets, and the GitHub account as part of the
trust boundary.

## Local data and recovery

- Repository data is only as available as the storage under the configured location.
- Browser-style sync is not involved. Local copies and remote repositories are separate restic
  repositories.
- The private `0600` fallback file is a deliberate convenience for scheduled runs. Users who do not
  want that file on disk should leave "Remember password" unchecked and enter the password as needed.
- There is no recovery key. A forgotten repository password means the snapshots cannot be opened.
- Verification detects corruption, missing data, and broken references that restic can inspect; it
  cannot reconstruct lost data.
- A successful check is a point-in-time result. Keep a second copy of important repositories and
  run a restore drill periodically.
- Restore drills write only to a temporary folder and do not touch the user's files.
- Scheduled maintenance can apply retention and prune snapshots. Review each set's retention policy
  before enabling pruning; pruning is skipped when the scheduled check or restore drill fails.

## Known limitations

- A compromised user session, Electron runtime, system keyring, kernel, or display server can observe
  data while the app is running.
- A malicious local process running as the same user can read the `0600` fallback file and app data.
- The app data files are not encrypted as a whole. Repository passwords are protected by the keyring
  or file permissions; backup set names, paths, and history are stored as plain JSON.
- Repository access patterns, sizes, and the number of snapshots are visible to someone who can
  inspect the storage location, as with any restic repository.
- Update checks tell GitHub that the app was opened, and a manual check or download reveals that the
  user requested an update, subject to GitHub's own policies. Use the disable flag if that matters.
- The application is not sandboxed from the user's other data. A bug in a repository path or
  scheduling configuration can operate on files the user can access.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting:

[Report a security issue](https://github.com/balnaimi/SAVR/security/advisories/new)

Include the version, Linux distribution, reproduction steps, and impact. Use synthetic data and do
not include real repository passwords.
