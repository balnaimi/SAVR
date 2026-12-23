# Vault format

This document describes the on-disk format written by SAVR 1.0.0. The format is versioned and is
not compatible with restic, Borg, or Hafiza repositories.

## Directory layout

```text
<vault folder>/
  savr.json                    public root metadata
  objects/
    3f/
      3f9a...c21f.savr         encrypted object
    9b/
      9b02...71de.savr
```

Object IDs are lowercase 64-character hexadecimal strings. The containing directory is the first
two characters of the ID. Each object file contains one encrypted object, optionally
gzip-compressed.

The root file is not encrypted. It contains the information needed to derive the password key and
locate the current index. Its values are authenticated with an HMAC keyed from the vault's master
key.

## Root metadata

`savr.json` is a pretty-printed JSON object:

```json
{
  "format": "savr-vault",
  "version": 1,
  "id": "36f8c3e0-...",
  "createdAt": "2026-12-23T18:00:00.000Z",
  "updatedAt": "2026-12-23T18:07:12.000Z",
  "kdf": {
    "algorithm": "PBKDF2-SHA256",
    "iterations": 600000,
    "salt": "<base64, 32 bytes>"
  },
  "wrappedKey": {
    "algorithm": "AES-GCM",
    "iv": "<base64, 12 bytes>",
    "ciphertext": "<base64, 32 bytes plus 16-byte tag>"
  },
  "indexId": "<64 lowercase hex characters>",
  "mac": "<base64, 32 bytes>"
}
```

- `id` identifies the vault. It is generated locally and is never derived from the path.
- `kdf.salt` is random 32-byte data. The KDF iteration count is validated to stay between
  10,000 and 5,000,000. The production default is 600,000.
- `wrappedKey` is the 32-byte random master key encrypted with a password-derived wrapping key.
  The AES-GCM additional authenticated data is `savr:key-wrap:v1:<vault id>`.
- `indexId` points at an encrypted index object.
- `mac` authenticates the root metadata with an HMAC key derived from the master key.

### Password key derivation

The password is normalized to Unicode NFKC and passed to PBKDF2-HMAC-SHA256 with the stored salt
and iteration count. The result is imported as a 256-bit AES-GCM key for wrapping or unwrapping the
master key. No password-derived bytes are stored outside this wrapped key.

The master key is expanded with HKDF-SHA-256 using salt `savr:vault:v1:<vault id>` and these
independent `info` values:

| Derived key             | Info                          | Use                           |
| ----------------------- | ----------------------------- | ----------------------------- |
| Encryption key          | `savr:encryption:v1`          | AES-256-GCM object encryption |
| Object ID key           | `savr:object-id:v1`           | HMAC-SHA-256 content IDs      |
| Root authentication key | `savr:root-authentication:v1` | Root MAC                      |

### Root MAC

The MAC is HMAC-SHA-256 over the UTF-8 encoding of this JSON value, with keys in this exact order:

```json
{
  "format": "savr-vault",
  "version": 1,
  "id": "<vault id>",
  "createdAt": "<timestamp>",
  "updatedAt": "<timestamp>",
  "kdf": { "algorithm": "PBKDF2-SHA256", "iterations": 600000, "salt": "<base64>" },
  "wrappedKey": { "algorithm": "AES-GCM", "iv": "<base64>", "ciphertext": "<base64>" },
  "indexId": "<64 hex characters>"
}
```

The `mac` property is excluded from that payload. A changed KDF parameter, wrapped key, index
pointer, vault ID, or timestamp invalidates the MAC. Changing the password rewraps the same master
key, updates the KDF salt and wrapped key, and recomputes the MAC.

## Objects

Every object is identified by the HMAC-SHA-256 of its uncompressed plaintext using the vault's
object ID key. The ID is computed before encryption, which makes deduplication possible without
decrypting existing objects.

### Object file layout

| Offset | Size      | Field                                                        |
| ------ | --------- | ------------------------------------------------------------ |
| 0      | 4         | ASCII magic `SAV1`                                           |
| 4      | 1         | Compression flag: `0` none, `1` gzip                         |
| 5      | 3         | Reserved, must be zero                                       |
| 8      | 4         | Uncompressed length, unsigned big-endian 32-bit              |
| 12     | 12        | AES-GCM nonce                                                |
| 24     | remaining | AES-GCM ciphertext, including the 16-byte authentication tag |

The additional authenticated data for AES-GCM is the first 12 header bytes followed by the ASCII
object ID. The nonce is not included in AAD because it is part of the GCM IV; modifying it causes
authentication failure. The raw length is part of the authenticated header.

The uncompressed length is capped at 256 MiB by the implementation. Snapshot chunks use at most
1 MiB, so normal data stays far below that limit.

On read, SAVR:

1. Checks the magic, compression flag, reserved bytes, and declared length.
2. Decrypts with the vault encryption key and the header/ID AAD.
3. Decompresses with a hard upper bound and checks the decompressed length.
4. Recomputes the ID from the plaintext and requires it to equal the requested object ID.

Large repetitive data is gzip-compressed only when the compressed payload is smaller than the raw
payload. Incompressible data is stored without a compression flag.

## Content-defined chunking

Files are split with a deterministic FastCDC-style gear-hash algorithm:

- minimum chunk: 64 KiB;
- average target: 256 KiB;
- maximum chunk: 1 MiB.

The gear table is fixed for this format. Before the average target, a stricter boundary mask is
used; after it, a looser mask is used. The algorithm reads data as a stream, checks for
cancellation between reads, and never loads an entire large file into memory. Boundaries depend on
local bytes, so insertions do not necessarily shift every following boundary.

Chunking parameters and gear constants are format decisions. Changing them would alter chunk IDs
and therefore deduplication behavior, so a future format version would need to keep the old
chunker for existing repositories or explicitly migrate.

## Index object

The index is stored as an ordinary encrypted object. Its plaintext is UTF-8 JSON:

```json
{
  "version": 1,
  "name": "Personal vault",
  "createdAt": "2026-12-23T18:00:00.000Z",
  "snapshots": [
    {
      "id": "2a5c...",
      "label": "Before the upgrade",
      "createdAt": "2026-12-23T18:07:12.000Z",
      "manifestId": "<64 hex characters>",
      "sources": ["Projects"],
      "fileCount": 120,
      "directoryCount": 14,
      "logicalBytes": 95800320,
      "newBytes": 294912,
      "dedupedBytes": 95505408,
      "storedBytes": 112640,
      "chunkCount": 540,
      "newChunkCount": 12,
      "durationMs": 4210,
      "verifiedAt": null
    }
  ],
  "lastVerification": null
}
```

- `logicalBytes` is the sum of file sizes in the snapshot.
- `newBytes` is the total raw size of chunks first written by the snapshot. Chunks that already
  existed, including repeats within the same snapshot, are not included.
- `dedupedBytes` is `logicalBytes - newBytes`.
- `storedBytes` is the number of encrypted bytes written for new chunks and a newly written
  manifest. It does not include the rewritten index object.
- `chunkCount` is the number of unique referenced chunks.
- `newChunkCount` is the number of chunks written for the first time by this snapshot.
- `verifiedAt` is the time of the latest successful verification of that snapshot.
- `lastVerification` stores the latest full-vault verification summary: timestamp, outcome,
  duration, checked object/chunk/snapshot counts, error count, and a bounded list of error strings.

Each index update writes a new encrypted index object and then updates the root pointer. Old index
objects are unreferenced and become cleanup candidates.

## Manifest object

Each snapshot points to one encrypted manifest:

```json
{
  "version": 1,
  "files": [
    {
      "path": "Projects/README.md",
      "size": 2048,
      "mtimeMs": 1766000000000,
      "chunks": [{ "id": "<64 hex>", "size": 2048 }]
    }
  ],
  "directories": ["Projects", "Projects/docs", "Projects/empty"]
}
```

- Paths are normalized relative paths with `/` separators. Absolute paths, `.`/`..` segments,
  backslashes, empty segments, NUL bytes, and drive-letter segments are rejected.
- `mtimeMs` records the modification time at scan time for display. Browsers do not allow a web app
  to restore this timestamp onto a written file.
- Empty files have an empty `chunks` array.
- Empty directories are listed explicitly.
- A chunk reference records both the ID and the uncompressed chunk size. SAVR verifies that the
  sum of chunk sizes equals the file size.
- File contents are chunked across the whole file, and chunk IDs are deduplicated across files,
  snapshots, and folders in the same vault.

## Commits and cleanup

The root metadata update is the commit point. New objects are written before the new index object,
and the new index object is written before the root. If the browser fails partway, some new
objects may be unreferenced; no snapshot summary appears unless the index and root update
completed.

Cleanup reads the current root, current index, every manifest, and every chunk reference. If a
manifest cannot be read, cleanup aborts. It deletes only objects outside this reference graph.
The root pointer is checked again before deletion begins.

## Verification

A full check authenticates the root when the session is refreshed, decodes every manifest, decodes
the current index and all other objects, checks object IDs and lengths, and verifies that every
referenced chunk exists. Snapshot checks cover only the selected manifest and its chunks.

The current index object itself is included in the object list and is therefore checked by a full
verification. The verification summary is written after those checks; the root update that stores
that summary is the final write.

## Versioning and compatibility

SAVR 1.0.0 writes:

- root format `savr-vault`, root version `1`;
- object magic `SAV1`;
- index version `1`;
- manifest version `1`.

An unsupported root version or unknown KDF is rejected. SAVR does not guess at future formats.
Changing the chunker, object header, KDF, or cipher semantics requires a new version and a planned
migration. The root's versioned KDF fields and object magic are intended to make such migrations
possible.

## What the format reveals

This is a local encrypted vault, not a claim of perfect metadata privacy:

- The root reveals the vault ID, creation/update timestamps, KDF salt and iteration count, wrapped
  key, current index ID, and root MAC.
- The filesystem reveals the number of object files, their names (keyed HMACs), and their encrypted
  sizes. Repeated content produces the same object ID inside one vault.
- Stored timestamps and snapshot labels are encrypted inside the index.
- A full rollback of the root and objects to an earlier state is not detectable by the application.

See [security.md](security.md) for the threat model and operational guidance.
