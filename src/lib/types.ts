export type Language = 'en' | 'ar'
export type ThemePreference = 'system' | 'light' | 'dark'
export type Bytes = Uint8Array<ArrayBuffer>

export const VAULT_FORMAT = 'savr-vault' as const
export const VAULT_VERSION = 1
export const INDEX_VERSION = 1
export const MANIFEST_VERSION = 1
export const ROOT_FILE = 'savr.json'
export const OBJECTS_DIR = 'objects'
export const OBJECT_SUFFIX = '.savr'

export const DEFAULT_KDF_ITERATIONS = 600_000
export const MIN_KDF_ITERATIONS = 10_000
export const MAX_KDF_ITERATIONS = 5_000_000
export const MIN_PASSWORD_LENGTH = 8

export const CHUNK_MIN_BYTES = 64 * 1024
export const CHUNK_AVG_BYTES = 256 * 1024
export const CHUNK_MAX_BYTES = 1024 * 1024

export const MAX_OBJECT_RAW_BYTES = 256 * 1024 * 1024
export const MAX_ZIP_BYTES = 512 * 1024 * 1024

export const DEFAULT_EXCLUSIONS = [
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  '.cache',
  '.DS_Store',
  'Thumbs.db',
  'desktop.ini',
  '*.tmp',
  '*.part',
  '*.crdownload'
] as const

export const MAX_SNAPSHOT_LABEL_LENGTH = 80
export const MAX_VAULT_NAME_LENGTH = 80

export interface KdfParams {
  algorithm: 'PBKDF2-SHA256'
  iterations: number
  salt: string
}

export interface WrappedKey {
  algorithm: 'AES-GCM'
  iv: string
  ciphertext: string
}

export interface VaultRoot {
  format: typeof VAULT_FORMAT
  version: typeof VAULT_VERSION
  id: string
  createdAt: string
  updatedAt: string
  kdf: KdfParams
  wrappedKey: WrappedKey
  indexId: string
  mac: string
}

export interface ChunkRef {
  id: string
  size: number
}

export interface ManifestFile {
  path: string
  size: number
  mtimeMs: number
  chunks: ChunkRef[]
}

export interface VaultManifest {
  version: typeof MANIFEST_VERSION
  files: ManifestFile[]
  directories: string[]
}

export interface Snapshot {
  id: string
  label: string
  createdAt: string
  manifestId: string
  sources: string[]
  fileCount: number
  directoryCount: number
  logicalBytes: number
  newBytes: number
  dedupedBytes: number
  storedBytes: number
  chunkCount: number
  newChunkCount: number
  durationMs: number
  verifiedAt: string | null
}

export interface VerificationSummary {
  checkedAt: string
  ok: boolean
  durationMs: number
  objectsChecked: number
  chunksChecked: number
  snapshotsChecked: number
  errorCount: number
  errors: string[]
}

export interface VaultIndex {
  version: typeof INDEX_VERSION
  name: string
  createdAt: string
  snapshots: Snapshot[]
  lastVerification: VerificationSummary | null
}

export interface ObjectInfo {
  id: string
  size: number
}

export interface BackupFilePlan {
  path: string
  size: number
  mtimeMs: number
  read: (start: number, end: number) => Promise<Bytes>
  checkUnchanged?: () => Promise<boolean>
}

export interface BackupPlan {
  roots: string[]
  files: BackupFilePlan[]
  directories: string[]
}

export interface BackupProgress {
  filesDone: number
  filesTotal: number
  bytesDone: number
  bytesTotal: number
  currentPath: string
  newChunks: number
  newBytes: number
  dedupedBytes: number
  storedBytes: number
}

export type VerificationMode = { kind: 'vault' } | { kind: 'snapshot'; snapshotId: string }

export type VerificationPhase = 'manifests' | 'objects' | 'saving'

export interface VerificationProgress {
  phase: VerificationPhase
  done: number
  total: number
  currentId: string
}

export interface RestoreSelection {
  files: ManifestFile[]
  directories: string[]
  totalBytes: number
}

export interface RestoreProgress {
  filesDone: number
  filesTotal: number
  bytesDone: number
  bytesTotal: number
  currentPath: string
  skipped: number
}

export interface RestoreResult {
  filesRestored: number
  filesSkipped: number
  bytesRestored: number
}

export interface WritableFile {
  write: (bytes: Bytes) => Promise<void>
  close: () => Promise<void>
  abort: () => Promise<void>
}

export interface RestoreDestination {
  ensureDirectory: (path: string) => Promise<void>
  fileExists: (path: string) => Promise<boolean>
  createFile: (path: string) => Promise<WritableFile>
}

export interface CleanupResult {
  removedObjects: number
  removedBytes: number
  keptObjects: number
}

/**
 * Stored in the browser only. It never contains a password or encryption key.
 */
export interface SavedVaultLocation {
  kind: 'folder' | 'browser'
  handle?: FileSystemDirectoryHandle
  savedAt: number
}
