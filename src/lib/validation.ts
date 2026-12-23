import { isHexId, utf8Decode } from './encoding'
import { SavrError } from './errors'
import { isSafeRelativePath, normalizeRelativePath } from './paths'
import {
  INDEX_VERSION,
  MANIFEST_VERSION,
  MAX_SNAPSHOT_LABEL_LENGTH,
  MAX_VAULT_NAME_LENGTH,
  type ManifestFile,
  type Bytes,
  type Snapshot,
  type VaultIndex,
  type VaultManifest,
  type VerificationSummary
} from './types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && isHexId(value)
}

function validateManifestFile(value: unknown): ManifestFile {
  if (!isRecord(value)) throw new SavrError('invalid_manifest', 'A file entry is invalid.')
  if (typeof value.path !== 'string' || !isSafeRelativePath(value.path)) {
    throw new SavrError('invalid_manifest', 'A file path is not safe.')
  }
  if (!isNonNegativeInteger(value.size)) {
    throw new SavrError('invalid_manifest', `File ${value.path} has an invalid size.`)
  }
  if (typeof value.mtimeMs !== 'number' || !Number.isFinite(value.mtimeMs) || value.mtimeMs < 0) {
    throw new SavrError('invalid_manifest', `File ${value.path} has an invalid modification time.`)
  }
  if (!Array.isArray(value.chunks)) {
    throw new SavrError('invalid_manifest', `File ${value.path} has no chunk list.`)
  }
  let total = 0
  const chunks = value.chunks.map((chunk) => {
    if (!isRecord(chunk) || !isId(chunk.id) || !isPositiveInteger(chunk.size)) {
      throw new SavrError('invalid_manifest', `File ${value.path} has an invalid chunk reference.`)
    }
    total += chunk.size
    if (!Number.isSafeInteger(total)) {
      throw new SavrError('invalid_manifest', `File ${value.path} is too large.`)
    }
    return { id: chunk.id, size: chunk.size }
  })
  if (total !== value.size) {
    throw new SavrError('invalid_manifest', `File ${value.path} has inconsistent chunk sizes.`)
  }
  return { path: value.path, size: value.size, mtimeMs: value.mtimeMs, chunks }
}

export function parseManifest(value: string | Bytes | unknown): VaultManifest {
  let candidate: unknown = value
  if (typeof value === 'string') {
    try {
      candidate = JSON.parse(value) as unknown
    } catch {
      throw new SavrError('invalid_manifest', 'The snapshot manifest is not valid JSON.')
    }
  } else if (value instanceof Uint8Array) {
    try {
      candidate = JSON.parse(utf8Decode(value)) as unknown
    } catch {
      throw new SavrError('invalid_manifest', 'The snapshot manifest is not valid JSON.')
    }
  }
  if (!isRecord(candidate))
    throw new SavrError('invalid_manifest', 'The snapshot manifest is missing.')
  if (candidate.version !== MANIFEST_VERSION) {
    throw new SavrError('invalid_manifest', 'The snapshot manifest version is not supported.')
  }
  if (!Array.isArray(candidate.files) || !Array.isArray(candidate.directories)) {
    throw new SavrError('invalid_manifest', 'The snapshot manifest is incomplete.')
  }
  const files = candidate.files.map(validateManifestFile)
  const filePaths = new Set<string>()
  for (const file of files) {
    if (filePaths.has(file.path)) {
      throw new SavrError('invalid_manifest', `Duplicate file path: ${file.path}`)
    }
    filePaths.add(file.path)
  }
  const directoryPaths = new Set<string>()
  for (const directory of candidate.directories) {
    if (typeof directory !== 'string' || !isSafeRelativePath(directory)) {
      throw new SavrError('invalid_manifest', 'A directory path is not safe.')
    }
    if (directoryPaths.has(directory)) {
      throw new SavrError('invalid_manifest', `Duplicate directory path: ${directory}`)
    }
    if (filePaths.has(directory)) {
      throw new SavrError('invalid_manifest', `Path is both a file and a directory: ${directory}`)
    }
    directoryPaths.add(directory)
  }
  return { version: MANIFEST_VERSION, files, directories: [...directoryPaths] }
}

function validateVerificationSummary(value: unknown): VerificationSummary {
  if (!isRecord(value)) throw new SavrError('invalid_index', 'A verification record is invalid.')
  if (
    !isIsoDate(value.checkedAt) ||
    typeof value.ok !== 'boolean' ||
    typeof value.durationMs !== 'number' ||
    !isNonNegativeInteger(value.objectsChecked) ||
    !isNonNegativeInteger(value.chunksChecked) ||
    !isNonNegativeInteger(value.snapshotsChecked) ||
    !isNonNegativeInteger(value.errorCount) ||
    !Array.isArray(value.errors) ||
    value.errors.some((error) => typeof error !== 'string')
  ) {
    throw new SavrError('invalid_index', 'A verification record is malformed.')
  }
  return {
    checkedAt: value.checkedAt,
    ok: value.ok,
    durationMs: value.durationMs,
    objectsChecked: value.objectsChecked,
    chunksChecked: value.chunksChecked,
    snapshotsChecked: value.snapshotsChecked,
    errorCount: value.errorCount,
    errors: value.errors as string[]
  }
}

function validateSnapshot(value: unknown): Snapshot {
  if (!isRecord(value)) throw new SavrError('invalid_index', 'A snapshot record is invalid.')
  if (
    typeof value.id !== 'string' ||
    !value.id ||
    typeof value.label !== 'string' ||
    !value.label ||
    value.label.length > MAX_SNAPSHOT_LABEL_LENGTH ||
    !isIsoDate(value.createdAt) ||
    !isId(value.manifestId) ||
    !Array.isArray(value.sources) ||
    value.sources.some((source) => typeof source !== 'string') ||
    !isNonNegativeInteger(value.fileCount) ||
    !isNonNegativeInteger(value.directoryCount) ||
    !isNonNegativeInteger(value.logicalBytes) ||
    !isNonNegativeInteger(value.newBytes) ||
    !isNonNegativeInteger(value.dedupedBytes) ||
    !isNonNegativeInteger(value.storedBytes) ||
    !isNonNegativeInteger(value.chunkCount) ||
    !isNonNegativeInteger(value.newChunkCount) ||
    typeof value.durationMs !== 'number' ||
    value.durationMs < 0 ||
    (value.verifiedAt !== null && !isIsoDate(value.verifiedAt))
  ) {
    throw new SavrError('invalid_index', 'A snapshot record is malformed.')
  }
  return {
    id: value.id,
    label: value.label,
    createdAt: value.createdAt,
    manifestId: value.manifestId,
    sources: value.sources as string[],
    fileCount: value.fileCount,
    directoryCount: value.directoryCount,
    logicalBytes: value.logicalBytes,
    newBytes: value.newBytes,
    dedupedBytes: value.dedupedBytes,
    storedBytes: value.storedBytes,
    chunkCount: value.chunkCount,
    newChunkCount: value.newChunkCount,
    durationMs: value.durationMs,
    verifiedAt: value.verifiedAt
  }
}

export function parseIndex(value: string | Bytes | unknown): VaultIndex {
  let candidate: unknown = value
  if (typeof value === 'string') {
    try {
      candidate = JSON.parse(value) as unknown
    } catch {
      throw new SavrError('invalid_index', 'The vault index is not valid JSON.')
    }
  } else if (value instanceof Uint8Array) {
    try {
      candidate = JSON.parse(utf8Decode(value)) as unknown
    } catch {
      throw new SavrError('invalid_index', 'The vault index is not valid JSON.')
    }
  }
  if (!isRecord(candidate)) throw new SavrError('invalid_index', 'The vault index is missing.')
  if (candidate.version !== INDEX_VERSION) {
    throw new SavrError('invalid_index', 'The vault index version is not supported.')
  }
  if (
    typeof candidate.name !== 'string' ||
    candidate.name.length === 0 ||
    candidate.name.length > MAX_VAULT_NAME_LENGTH ||
    !isIsoDate(candidate.createdAt) ||
    !Array.isArray(candidate.snapshots)
  ) {
    throw new SavrError('invalid_index', 'The vault index is malformed.')
  }
  const snapshots = candidate.snapshots.map(validateSnapshot)
  const ids = new Set<string>()
  for (const snapshot of snapshots) {
    if (ids.has(snapshot.id)) throw new SavrError('invalid_index', 'Snapshot IDs are not unique.')
    ids.add(snapshot.id)
  }
  return {
    version: INDEX_VERSION,
    name: candidate.name,
    createdAt: candidate.createdAt,
    snapshots,
    lastVerification:
      candidate.lastVerification === null
        ? null
        : validateVerificationSummary(candidate.lastVerification)
  }
}

export function normalizeBackupPath(path: string): string {
  const normalized = normalizeRelativePath(path)
  if (!isSafeRelativePath(normalized)) {
    throw new SavrError('path_unsafe', 'The path is not safe.')
  }
  return normalized
}
