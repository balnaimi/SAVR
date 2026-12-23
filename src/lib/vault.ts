import { chunkSource } from './chunker'
import {
  computeObjectId,
  createVaultKeySetup,
  decodeObject,
  encodeObject,
  parseVaultRoot,
  rewrapVaultRoot,
  sealVaultRoot,
  unlockVaultKeys,
  updateVaultRoot,
  verifyRootMac,
  type VaultKeys
} from './crypto'
import { utf8Encode } from './encoding'
import { SavrError, throwIfAborted } from './errors'
import { ancestorDirectories, normalizeRelativePath, sortPaths } from './paths'
import type { VaultStore } from './store'
import {
  CHUNK_MAX_BYTES,
  CHUNK_AVG_BYTES,
  CHUNK_MIN_BYTES,
  INDEX_VERSION,
  MANIFEST_VERSION,
  MAX_VAULT_NAME_LENGTH,
  type BackupFilePlan,
  type BackupPlan,
  type BackupProgress,
  type Bytes,
  type ChunkRef,
  type CleanupResult,
  type Snapshot,
  type VaultIndex,
  type VaultManifest,
  type VaultRoot,
  type VerificationMode,
  type VerificationProgress,
  type VerificationSummary
} from './types'
import { normalizeBackupPath, parseIndex, parseManifest } from './validation'

export interface VaultSession {
  store: VaultStore
  root: VaultRoot
  keys: VaultKeys
  index: VaultIndex
}

export interface SnapshotOptions {
  label: string
  signal?: AbortSignal
  onProgress?: (progress: BackupProgress) => void
  now?: () => number
}

export interface VerifyOptions {
  signal?: AbortSignal
  onProgress?: (progress: VerificationProgress) => void
}

export interface CleanupProgress {
  done: number
  total: number
  currentId: string
}

export interface CleanupOptions {
  signal?: AbortSignal
  onProgress?: (progress: CleanupProgress) => void
}

const MAX_PERSISTED_ERRORS = 25

function jsonBytes(value: unknown): Bytes {
  return utf8Encode(JSON.stringify(value))
}

function serializeRoot(root: VaultRoot): string {
  return `${JSON.stringify(root, null, 2)}\n`
}

function validateName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) throw new SavrError('invalid_label', 'A name is required.')
  if (trimmed.length > MAX_VAULT_NAME_LENGTH) {
    throw new SavrError('invalid_label', 'The name is too long.')
  }
  return trimmed
}

async function readIndexObject(
  store: VaultStore,
  indexId: string,
  keys: VaultKeys
): Promise<VaultIndex> {
  const bytes = await store.readObject(indexId)
  if (!bytes) {
    throw new SavrError('missing_object', 'The vault index object is missing.')
  }
  const raw = await decodeObject(indexId, bytes, keys)
  return parseIndex(raw)
}

async function loadManifestObject(
  session: Pick<VaultSession, 'store' | 'keys'>,
  manifestId: string
): Promise<VaultManifest> {
  const bytes = await session.store.readObject(manifestId)
  if (!bytes) {
    throw new SavrError('missing_object', 'A snapshot manifest is missing.')
  }
  const raw = await decodeObject(manifestId, bytes, session.keys)
  return parseManifest(raw)
}

export async function loadManifest(
  session: Pick<VaultSession, 'store' | 'keys'>,
  manifestId: string
): Promise<VaultManifest> {
  return loadManifestObject(session, manifestId)
}

export async function createVault(
  store: VaultStore,
  options: { name: string; password: string; kdfIterations?: number; now?: string }
): Promise<VaultSession> {
  const existing = await store.readRoot()
  if (existing !== null) {
    throw new SavrError('vault_exists', 'This folder already contains a SAVR vault.')
  }
  if (!(await store.isDirectoryEmpty())) {
    throw new SavrError('folder_not_empty', 'Choose an empty folder for a new vault.')
  }
  const name = validateName(options.name)
  const createdAt = options.now ?? new Date().toISOString()
  const setup = await createVaultKeySetup(options.password, {
    kdfIterations: options.kdfIterations,
    createdAt
  })
  const index: VaultIndex = {
    version: INDEX_VERSION,
    name,
    createdAt,
    snapshots: [],
    lastVerification: null
  }
  const encodedIndex = await encodeObject(jsonBytes(index), setup.keys)
  let indexWritten = false
  try {
    await store.writeObject(encodedIndex.id, encodedIndex.bytes)
    indexWritten = true
    const root = await sealVaultRoot(setup, encodedIndex.id, createdAt)
    await store.writeRoot(serializeRoot(root))
    return { store, root, keys: setup.keys, index }
  } catch (error) {
    if (indexWritten) {
      try {
        await store.deleteObject(encodedIndex.id)
      } catch {
        // Best effort cleanup only.
      }
    }
    throw error
  }
}

export async function openVault(store: VaultStore, password: string): Promise<VaultSession> {
  const rootText = await store.readRoot()
  if (rootText === null) {
    throw new SavrError('not_a_vault', 'This folder does not contain a SAVR vault.')
  }
  const root = parseVaultRoot(rootText)
  const keys = await unlockVaultKeys(root, password)
  const index = await readIndexObject(store, root.indexId, keys)
  return { store, root, keys, index }
}

/**
 * Reload the latest committed index and root for an unlocked session. This keeps multiple tabs
 * consistent without keeping the password in memory.
 */
export async function refreshVaultSession(
  session: Pick<VaultSession, 'store' | 'keys' | 'root'>
): Promise<VaultSession> {
  const rootText = await session.store.readRoot()
  if (rootText === null) {
    throw new SavrError('vault_changed', 'The vault file is no longer present.')
  }
  const root = parseVaultRoot(rootText)
  if (root.id !== session.root.id) {
    throw new SavrError('vault_changed', 'The folder now contains a different vault.')
  }
  if (!(await verifyRootMac(root, session.keys.authKey))) {
    throw new SavrError('authentication_failed', 'The vault metadata failed authentication.')
  }
  const index = await readIndexObject(session.store, root.indexId, session.keys)
  return { ...session, root, index }
}

async function assertRootUnchanged(session: VaultSession): Promise<void> {
  const rootText = await session.store.readRoot()
  if (rootText === null) {
    throw new SavrError('vault_changed', 'The vault file is no longer present.')
  }
  const current = parseVaultRoot(rootText)
  if (
    current.id !== session.root.id ||
    current.indexId !== session.root.indexId ||
    current.updatedAt !== session.root.updatedAt ||
    current.mac !== session.root.mac
  ) {
    throw new SavrError('vault_changed', 'The vault was changed by another operation. Try again.')
  }
}

async function persistIndex(
  session: VaultSession,
  nextIndex: VaultIndex,
  updatedAt = new Date().toISOString()
): Promise<VaultSession> {
  const encoded = await encodeObject(jsonBytes(nextIndex), session.keys)
  if (encoded.id !== session.root.indexId) {
    await session.store.writeObject(encoded.id, encoded.bytes)
  }
  await assertRootUnchanged(session)
  const root = await updateVaultRoot(session.root, session.keys, encoded.id, updatedAt)
  await session.store.writeRoot(serializeRoot(root))
  return { ...session, root, index: nextIndex }
}

interface NormalizedPlan {
  roots: string[]
  files: BackupFilePlan[]
  directories: string[]
  totalBytes: number
}

function normalizePlan(plan: BackupPlan): NormalizedPlan {
  const roots = [...new Set(plan.roots.map((root) => root.trim()).filter(Boolean))]
  if (roots.length === 0) throw new SavrError('no_sources', 'No source folders were selected.')

  const filesByPath = new Map<string, BackupFilePlan>()
  for (const file of plan.files) {
    const path = normalizeBackupPath(file.path)
    if (!Number.isSafeInteger(file.size) || file.size < 0) {
      throw new SavrError('invalid_manifest', `File ${path} has an invalid size.`)
    }
    if (!Number.isFinite(file.mtimeMs) || file.mtimeMs < 0) {
      throw new SavrError('invalid_manifest', `File ${path} has an invalid modification time.`)
    }
    if (filesByPath.has(path)) {
      throw new SavrError('invalid_manifest', `Duplicate file path: ${path}`)
    }
    filesByPath.set(path, { ...file, path })
  }

  const directories = new Set<string>()
  for (const root of roots) directories.add(normalizeRelativePath(root))
  for (const directory of plan.directories) directories.add(normalizeRelativePath(directory))
  for (const file of filesByPath.values()) {
    for (const ancestor of ancestorDirectories(file.path)) directories.add(ancestor)
  }
  for (const directory of directories) {
    if (filesByPath.has(directory)) {
      throw new SavrError('invalid_manifest', `Path is both a file and a directory: ${directory}`)
    }
  }
  const files = [...filesByPath.values()].sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0
  )
  const normalizedDirectories = sortPaths([...directories])
  if (files.length === 0 && normalizedDirectories.length === 0) {
    throw new SavrError('empty_selection', 'There is nothing to back up.')
  }
  return {
    roots,
    files,
    directories: normalizedDirectories,
    totalBytes: files.reduce((sum, file) => sum + file.size, 0)
  }
}

export async function createSnapshot(
  session: VaultSession,
  plan: BackupPlan,
  options: SnapshotOptions
): Promise<{ session: VaultSession; snapshot: Snapshot }> {
  const label = validateName(options.label)
  const current = await refreshVaultSession(session)
  const now = options.now ?? (() => Date.now())
  const startedAt = now()
  const normalized = normalizePlan(plan)
  const knownIds = new Set((await current.store.listObjects()).map((object) => object.id))
  const snapshotChunkIds = new Set<string>()
  const files: VaultManifest['files'] = []
  let filesDone = 0
  let bytesDone = 0
  let newBytes = 0
  let dedupedBytes = 0
  let storedBytes = 0
  let newChunkCount = 0

  const progress = (currentPath: string): void => {
    options.onProgress?.({
      filesDone,
      filesTotal: normalized.files.length,
      bytesDone,
      bytesTotal: normalized.totalBytes,
      currentPath,
      newChunks: newChunkCount,
      newBytes,
      dedupedBytes,
      storedBytes
    })
  }
  progress('')

  for (const file of normalized.files) {
    throwIfAborted(options.signal)
    if (file.checkUnchanged && !(await file.checkUnchanged())) {
      throw new SavrError('file_changed', `File ${file.path} changed during the backup.`)
    }
    const chunks: ChunkRef[] = []
    let fileBytes = 0
    for await (const chunk of chunkSource(
      file,
      {
        minSize: CHUNK_MIN_BYTES,
        avgSize: CHUNK_AVG_BYTES,
        maxSize: CHUNK_MAX_BYTES
      },
      options.signal
    )) {
      throwIfAborted(options.signal)
      const id = await computeObjectId(chunk, current.keys)
      chunks.push({ id, size: chunk.length })
      snapshotChunkIds.add(id)
      if (!knownIds.has(id)) {
        const encoded = await encodeObject(chunk, current.keys)
        if (encoded.id !== id) throw new SavrError('object_id_mismatch', 'Chunk ID mismatch.')
        await current.store.writeObject(id, encoded.bytes)
        knownIds.add(id)
        newChunkCount += 1
        newBytes += chunk.length
        storedBytes += encoded.bytes.length
      } else {
        dedupedBytes += chunk.length
      }
      fileBytes += chunk.length
      bytesDone += chunk.length
      progress(file.path)
    }
    if (fileBytes !== file.size) {
      throw new SavrError('file_changed', `File ${file.path} changed during the backup.`)
    }
    files.push({ path: file.path, size: file.size, mtimeMs: file.mtimeMs, chunks })
    filesDone += 1
    progress(file.path)
  }

  throwIfAborted(options.signal)
  const manifest: VaultManifest = {
    version: MANIFEST_VERSION,
    files,
    directories: normalized.directories
  }
  const encodedManifest = await encodeObject(jsonBytes(manifest), current.keys)
  if (!knownIds.has(encodedManifest.id)) {
    await current.store.writeObject(encodedManifest.id, encodedManifest.bytes)
    knownIds.add(encodedManifest.id)
    storedBytes += encodedManifest.bytes.length
  }

  const completedAt = now()
  const snapshot: Snapshot = {
    id: crypto.randomUUID(),
    label,
    createdAt: new Date(completedAt).toISOString(),
    manifestId: encodedManifest.id,
    sources: normalized.roots,
    fileCount: files.length,
    directoryCount: normalized.directories.length,
    logicalBytes: normalized.totalBytes,
    newBytes,
    dedupedBytes,
    storedBytes,
    chunkCount: snapshotChunkIds.size,
    newChunkCount,
    durationMs: Math.max(0, completedAt - startedAt),
    verifiedAt: null
  }
  const nextIndex: VaultIndex = {
    ...current.index,
    snapshots: [...current.index.snapshots, snapshot],
    lastVerification: null
  }
  throwIfAborted(options.signal)
  const saved = await persistIndex(current, nextIndex, new Date(completedAt).toISOString())
  options.onProgress?.({
    filesDone,
    filesTotal: normalized.files.length,
    bytesDone,
    bytesTotal: normalized.totalBytes,
    currentPath: '',
    newChunks: newChunkCount,
    newBytes,
    dedupedBytes,
    storedBytes
  })
  return { session: saved, snapshot }
}

export async function deleteSnapshot(
  session: VaultSession,
  snapshotId: string
): Promise<VaultSession> {
  const current = await refreshVaultSession(session)
  if (!current.index.snapshots.some((snapshot) => snapshot.id === snapshotId)) {
    throw new SavrError('snapshot_not_found', 'The snapshot no longer exists.')
  }
  const nextIndex: VaultIndex = {
    ...current.index,
    snapshots: current.index.snapshots.filter((snapshot) => snapshot.id !== snapshotId),
    lastVerification: null
  }
  return persistIndex(current, nextIndex)
}

export async function renameVault(session: VaultSession, name: string): Promise<VaultSession> {
  const current = await refreshVaultSession(session)
  const nextName = validateName(name)
  if (nextName === current.index.name) return current
  return persistIndex(current, { ...current.index, name: nextName })
}

export async function changeVaultPassword(
  session: VaultSession,
  newPassword: string
): Promise<VaultSession> {
  const current = await refreshVaultSession(session)
  const root = await rewrapVaultRoot(current.root, current.keys, newPassword)
  await assertRootUnchanged(current)
  await current.store.writeRoot(serializeRoot(root))
  return { ...current, root }
}

export async function verifyVault(
  session: VaultSession,
  mode: VerificationMode,
  options: VerifyOptions = {}
): Promise<{ session: VaultSession; result: VerificationSummary }> {
  const current = await refreshVaultSession(session)
  return mode.kind === 'snapshot'
    ? verifySnapshot(current, mode.snapshotId, options)
    : verifyWholeVault(current, options)
}

function verificationCollector() {
  const errors: string[] = []
  let errorCount = 0
  return {
    add(message: string) {
      errorCount += 1
      if (errors.length < MAX_PERSISTED_ERRORS) errors.push(message)
    },
    result() {
      return { errors, errorCount }
    }
  }
}

async function verifyWholeVault(
  current: VaultSession,
  options: VerifyOptions
): Promise<{ session: VaultSession; result: VerificationSummary }> {
  const startedAt = Date.now()
  const collector = verificationCollector()
  const objects = await current.store.listObjects()
  const available = new Map(objects.map((object) => [object.id, object.size]))
  const expectedChunks = new Map<string, number>()
  const decodedObjects = new Map<string, Bytes | null>()
  const checkedChunks = new Set<string>()
  let snapshotsChecked = 0

  options.onProgress?.({
    phase: 'manifests',
    done: 0,
    total: current.index.snapshots.length,
    currentId: ''
  })

  for (const [index, snapshot] of current.index.snapshots.entries()) {
    throwIfAborted(options.signal)
    options.onProgress?.({
      phase: 'manifests',
      done: index,
      total: current.index.snapshots.length,
      currentId: snapshot.manifestId
    })
    snapshotsChecked += 1
    if (decodedObjects.has(snapshot.manifestId)) continue
    if (!available.has(snapshot.manifestId)) {
      collector.add(`Snapshot "${snapshot.label}" is missing its manifest.`)
      continue
    }
    try {
      const raw = await readObjectBytes(current, snapshot.manifestId)
      const manifest = parseManifest(raw)
      decodedObjects.set(snapshot.manifestId, raw)
      for (const file of manifest.files) {
        for (const chunk of file.chunks) {
          const expected = expectedChunks.get(chunk.id)
          if (expected !== undefined && expected !== chunk.size) {
            collector.add(`Chunk ${chunk.id.slice(0, 12)} is declared with two different sizes.`)
          } else {
            expectedChunks.set(chunk.id, chunk.size)
          }
        }
      }
    } catch (error) {
      decodedObjects.set(snapshot.manifestId, null)
      collector.add(describeVerificationError(error))
    }
  }

  options.onProgress?.({
    phase: 'objects',
    done: 0,
    total: objects.length,
    currentId: ''
  })
  for (const [index, object] of objects.entries()) {
    throwIfAborted(options.signal)
    options.onProgress?.({
      phase: 'objects',
      done: index,
      total: objects.length,
      currentId: object.id
    })
    try {
      let raw = decodedObjects.get(object.id)
      if (raw === undefined) {
        raw = await readObjectBytes(current, object.id)
        decodedObjects.set(object.id, raw)
      }
      if (raw === null) continue
      if (object.id === current.root.indexId) {
        try {
          parseIndex(raw)
        } catch (error) {
          collector.add(describeVerificationError(error))
        }
      }
      if (expectedChunks.has(object.id)) {
        const expected = expectedChunks.get(object.id)!
        if (raw.length !== expected) {
          collector.add(`Chunk ${object.id.slice(0, 12)} has an unexpected size.`)
        } else {
          checkedChunks.add(object.id)
        }
      }
    } catch (error) {
      collector.add(describeVerificationError(error))
    }
  }
  options.onProgress?.({
    phase: 'objects',
    done: objects.length,
    total: objects.length,
    currentId: ''
  })

  for (const id of expectedChunks.keys()) {
    if (!available.has(id)) {
      collector.add(`Chunk ${id.slice(0, 12)} is referenced by a snapshot but missing.`)
    }
  }

  const collected = collector.result()
  const checkedAt = new Date().toISOString()
  const summary: VerificationSummary = {
    checkedAt,
    ok: collected.errorCount === 0,
    durationMs: Math.max(0, Date.now() - startedAt),
    objectsChecked: available.size,
    chunksChecked: checkedChunks.size,
    snapshotsChecked,
    errorCount: collected.errorCount,
    errors: collected.errors
  }

  options.onProgress?.({ phase: 'saving', done: 0, total: 1, currentId: '' })
  let nextIndex: VaultIndex = {
    ...current.index,
    lastVerification: summary
  }
  if (summary.ok && current.index.snapshots.length > 0) {
    nextIndex = {
      ...nextIndex,
      snapshots: nextIndex.snapshots.map((snapshot) => ({
        ...snapshot,
        verifiedAt: checkedAt
      }))
    }
  }
  const saved = await persistIndex(current, nextIndex)
  options.onProgress?.({ phase: 'saving', done: 1, total: 1, currentId: '' })
  return { session: saved, result: summary }
}

async function verifySnapshot(
  current: VaultSession,
  snapshotId: string,
  options: VerifyOptions
): Promise<{ session: VaultSession; result: VerificationSummary }> {
  const startedAt = Date.now()
  const collector = verificationCollector()
  const snapshot = current.index.snapshots.find((entry) => entry.id === snapshotId)
  if (!snapshot) throw new SavrError('snapshot_not_found', 'The snapshot no longer exists.')
  throwIfAborted(options.signal)
  options.onProgress?.({ phase: 'manifests', done: 0, total: 1, currentId: snapshot.manifestId })

  let manifest: VaultManifest
  try {
    manifest = parseManifest(await readObjectBytes(current, snapshot.manifestId))
  } catch (error) {
    collector.add(describeVerificationError(error))
    const collected = collector.result()
    const result: VerificationSummary = {
      checkedAt: new Date().toISOString(),
      ok: false,
      durationMs: Math.max(0, Date.now() - startedAt),
      objectsChecked: 1,
      chunksChecked: 0,
      snapshotsChecked: 1,
      errorCount: collected.errorCount,
      errors: collected.errors
    }
    options.onProgress?.({ phase: 'objects', done: 0, total: 0, currentId: '' })
    const saved = await persistSnapshotVerification(current, snapshotId, result, false)
    return { session: saved, result }
  }
  options.onProgress?.({ phase: 'manifests', done: 1, total: 1, currentId: snapshot.manifestId })

  const expectedChunks = new Map<string, number>()
  for (const file of manifest.files) {
    for (const chunk of file.chunks) {
      const expected = expectedChunks.get(chunk.id)
      if (expected !== undefined && expected !== chunk.size) {
        collector.add(`Chunk ${chunk.id.slice(0, 12)} is declared with two different sizes.`)
      } else {
        expectedChunks.set(chunk.id, chunk.size)
      }
    }
  }
  const chunkIds = [...expectedChunks.keys()]
  const checkedChunks = new Set<string>()
  let objectsChecked = 1
  options.onProgress?.({ phase: 'objects', done: 0, total: chunkIds.length, currentId: '' })
  for (const [index, id] of chunkIds.entries()) {
    throwIfAborted(options.signal)
    options.onProgress?.({ phase: 'objects', done: index, total: chunkIds.length, currentId: id })
    try {
      const raw = await readObjectBytes(current, id)
      objectsChecked += 1
      const expected = expectedChunks.get(id)!
      if (raw.length !== expected) {
        collector.add(`Chunk ${id.slice(0, 12)} has an unexpected size.`)
      } else {
        checkedChunks.add(id)
      }
    } catch (error) {
      collector.add(describeVerificationError(error))
    }
  }
  options.onProgress?.({
    phase: 'objects',
    done: chunkIds.length,
    total: chunkIds.length,
    currentId: ''
  })
  const collected = collector.result()
  const summary: VerificationSummary = {
    checkedAt: new Date().toISOString(),
    ok: collected.errorCount === 0,
    durationMs: Math.max(0, Date.now() - startedAt),
    objectsChecked,
    chunksChecked: checkedChunks.size,
    snapshotsChecked: 1,
    errorCount: collected.errorCount,
    errors: collected.errors
  }
  options.onProgress?.({ phase: 'saving', done: 0, total: 1, currentId: '' })
  const saved = await persistSnapshotVerification(current, snapshotId, summary, summary.ok)
  options.onProgress?.({ phase: 'saving', done: 1, total: 1, currentId: '' })
  return { session: saved, result: summary }
}

async function persistSnapshotVerification(
  current: VaultSession,
  snapshotId: string,
  summary: VerificationSummary,
  ok: boolean
): Promise<VaultSession> {
  const nextSnapshots = current.index.snapshots.map((snapshot) =>
    snapshot.id === snapshotId
      ? { ...snapshot, verifiedAt: ok ? summary.checkedAt : null }
      : snapshot
  )
  return persistIndex(current, {
    ...current.index,
    snapshots: nextSnapshots,
    lastVerification: ok ? current.index.lastVerification : null
  })
}

async function readObjectBytes(
  session: Pick<VaultSession, 'store' | 'keys'>,
  id: string
): Promise<Bytes> {
  const bytes = await session.store.readObject(id)
  if (!bytes) throw new SavrError('missing_object', `Object ${id.slice(0, 12)} is missing.`)
  return decodeObject(id, bytes, session.keys)
}

function describeVerificationError(error: unknown): string {
  if (error instanceof SavrError) return error.message
  return error instanceof Error ? error.message : 'An object could not be verified.'
}

export async function cleanupUnusedObjects(
  session: VaultSession,
  options: CleanupOptions = {}
): Promise<{ session: VaultSession; result: CleanupResult }> {
  const current = await refreshVaultSession(session)
  const objects = await current.store.listObjects()
  const available = new Set(objects.map((object) => object.id))
  const referenced = new Set<string>([current.root.indexId])
  const expectedChunks = new Set<string>()

  for (const snapshot of current.index.snapshots) {
    if (!available.has(snapshot.manifestId)) {
      throw new SavrError(
        'missing_object',
        'A snapshot manifest is missing. Cleanup was stopped to protect your data.'
      )
    }
    if (!referenced.has(snapshot.manifestId)) {
      const manifest = await loadManifestObject(current, snapshot.manifestId)
      for (const file of manifest.files) {
        for (const chunk of file.chunks) expectedChunks.add(chunk.id)
      }
    }
    referenced.add(snapshot.manifestId)
  }
  for (const id of expectedChunks) referenced.add(id)

  const unreferenced = objects.filter((object) => !referenced.has(object.id))
  await assertRootUnchanged(current)
  options.onProgress?.({ done: 0, total: unreferenced.length, currentId: '' })
  let removedObjects = 0
  let removedBytes = 0
  for (const [index, object] of unreferenced.entries()) {
    throwIfAborted(options.signal)
    options.onProgress?.({
      done: index,
      total: unreferenced.length,
      currentId: object.id
    })
    await current.store.deleteObject(object.id)
    removedObjects += 1
    removedBytes += object.size
  }
  options.onProgress?.({
    done: unreferenced.length,
    total: unreferenced.length,
    currentId: ''
  })
  return {
    session: current,
    result: {
      removedObjects,
      removedBytes,
      keptObjects: objects.length - removedObjects
    }
  }
}
