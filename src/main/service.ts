import { randomUUID } from 'crypto'
import type {
  AppState,
  BackupSet,
  MountState,
  DiffResult,
  HealthReport,
  HistoryEntry,
  ImportCandidate,
  JobKind,
  JobProgressPayload,
  JobResult,
  MaintenanceConfig,
  MaintenanceRun,
  MaintenanceState,
  MaintenanceTask,
  MirrorConfig,
  RepositoryConfig,
  RepositoryStats,
  RestoreDrillReport,
  RetentionRunResult,
  RunDetails,
  ScheduleState,
  SelectionPreview,
  Snapshot,
  SnapshotNode
} from '../shared/types'
import { DEFAULT_RETENTION, DEFAULT_RULES, DEFAULT_SCHEDULE } from '../shared/types'
import { app } from 'electron'
import { join } from 'path'
import { getCacheDir, getDataDir, getLogDir } from './paths'
import {
  appendHistory,
  loadActiveRepository,
  loadActiveRepositoryId,
  loadHistory,
  loadMaintenance,
  loadMirror,
  loadRepositories,
  loadRepository,
  loadSettings,
  loadSets,
  removeMaintenance,
  saveActiveRepositoryId,
  saveMaintenanceCheck,
  saveMaintenanceConfig as saveStoredMaintenanceConfig,
  saveMaintenanceDrill,
  saveMaintenanceRun,
  saveMirror,
  saveRepositories,
  saveRepository,
  saveSets
} from './store'
import { resticPath, resticVersion } from './restic/binary'
import { buildResticEnv, PasswordFile } from './restic/env'
import { promises as fsp } from 'fs'
import {
  backupArgs,
  checkArgs,
  copyArgs,
  diffArgs,
  diffModifier,
  dumpArgs,
  forgetArgs,
  initArgs,
  lsArgs,
  parseDiff,
  parseHealth,
  parseLsNodes,
  parseSnapshots,
  parseStats,
  restoreArgs,
  setTag,
  snapshotsArgs,
  statsArgs,
  unlockArgs,
  type OverwritePolicy
} from './restic/commands'
import {
  describeExit,
  ResticError,
  runRestic,
  runResticJson,
  runResticJsonLines,
  runResticToFile,
  toJobResult,
  type ResticRawResult
} from './restic/runner'
import { previewSelection, runSelection, validateRoots } from './filter/selection'
import { selectDrillSample } from './restore/drill'
import { keepReplacedFiles, measureReplacedFiles } from './restore/keep'
import { mountManager } from './restore/mount'
import { rulesFingerprint, ScanCache } from './filter/scanCache'
import { checkLocalOverlap } from './backup/overlap'
import { checkSpace } from './system/disk'
import { staleness } from './system/notify'
import {
  applyMaintenanceTimer,
  applyTimer,
  calendarFor,
  maintenanceUnitName,
  removeTimer,
  schedulingAvailable,
  timerStatus,
  unitName
} from './system/schedule'
import { readImportCandidates } from './import/sources'
import { hostName, newId, nowIso } from './util'
import { tmpdir } from 'os'
import {
  clearMirrorPassword,
  clearMirrorPasswordFile,
  clearPassword,
  clearPasswordFile,
  isEncryptionAvailable,
  loadMirrorPasswordWithFallback,
  loadPasswordWithFallback,
  passwordStorage,
  saveMirrorPassword,
  saveMirrorPasswordFile,
  savePassword,
  savePasswordFile
} from './security/keyring'

export interface ServiceEvents {
  onProgress: (payload: JobProgressPayload) => void
  onFinished: (result: JobResult) => void
}

interface ActiveJob {
  controller: AbortController
  kind: JobKind
  setId?: string
}

/** Shape of the JSON that `restic forget` prints for one snapshot group. */
interface ForgetGroup {
  keep?: Array<{ id?: string; short_id?: string }>
  remove?: Array<{ id?: string; short_id?: string }>
}

const events: ServiceEvents = {
  onProgress: () => undefined,
  onFinished: () => undefined
}

const active = new Map<string, ActiveJob>()

export function setServiceEvents(next: Partial<ServiceEvents>): void {
  if (next.onProgress) events.onProgress = next.onProgress
  if (next.onFinished) events.onFinished = next.onFinished
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export async function getState(): Promise<AppState> {
  const settings = await loadSettings()
  const repository = await loadRepository()
  const version = await resticVersion().catch(() => 'unavailable')
  const mirror = await loadMirror()
  const repositories = await loadRepositories()
  return {
    settings: {
      language: settings.language,
      interfaceMode: settings.interfaceMode,
      general: settings.general
    },
    version: app.getVersion(),
    repositories: await Promise.all(
      repositories.map(async (item) => ({
        ...item,
        hasPassword: (await passwordStorage(item.id)) !== 'none'
      }))
    ),
    activeRepositoryId: repository?.id ?? null,
    activeRepository: repository
      ? { ...repository, hasPassword: (await passwordStorage(repository.id)) !== 'none' }
      : null,
    mirror: mirror
      ? { ...mirror, hasPassword: (await loadMirrorPasswordWithFallback()) !== null }
      : null,
    resticVersion: version,
    platform: process.platform,
    schedulingAvailable: await schedulingAvailable()
  }
}

// ---------------------------------------------------------------------------
// Repository management
// ---------------------------------------------------------------------------

export async function configureRepository(input: {
  kind: RepositoryConfig['kind']
  location: string
  password: string
  remember: boolean
  /** update this repository instead of adding one */
  id?: string
  name?: string
}): Promise<RepositoryConfig> {
  const location = input.location.trim()
  if (!location) throw new ResticError('repositoryLocationRequired', null, '')

  const repositories = await loadRepositories()
  const existing = input.id ? repositories.find((item) => item.id === input.id) : undefined
  const id = existing?.id ?? newId()

  if (input.remember) {
    await savePassword(input.password, id)
    // The keyring cannot be unlocked from a systemd timer, so keep a private copy too.
    await savePasswordFile(input.password, id)
  } else {
    await clearPassword(id)
    await clearPasswordFile(id)
  }

  const config: RepositoryConfig = {
    id,
    name: (input.name ?? existing?.name ?? '').trim() || defaultName(location),
    kind: input.kind,
    location,
    initialized: existing?.location === location ? existing.initialized : false,
    hasPassword: input.remember
  }
  await saveRepository(config)
  return config
}

/** Name a repository after the last segment of its location. */
function defaultName(location: string): string {
  const trimmed = location.replace(/[/\\]+$/, '')
  return trimmed.split(/[/\\]/).filter(Boolean).pop() || 'Repository'
}

/** Switch which repository the read-only pages look at. */
export async function setActiveRepository(id: string): Promise<RepositoryConfig> {
  const repositories = await loadRepositories()
  const repository = repositories.find((item) => item.id === id)
  if (!repository) throw new ResticError('repositoryNotConfigured', null, id)
  await saveActiveRepositoryId(id)
  return repository
}

export async function deleteRepository(id: string): Promise<{ repositories: RepositoryConfig[] }> {
  const repositories = await loadRepositories()
  const remaining = repositories.filter((item) => item.id !== id)
  if (remaining.length === repositories.length) return { repositories }

  await saveRepositories(remaining)
  await clearPassword(id)
  await clearPasswordFile(id)
  await removeTimer(maintenanceUnitName(id)).catch(() => undefined)
  await removeMaintenance(id).catch(() => undefined)

  // Sets that pointed at it fall back to the first remaining repository.
  const fallback = remaining[0]?.id ?? ''
  const sets = await loadSets()
  await saveSets(sets.map((set) => (set.repoId === id ? { ...set, repoId: fallback } : set)))

  const active = await loadActiveRepositoryId()
  if (active === id) await saveActiveRepositoryId(remaining[0]?.id ?? null)
  return { repositories: remaining }
}

export async function renameRepository(id: string, name: string): Promise<RepositoryConfig | null> {
  const repositories = await loadRepositories()
  const repository = repositories.find((item) => item.id === id)
  if (!repository) return null
  const updated = { ...repository, name: name.trim() || repository.name }
  await saveRepository(updated)
  return updated
}

export async function initializeRepository(
  password?: string,
  repositoryId?: string
): Promise<{ repository: RepositoryConfig }> {
  const repository = await requireRepository(repositoryId)

  const secret = password ?? (await loadPasswordWithFallback(repository.id))
  if (!secret) throw new ResticError('passwordRequired', null, '')

  const passwordFile = await PasswordFile.create(secret)
  try {
    const env = buildResticEnv({
      repositoryLocation: repository.location,
      passwordFile: passwordFile.file,
      cacheDir: getCacheDir()
    })
    await runResticJson<unknown>(
      { binary: resticPath(), env, logDir: getLogDir() },
      initArgs(repository.location)
    )
  } finally {
    await passwordFile.dispose()
  }

  const updated: RepositoryConfig = {
    ...repository,
    initialized: true,
    hasPassword: (await passwordStorage(repository.id)) !== 'none'
  }
  await saveRepository(updated)
  return { repository: updated }
}

export async function forgetPassword(repositoryId?: string): Promise<RepositoryConfig | null> {
  const repository = repositoryId
    ? ((await loadRepositories()).find((item) => item.id === repositoryId) ?? null)
    : await loadActiveRepository()
  if (!repository) return null
  await clearPassword(repository.id)
  await clearPasswordFile(repository.id)
  const updated = { ...repository, hasPassword: false }
  await saveRepository(updated)
  return updated
}

export function keyringStatus(): { available: boolean; backend: string } {
  return {
    available: isEncryptionAvailable(),
    backend: isEncryptionAvailable() ? 'keyring' : 'unavailable'
  }
}

/** Where the repository password lives, so the UI can be explicit about it. */
export async function passwordStorageKind(repositoryId?: string): Promise<string> {
  const repository = repositoryId
    ? ((await loadRepositories()).find((item) => item.id === repositoryId) ?? null)
    : await loadActiveRepository()
  return repository ? passwordStorage(repository.id) : 'none'
}

export async function repositoryStats(): Promise<RepositoryStats> {
  const repository = await requireRepository()
  const { data } = await withPassword((env) =>
    runResticJson<unknown>(
      { binary: resticPath(), env, logDir: getLogDir() },
      statsArgs(repository.location)
    )
  )
  return parseStats(data)
}

/** Verify the repository is reachable and the stored password works. */
export async function testConnection(
  repositoryId?: string
): Promise<{ ok: boolean; snapshots: number; version: string }> {
  // requireRepository gives a clear error when nothing is configured yet.
  const repository = await requireRepository(repositoryId)
  const version = await resticVersion().catch(() => 'unavailable')
  const snapshots = await listSnapshots(undefined, repository.id)
  return { ok: true, snapshots: snapshots.length, version }
}

export async function unlockRepository(): Promise<void> {
  const repository = await requireRepository()
  await withPassword((env) =>
    runResticJson<unknown>(
      { binary: resticPath(), env, logDir: getLogDir() },
      unlockArgs(repository.location)
    )
  )
}

async function requireRepository(id?: string): Promise<RepositoryConfig> {
  const repositories = await loadRepositories()
  if (repositories.length === 0) throw new ResticError('repositoryNotConfigured', null, '')
  if (id) {
    const found = repositories.find((item) => item.id === id)
    if (!found) throw new ResticError('repositoryNotConfigured', null, id)
    return found
  }
  return (await loadActiveRepository()) ?? repositories[0]
}

/** The repository a backup set writes to; empty repoId means the only one configured. */
async function repositoryForSet(set: BackupSet): Promise<RepositoryConfig> {
  return requireRepository(set.repoId || undefined)
}

async function withPassword<T>(run: (env: NodeJS.ProcessEnv) => Promise<T>): Promise<T> {
  return withPasswordFor(await requireRepository(), run)
}

/** Same, for a repository that was already resolved (a set's own repository, for example). */
async function withPasswordFor<T>(
  repository: RepositoryConfig,
  run: (env: NodeJS.ProcessEnv) => Promise<T>
): Promise<T> {
  const password = await loadPasswordWithFallback(repository.id)
  if (!password) throw new ResticError('passwordUnavailable', null, '')
  const passwordFile = await PasswordFile.create(password)
  try {
    return await run(
      buildResticEnv({
        repositoryLocation: repository.location,
        passwordFile: passwordFile.file,
        cacheDir: getCacheDir()
      })
    )
  } finally {
    await passwordFile.dispose()
  }
}

// ---------------------------------------------------------------------------
// Backup sets
// ---------------------------------------------------------------------------

export async function listSets(): Promise<BackupSet[]> {
  return loadSets()
}

/** Every configured repository, for the settings screen and the switcher. */
export async function listRepositories(): Promise<RepositoryConfig[]> {
  return loadRepositories()
}

export async function createSet(input: {
  name: string
  roots: string[]
  rules?: BackupSet['rules']
  repoId?: string
}): Promise<BackupSet> {
  const sets = await loadSets()
  const active = await loadActiveRepository()
  const set: BackupSet = {
    id: newId(),
    name: input.name.trim() || 'Backup set',
    repoId: input.repoId ?? active?.id ?? '',
    roots: input.roots,
    rules: input.rules ?? DEFAULT_RULES,
    tags: [],
    groupBy: 'host,tags',
    compression: '',
    retention: DEFAULT_RETENTION,
    schedule: { ...DEFAULT_SCHEDULE },
    createdAt: nowIso(),
    lastRunAt: null,
    lastSnapshotId: null
  }
  set.tags = [setTag(set.id)]
  await saveSets([...sets, set])
  return set
}

export async function updateSet(set: BackupSet): Promise<BackupSet> {
  const sets = await loadSets()
  const index = sets.findIndex((item) => item.id === set.id)
  if (index === -1) throw new ResticError('setNotFound', null, set.id)
  const next = [...sets]
  next[index] = { ...set, tags: set.tags.length > 0 ? set.tags : [setTag(set.id)] }
  await saveSets(next)
  return next[index]
}

export async function deleteSet(setId: string): Promise<BackupSet[]> {
  const sets = await loadSets()
  const next = sets.filter((item) => item.id !== setId)
  await saveSets(next)
  return next
}

export async function previewSet(input: {
  roots: string[]
  rules: BackupSet['rules']
  signal?: AbortSignal
  setId?: string
}): Promise<{ preview: SelectionPreview; missing: string[]; cacheHits: number }> {
  const { valid, missing } = await validateRoots(input.roots)
  if (valid.length === 0) {
    return {
      cacheHits: 0,
      preview: {
        files: 0,
        bytes: 0,
        directories: 0,
        byCategory: {
          images: { files: 0, bytes: 0 },
          videos: { files: 0, bytes: 0 },
          audio: { files: 0, bytes: 0 },
          documents: { files: 0, bytes: 0 },
          archives: { files: 0, bytes: 0 },
          code: { files: 0, bytes: 0 },
          other: { files: 0, bytes: 0 }
        },
        topExtensions: [],
        excluded: {
          byExtension: 0,
          byDirectory: 0,
          bySize: 0,
          byAge: 0,
          byHidden: 0,
          bySymlink: 0,
          unreadable: 0
        },
        detectedByContent: 0,
        partial: false,
        durationMs: 0
      },
      missing
    }
  }
  const settings = await loadSettings()
  const cache =
    settings.general.useScanCache && input.setId
      ? await ScanCache.load(input.setId, rulesFingerprint(input.rules))
      : undefined
  let cacheHits = 0

  const { preview } = await previewSelection({
    roots: valid,
    rules: input.rules,
    signal: input.signal,
    cache,
    onCacheHit: () => {
      cacheHits++
    }
  })

  // A preview also validates the cache: whatever it did not visit is gone or skipped.
  if (cache) {
    cache.prune()
    await cache.save().catch(() => undefined)
  }

  return { preview, missing, cacheHits }
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------

function jobId(kind: JobKind, setId?: string): string {
  return `${kind}-${setId ?? 'repo'}-${randomUUID?.() ?? newId()}`
}

export function cancelJob(id: string): boolean {
  const job = active.get(id)
  if (!job) return false
  job.controller.abort()
  return true
}

export function cancelAll(): void {
  for (const job of active.values()) job.controller.abort()
}

export async function runBackup(setId: string, scheduled = false): Promise<JobResult> {
  const sets = await loadSets()
  const set = sets.find((item) => item.id === setId)
  if (!set) throw new ResticError('setNotFound', null, setId)

  const repository = await repositoryForSet(set)
  if (!repository.initialized) throw new ResticError('repositoryNotInitialized', null, '')

  const { valid, missing } = await validateRoots(set.roots)
  if (valid.length === 0) throw new ResticError('noValidRoots', null, missing.join(', '))

  // A repository inside a backup root would be copied into itself, growing the repository on
  // every run; refuse before any data is written.
  const overlap = await checkLocalOverlap(valid, repository.location)
  if (!overlap.ok) {
    throw new ResticError('repositoryInsideSource', null, overlap.root ?? '')
  }

  const id = jobId('backup', setId)
  const controller = new AbortController()
  active.set(id, { controller, kind: 'backup', setId })
  const startedAt = nowIso()

  const scanStarted = Date.now()
  let cleanup: (() => Promise<void>) | null = null
  try {
    const settings = await loadSettings()
    const cache = settings.general.useScanCache
      ? await ScanCache.load(setId, rulesFingerprint(set.rules))
      : undefined
    let cacheHits = 0

    const selection = await runSelection({
      jobId: id,
      roots: valid,
      rules: set.rules,
      signal: controller.signal,
      // Byte totals drive the progress bar, so they must be real for a backup run.
      collectSizes: true,
      cache,
      onCacheHit: () => {
        cacheHits++
      },
      onProgress: (scanned, matched, bytes, currentPath) => {
        events.onProgress({
          setName: set.name,
          progress: {
            jobId: id,
            kind: 'backup',
            setId,
            phase: 'scan',
            percent: 0,
            filesDone: matched,
            totalFiles: 0,
            bytesDone: bytes,
            totalBytes: 0,
            secondsElapsed: (Date.now() - scanStarted) / 1000,
            secondsRemaining: 0,
            currentFiles: currentPath ? [currentPath] : [],
            errorCount: 0,
            scanned,
            cacheHits
          }
        })
      }
    })
    cleanup = selection.cleanup

    if (cache) {
      cache.prune()
      await cache.save().catch(() => undefined)
    }

    // Only a run that clearly cannot fit is refused; deduplication usually shrinks it a lot.
    const space = await checkSpace(repository.location, selection.preview.bytes)
    if (!space.ok && space.availableBytes !== null) {
      throw new ResticError(
        'notEnoughSpace',
        null,
        `${space.requiredBytes}:${space.availableBytes}`
      )
    }

    const passwordFile = await PasswordFile.create(await requirePassword(repository.id))
    try {
      const env = buildResticEnv({
        repositoryLocation: repository.location,
        passwordFile: passwordFile.file,
        cacheDir: getCacheDir()
      })
      const args = backupArgs({
        location: repository.location,
        set,
        manifestFile: selection.manifestFile,
        host: hostName()
      })
      // A short backup can finish before restic emits a single status record, so the UI is
      // told when the transfer has started and gets a synthetic one-second tick to stay alive.
      events.onProgress({
        setName: set.name,
        progress: {
          jobId: id,
          kind: 'backup',
          setId,
          phase: 'transfer',
          percent: 0,
          filesDone: 0,
          totalFiles: selection.preview.files,
          bytesDone: 0,
          totalBytes: selection.preview.bytes,
          secondsElapsed: (Date.now() - scanStarted) / 1000,
          secondsRemaining: 0,
          currentFiles: [],
          errorCount: 0
        }
      })
      const heartbeat = setInterval(() => {
        events.onProgress({
          setName: set.name,
          progress: {
            jobId: id,
            kind: 'backup',
            setId,
            phase: 'transfer',
            percent: 0,
            filesDone: 0,
            totalFiles: selection.preview.files,
            bytesDone: 0,
            totalBytes: selection.preview.bytes,
            secondsElapsed: (Date.now() - scanStarted) / 1000,
            secondsRemaining: 0,
            currentFiles: [],
            errorCount: 0
          }
        })
      }, 1000)
      let raw
      try {
        raw = await runRestic({
          jobId: id,
          label: `backup ${set.name}`,
          args,
          binary: resticPath(),
          env,
          logDir: getLogDir(),
          kind: 'backup',
          setId,
          signal: controller.signal,
          onProgress: (progress) => events.onProgress({ setName: set.name, progress })
        })
      } finally {
        clearInterval(heartbeat)
      }
      const result = toJobResult(id, 'backup', raw, startedAt)
      result.setName = set.name
      if (result.status === 'done' && raw.snapshotId) {
        result.snapshotId = raw.snapshotId
      }
      await recordResult(set, result, raw, scheduled)
      events.onFinished(result)
      return result
    } finally {
      await passwordFile.dispose()
    }
  } finally {
    active.delete(id)
    if (cleanup) await cleanup()
  }
}

/**
 * Passwords must be readable by a scheduled run, which has no unlocked keyring, so the
 * stored password is mirrored into a 0600 file whenever one is available.
 */
async function requirePassword(repositoryId?: string): Promise<string> {
  const id = repositoryId ?? (await requireRepository()).id
  const password = await loadPasswordWithFallback(id)
  if (!password) throw new ResticError('passwordUnavailable', null, '')
  return password
}

function isErrorLine(line: string): boolean {
  return /error|fatal|cannot|denied|permission/i.test(line)
}

/** Prefer restic's own error counter; fall back to counting the lines we kept. */
function summaryErrorCount(result: JobResult, raw: ResticRawResult): number {
  const parse = (value: unknown): number | null => {
    const number = Number(value)
    return Number.isFinite(number) ? number : null
  }
  if (result.errorLines.length > 0) {
    const fromSummary = parse((raw.summary as Record<string, unknown> | null)?.error_count)
    if (fromSummary !== null) return fromSummary
  }
  return result.errorLines.length + raw.stderrLines.filter(isErrorLine).length
}

async function recordResult(
  set: BackupSet,
  result: JobResult,
  raw: ResticRawResult,
  scheduled = false
): Promise<void> {
  const settings = await loadSettings()
  const sets = await loadSets()
  const index = sets.findIndex((item) => item.id === set.id)
  if (index !== -1) {
    const next = [...sets]
    next[index] = {
      ...next[index],
      lastRunAt: result.finishedAt,
      lastSnapshotId:
        result.status === 'done' && raw.snapshotId ? raw.snapshotId : next[index].lastSnapshotId
    }
    await saveSets(next)
  }

  const entry: HistoryEntry = {
    id: result.jobId,
    kind: result.kind,
    setId: set.id,
    setName: set.name,
    status: result.status,
    startedAt: result.startedAt,
    finishedAt: result.finishedAt,
    filesProcessed: result.summary?.totalFilesProcessed ?? 0,
    bytesProcessed: result.summary?.totalBytesProcessed ?? 0,
    dataAdded: result.summary?.dataAdded ?? 0,
    message: result.message,
    errorCount: summaryErrorCount(result, raw),
    errors: [...result.errorLines, ...raw.stderrLines.filter(isErrorLine)].slice(0, 20),
    ...(scheduled ? { scheduled: true } : {})
  }
  await appendHistory(entry, settings.general.historyLimit)
}

export async function listHistory(): Promise<HistoryEntry[]> {
  return loadHistory()
}

// ---------------------------------------------------------------------------
// Snapshots, restore, health
// ---------------------------------------------------------------------------

export async function listSnapshots(setId?: string, repositoryId?: string): Promise<Snapshot[]> {
  const sets = await loadSets()
  const set = setId ? sets.find((item) => item.id === setId) : undefined
  // A set always reads from its own repository, so the snapshots page can filter by set
  // without the user having to switch repositories first.
  const repository = await requireRepository(repositoryId ?? set?.repoId ?? undefined)
  const tags = setId ? (set?.tags ?? [setTag(setId)]) : undefined
  const { data } = await withPasswordFor(repository, (env) =>
    runResticJson<unknown>(
      { binary: resticPath(), env, logDir: getLogDir() },
      snapshotsArgs(repository.location, tags)
    )
  )
  return parseSnapshots(data)
}

export async function forgetSnapshots(
  snapshotIds: string[],
  repositoryId?: string
): Promise<{ removed: string[] }> {
  const repository = await requireRepository(repositoryId)
  if (snapshotIds.length === 0) return { removed: [] }
  const passwordFile = await PasswordFile.create(await requirePassword(repository.id))
  try {
    const env = buildResticEnv({
      repositoryLocation: repository.location,
      passwordFile: passwordFile.file,
      cacheDir: getCacheDir()
    })
    // forgetArgs with explicit ids: no retention policy, keep the prune.
    const args = forgetArgs(repository.location, snapshotIds)
    const { data } = await runResticJsonLines<ForgetGroup>(
      { binary: resticPath(), env, logDir: getLogDir() },
      args
    )
    const removed: string[] = []
    for (const group of Array.isArray(data) ? data : []) {
      for (const snapshot of group.remove ?? []) {
        removed.push(snapshot.short_id ?? (snapshot.id ?? '').slice(0, 8))
      }
    }
    return { removed: removed.filter(Boolean) }
  } finally {
    await passwordFile.dispose()
  }
}

export async function listSnapshotNodes(
  snapshotId: string,
  path?: string,
  repositoryId?: string
): Promise<SnapshotNode[]> {
  const repository = await requireRepository(repositoryId)
  const { data } = await withPasswordFor(repository, (env) =>
    runResticJsonLines<unknown>(
      { binary: resticPath(), env, logDir: getLogDir() },
      lsArgs(repository.location, snapshotId, path)
    )
  )
  return parseLsNodes(data)
}

export async function restoreSnapshot(input: {
  snapshotId: string
  repositoryId?: string
  target: string
  includes: string[]
  excludes: string[]
  overwrite: OverwritePolicy
  dryRun: boolean
  /** move the files that would be overwritten into .savr-replaced/ first */
  keepReplaced?: boolean
}): Promise<JobResult> {
  const repository = await requireRepository(input.repositoryId)
  const id = jobId('restore')
  const controller = new AbortController()
  active.set(id, { controller, kind: 'restore' })
  const startedAt = nowIso()

  try {
    const passwordFile = await PasswordFile.create(await requirePassword(repository.id))
    try {
      const env = buildResticEnv({
        repositoryLocation: repository.location,
        passwordFile: passwordFile.file,
        cacheDir: getCacheDir()
      })

      // Move the files aside before restic writes over them. A dry run never touches disk.
      if (input.keepReplaced && !input.dryRun) {
        // With no explicit selection the whole snapshot is restored, so every file it
        // contains is at risk of being overwritten.
        const atRisk =
          input.includes.length > 0
            ? input.includes
            : (await listSnapshotNodes(input.snapshotId, undefined, repository.id))
                .filter((node) => node.type === 'file')
                .map((node) => node.path)
        await keepReplacedFiles(input.target, atRisk)
      }

      const raw = await runRestic({
        jobId: id,
        label: 'restore',
        args: restoreArgs({
          location: repository.location,
          snapshotId: input.snapshotId,
          target: input.target,
          includes: input.includes,
          excludes: input.excludes,
          overwrite: input.overwrite,
          dryRun: input.dryRun
        }),
        binary: resticPath(),
        env,
        logDir: getLogDir(),
        kind: 'restore',
        signal: controller.signal,
        onProgress: (progress) => events.onProgress({ progress: { ...progress, phase: 'restore' } })
      })
      const result = toJobResult(id, 'restore', raw, startedAt)
      events.onFinished(result)
      return result
    } finally {
      await passwordFile.dispose()
    }
  } finally {
    active.delete(id)
  }
}

/** How many existing files a restore would move aside, for the confirmation text. */
export async function replacedFileSummary(input: {
  snapshotId: string
  repositoryId?: string
  target: string
  includes: string[]
}): Promise<{ files: number; bytes: number }> {
  let paths = input.includes
  if (paths.length === 0) {
    const nodes = await listSnapshotNodes(input.snapshotId, undefined, input.repositoryId)
    paths = nodes.filter((node) => node.type === 'file').map((node) => node.path)
  }
  return measureReplacedFiles(input.target, paths)
}

export async function checkRepository(
  readDataSubset: string | null,
  repositoryId?: string
): Promise<HealthReport> {
  const repository = await requireRepository(repositoryId)
  const id = jobId('check')
  const controller = new AbortController()
  active.set(id, { controller, kind: 'check' })
  try {
    const passwordFile = await PasswordFile.create(await requirePassword(repository.id))
    try {
      const env = buildResticEnv({
        repositoryLocation: repository.location,
        passwordFile: passwordFile.file,
        cacheDir: getCacheDir()
      })
      const raw = await runRestic({
        jobId: id,
        label: 'check',
        args: checkArgs(repository.location, readDataSubset),
        binary: resticPath(),
        env,
        logDir: getLogDir(),
        kind: 'check',
        signal: controller.signal,
        onProgress: (progress) => events.onProgress({ progress })
      })
      // `check` reports problems on stderr and via its exit code, not on stdout.
      const report = parseHealth(
        { exitCode: raw.exitCode, stderrLines: raw.stderrLines, stdout: '' },
        readDataSubset
      )
      if (raw.status === 'cancelled') {
        report.ok = false
        report.errors = ['cancelled']
      }
      await saveMaintenanceCheck(repository.id, report).catch(() => undefined)
      return report
    } finally {
      await passwordFile.dispose()
    }
  } finally {
    active.delete(id)
  }
}

function errorText(error: unknown): string {
  if (error instanceof ResticError) {
    return error.detail ? `${error.code}: ${error.detail}` : error.code
  }
  return error instanceof Error ? error.message : String(error)
}

function failedHealthReport(subset: string | null, error: unknown): HealthReport {
  return {
    checkedAt: nowIso(),
    ok: false,
    readDataSubset: subset,
    errors: [errorText(error)],
    suggestion: null
  }
}

function failedDrillReport(error: unknown): RestoreDrillReport {
  const timestamp = nowIso()
  return {
    startedAt: timestamp,
    finishedAt: timestamp,
    ok: false,
    snapshotId: null,
    snapshotShortId: null,
    snapshotTime: null,
    files: [],
    filesChecked: 0,
    bytesChecked: 0,
    errors: [errorText(error)],
    durationMs: 0
  }
}

/**
 * Restore a small sample from the newest snapshot into a temporary directory and verify the
 * restored files. This exercises the real restore path without touching the user's files.
 */
export async function runRestoreDrill(repositoryId?: string): Promise<RestoreDrillReport> {
  const repository = await requireRepository(repositoryId)
  if (!repository.initialized) throw new ResticError('repositoryNotInitialized', null, '')

  const startedAt = nowIso()
  const startedMs = Date.now()
  const snapshots = await listSnapshots(undefined, repository.id)
  const snapshot = snapshots[0]
  if (!snapshot) throw new ResticError('drillNoSnapshots', null, '')

  const nodes = await listSnapshotNodes(snapshot.id, undefined, repository.id)
  const selection = selectDrillSample(nodes, snapshot.paths, {
    seed: `${snapshot.id}:${startedAt.slice(0, 10)}`
  })
  if (!selection) {
    throw new ResticError('drillNoFiles', null, snapshot.shortId)
  }

  const target = await fsp.mkdtemp(join(tmpdir(), 'savr-drill-'))
  const id = jobId('restore')
  const controller = new AbortController()
  active.set(id, { controller, kind: 'restore' })
  try {
    const raw = await withPasswordFor(repository, (env) =>
      runRestic({
        jobId: id,
        label: `restore drill ${snapshot.shortId}`,
        args: restoreArgs({
          location: repository.location,
          snapshotId: `${snapshot.id}:${selection.base}`,
          target,
          includes: selection.files.map(
            (file) => `/${file.path.slice(selection.base.length).replace(/^\/+/, '')}`
          ),
          excludes: [],
          overwrite: 'always',
          dryRun: false
        }),
        binary: resticPath(),
        env,
        logDir: getLogDir(),
        kind: 'restore',
        signal: controller.signal
      })
    )

    const errors: string[] = []
    if (raw.status !== 'done') {
      errors.push(raw.status === 'cancelled' ? 'cancelled' : describeExit(raw.exitCode))
    }
    errors.push(...raw.errorLines.filter(Boolean))
    errors.push(...raw.stderrLines.filter(isErrorLine))

    let filesChecked = 0
    let bytesChecked = 0
    if (raw.status === 'done') {
      for (const file of selection.files) {
        const relative = file.path.slice(selection.base.length).replace(/^\/+/, '')
        try {
          const info = await fsp.stat(join(target, relative))
          if (!info.isFile()) {
            errors.push(`not a regular file after restore: ${file.path}`)
            continue
          }
          if (info.size !== file.size) {
            errors.push(`size mismatch after restore: ${file.path} (${info.size} != ${file.size})`)
            continue
          }
          filesChecked++
          bytesChecked += info.size
        } catch {
          errors.push(`missing after restore: ${file.path}`)
        }
      }
    }

    const report: RestoreDrillReport = {
      startedAt,
      finishedAt: nowIso(),
      ok: raw.status === 'done' && filesChecked === selection.files.length && errors.length === 0,
      snapshotId: snapshot.id,
      snapshotShortId: snapshot.shortId,
      snapshotTime: snapshot.time,
      files: selection.files,
      filesChecked,
      bytesChecked,
      errors: [...new Set(errors)].slice(0, 20),
      durationMs: Date.now() - startedMs
    }
    await saveMaintenanceDrill(repository.id, report).catch(() => undefined)
    return report
  } finally {
    active.delete(id)
    await fsp.rm(target, { recursive: true, force: true }).catch(() => undefined)
  }
}

export async function applyRetention(
  setId: string,
  dryRun: boolean
): Promise<{ removed: string[] }> {
  const sets = await loadSets()
  const set = sets.find((item) => item.id === setId)
  if (!set) throw new ResticError('setNotFound', null, setId)
  const repository = await repositoryForSet(set)

  const id = jobId('forget', setId)
  const controller = new AbortController()
  active.set(id, { controller, kind: 'forget', setId })
  try {
    const passwordFile = await PasswordFile.create(await requirePassword(repository.id))
    try {
      const env = buildResticEnv({
        repositoryLocation: repository.location,
        passwordFile: passwordFile.file,
        cacheDir: getCacheDir()
      })
      const args = forgetArgs(repository.location, [], set.retention, set.tags)
      if (dryRun) args.splice(args.indexOf('forget') + 1, 0, '--dry-run')
      const { data } = await runResticJsonLines<ForgetGroup>(
        { binary: resticPath(), env, logDir: getLogDir() },
        args
      )
      const removed: string[] = []
      for (const group of Array.isArray(data) ? data : []) {
        for (const snapshot of group.remove ?? []) {
          if (snapshot.short_id) removed.push(snapshot.short_id)
          else if (snapshot.id) removed.push(snapshot.id.slice(0, 8))
        }
      }
      return { removed }
    } finally {
      await passwordFile.dispose()
    }
  } finally {
    active.delete(id)
  }
}

async function maintenanceTimerState(repositoryId: string): Promise<ScheduleState> {
  const supported = await schedulingAvailable()
  if (!supported) return { installed: false, active: false, nextRun: null, supported: false }
  const status = await timerStatus(maintenanceUnitName(repositoryId))
  return {
    installed: status.installed,
    active: status.active,
    nextRun: status.nextRun,
    supported: true,
    ...(status.detail ? { detail: status.detail } : {})
  }
}

export async function getMaintenanceState(repositoryId?: string): Promise<MaintenanceState> {
  const repository = await requireRepository(repositoryId)
  const [stored, timer] = await Promise.all([
    loadMaintenance(repository.id),
    maintenanceTimerState(repository.id)
  ])
  return {
    config: stored.config,
    timer,
    lastRun: stored.lastRun,
    lastCheck: stored.lastCheck,
    lastDrill: stored.lastDrill
  }
}

export async function updateMaintenanceConfig(
  repositoryId: string | undefined,
  input: Partial<MaintenanceConfig>
): Promise<MaintenanceState> {
  const repository = await requireRepository(repositoryId)
  const config: MaintenanceConfig = {
    schedule: { ...DEFAULT_SCHEDULE, ...(input.schedule ?? {}) },
    check: input.check === true,
    drill: input.drill === true,
    retention: input.retention === true,
    readDataSubset: input.check === true && input.readDataSubset === '5%' ? '5%' : null
  }
  const selected = [config.check, config.drill, config.retention].filter(Boolean).length
  if (config.schedule.kind !== 'off') {
    if (selected === 0) throw new ResticError('maintenanceTasksRequired', null, '')
    const calendar = calendarFor(config.schedule)
    if (!calendar.ok) throw new ResticError(calendar.error, null, '')
    if (!(await schedulingAvailable())) throw new ResticError('scheduleUnsupported', null, '')
  }

  await saveStoredMaintenanceConfig(repository.id, config)
  if (config.schedule.kind === 'off') {
    await removeTimer(maintenanceUnitName(repository.id)).catch(() => undefined)
    return getMaintenanceState(repository.id)
  }

  const calendar = calendarFor(config.schedule)
  if (!calendar.ok) throw new ResticError(calendar.error, null, '')
  const result = await applyMaintenanceTimer({
    unit: maintenanceUnitName(repository.id),
    executable: scheduleExecutable(),
    repositoryId: repository.id,
    calendar: calendar.value
  })
  if (!result.ok) {
    throw new ResticError(result.error ?? 'scheduleEnableFailed', null, result.detail ?? '')
  }
  return getMaintenanceState(repository.id)
}

async function runMaintenanceTasks(
  repository: RepositoryConfig,
  config: MaintenanceConfig,
  scheduled: boolean
): Promise<MaintenanceRun> {
  const selected = [config.check, config.drill, config.retention].filter(Boolean).length
  if (selected === 0) throw new ResticError('maintenanceTasksRequired', null, '')

  const id = newId()
  const startedAt = nowIso()
  let check: HealthReport | null = null
  let drill: RestoreDrillReport | null = null
  let retention: RetentionRunResult | null = null
  const skipped: MaintenanceTask[] = []

  if (config.check) {
    try {
      check = await checkRepository(config.readDataSubset, repository.id)
    } catch (error) {
      check = failedHealthReport(config.readDataSubset, error)
      await saveMaintenanceCheck(repository.id, check).catch(() => undefined)
    }
  }

  if (config.drill) {
    try {
      drill = await runRestoreDrill(repository.id)
    } catch (error) {
      drill = failedDrillReport(error)
      await saveMaintenanceDrill(repository.id, drill).catch(() => undefined)
    }
  }

  const priorTasksOk = (!check || check.ok) && (!drill || drill.ok)
  if (config.retention) {
    if (!priorTasksOk) {
      skipped.push('retention')
    } else {
      const sets = await loadSets()
      const targets: BackupSet[] = []
      for (const set of sets) {
        const setRepository = await repositoryForSet(set)
        if (setRepository.id === repository.id) targets.push(set)
      }
      const errors: string[] = []
      let removed = 0
      for (const set of targets) {
        try {
          const result = await applyRetention(set.id, false)
          removed += result.removed.length
        } catch (error) {
          errors.push(`${set.name}: ${errorText(error)}`)
        }
      }
      retention = { ok: errors.length === 0, sets: targets.length, removed, errors }
    }
  }

  const failures: string[] = []
  if (check && !check.ok) failures.push(check.errors[0] ?? 'healthFailed')
  if (drill && !drill.ok) failures.push(drill.errors[0] ?? 'drillFailed')
  if (retention && !retention.ok) failures.push(retention.errors[0] ?? 'retentionFailed')
  const ok = failures.length === 0

  const run: MaintenanceRun = {
    id,
    repositoryId: repository.id,
    startedAt,
    finishedAt: nowIso(),
    scheduled,
    ok,
    message: ok ? 'ok' : failures[0],
    check,
    drill,
    retention,
    skipped
  }
  await saveMaintenanceRun(repository.id, run)
  return run
}

export async function runMaintenanceNow(repositoryId?: string): Promise<MaintenanceState> {
  const repository = await requireRepository(repositoryId)
  const stored = await loadMaintenance(repository.id)
  await runMaintenanceTasks(repository, stored.config, false)
  return getMaintenanceState(repository.id)
}

export async function runScheduledMaintenance(repositoryId: string): Promise<MaintenanceRun> {
  const repository = await requireRepository(repositoryId)
  const stored = await loadMaintenance(repository.id)
  return runMaintenanceTasks(repository, stored.config, true)
}

// ---------------------------------------------------------------------------
// Run details, diff, mirror, scheduling and import
// ---------------------------------------------------------------------------

/** Everything needed to explain one past run without opening a terminal. */
export async function runDetails(jobId: string): Promise<RunDetails> {
  const history = await loadHistory()
  const entry = history.find((item) => item.id === jobId)
  if (!entry) throw new ResticError('runNotFound', null, jobId)

  const logFile = logFileFor(jobId)
  let logErrors: string[] = []
  let logExists: boolean
  try {
    const raw = await fsp.readFile(logFile, 'utf8')
    logExists = true
    logErrors = raw
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && isErrorLine(line) && !line.startsWith('#'))
      .slice(0, 100)
  } catch {
    logExists = false
  }

  return {
    entry,
    logFile,
    logExists,
    logErrors,
    partial: entry.status === 'failed' || entry.errorCount > 0
  }
}

/** Compare two snapshots; the caller passes short or full ids. */
export async function diffSnapshots(
  from: string,
  to: string,
  repositoryId?: string
): Promise<DiffResult> {
  const repository = await requireRepository(repositoryId)
  const { data } = await withPassword((env) =>
    runResticJson<unknown>(
      { binary: resticPath(), env, logDir: getLogDir() },
      diffArgs(repository.location, from, to)
    )
  )
  const parsed = parseDiff(data)
  return {
    from,
    to,
    filesNew: parsed.stats.filesNew,
    filesRemoved: parsed.stats.filesRemoved,
    filesChanged: parsed.stats.filesChanged,
    dirsNew: parsed.stats.dirsNew,
    dirsRemoved: parsed.stats.dirsRemoved,
    entries: parsed.entries.map((entry) => ({
      path: entry.path,
      modifier: diffModifier(entry.modifier)
    }))
  }
}

/** Per-set health, derived from the history so the UI can badge each set. */
export async function setStatuses(): Promise<
  Record<string, { lastSuccessAt: string | null; stale: boolean; lastStatus: string | null }>
> {
  const history = await loadHistory()
  const sets = await loadSets()
  const out: Record<
    string,
    { lastSuccessAt: string | null; stale: boolean; lastStatus: string | null }
  > = {}
  for (const set of sets) {
    const own = history.filter((entry) => entry.setId === set.id)
    const success = own.find((entry) => entry.status === 'done')?.finishedAt ?? null
    out[set.id] = {
      lastSuccessAt: success,
      stale: staleness(success).stale,
      lastStatus: own[0]?.status ?? null
    }
  }
  return out
}

// -- mirror -----------------------------------------------------------------

export async function configureMirror(input: {
  location: string
  password: string
  remember: boolean
}): Promise<MirrorConfig> {
  const location = input.location.trim()
  if (!location) throw new ResticError('repositoryLocationRequired', null, '')

  const repository = await requireRepository()
  // A mirror inside the primary repository (or the other way round) would nest the two.
  const overlap = await checkLocalOverlap([repository.location], location)
  if (!overlap.ok) throw new ResticError('mirrorOverlapsRepository', null, location)

  if (input.remember) {
    await saveMirrorPassword(input.password)
    await saveMirrorPasswordFile(input.password)
  } else {
    await clearMirrorPassword()
    await clearMirrorPasswordFile()
  }

  const existing = await loadMirror()
  const mirror: MirrorConfig = {
    location,
    initialized: existing?.location === location ? existing.initialized : false,
    hasPassword: input.remember,
    lastCopyAt: existing?.lastCopyAt ?? null
  }
  await saveMirror(mirror)
  return mirror
}

export async function initializeMirror(): Promise<MirrorConfig> {
  const mirror = await loadMirror()
  if (!mirror) throw new ResticError('mirrorNotConfigured', null, '')
  const password = await loadMirrorPasswordWithFallback()
  if (!password) throw new ResticError('mirrorPasswordUnavailable', null, '')

  const passwordFile = await PasswordFile.create(password)
  try {
    const env = buildResticEnv({
      repositoryLocation: mirror.location,
      passwordFile: passwordFile.file,
      cacheDir: getCacheDir()
    })
    await runResticJson<unknown>(
      { binary: resticPath(), env, logDir: getLogDir() },
      initArgs(mirror.location)
    )
  } finally {
    await passwordFile.dispose()
  }

  const updated: MirrorConfig = {
    ...mirror,
    initialized: true,
    hasPassword: (await loadMirrorPasswordWithFallback()) !== null
  }
  await saveMirror(updated)
  return updated
}

export async function forgetMirror(): Promise<void> {
  await clearMirrorPassword()
  await clearMirrorPasswordFile()
  await saveMirror(null)
}

/** Copy every snapshot of one set into the mirror repository. */
export async function copyToMirror(setId: string): Promise<JobResult> {
  const sets = await loadSets()
  const set = sets.find((item) => item.id === setId)
  if (!set) throw new ResticError('setNotFound', null, setId)

  const repository = await repositoryForSet(set)
  const mirror = await loadMirror()
  if (!mirror) throw new ResticError('mirrorNotConfigured', null, '')
  if (!mirror.initialized) throw new ResticError('mirrorNotInitialized', null, '')

  const sourcePassword = await requirePassword(repository.id)
  const mirrorPassword = await loadMirrorPasswordWithFallback()
  if (!mirrorPassword) throw new ResticError('mirrorPasswordUnavailable', null, '')

  const id = jobId('copy', setId)
  const controller = new AbortController()
  active.set(id, { controller, kind: 'backup', setId })
  const startedAt = nowIso()

  const sourceFile = await PasswordFile.create(sourcePassword)
  const mirrorFile = await PasswordFile.create(mirrorPassword)
  try {
    const env = buildResticEnv({
      repositoryLocation: mirror.location,
      passwordFile: mirrorFile.file,
      cacheDir: getCacheDir()
    })
    // restic reads the source repository through the same child, so its location and
    // password travel as command arguments rather than environment variables.
    const args = copyArgs({
      source: repository.location,
      destination: mirror.location,
      sourcePasswordFile: sourceFile.file,
      destinationPasswordFile: mirrorFile.file,
      tag: set.tags[0]
    })
    const raw = await runRestic({
      jobId: id,
      label: `copy ${set.name}`,
      args,
      binary: resticPath(),
      env,
      logDir: getLogDir(),
      kind: 'backup',
      setId,
      signal: controller.signal,
      onProgress: (progress) => events.onProgress({ setName: set.name, progress })
    })
    const result = toJobResult(id, 'backup', raw, startedAt)
    result.setName = set.name

    if (result.status === 'done' || result.status === 'failed') {
      const current = await loadMirror()
      if (current) await saveMirror({ ...current, lastCopyAt: result.finishedAt })
    }
    events.onFinished(result)
    return result
  } finally {
    await sourceFile.dispose()
    await mirrorFile.dispose()
    active.delete(id)
  }
}

// -- scheduling --------------------------------------------------------------

/** The executable a timer should call: the AppImage when running from one. */
function scheduleExecutable(): string {
  return process.env.APPIMAGE || process.execPath
}

export async function scheduleState(setId: string): Promise<ScheduleState> {
  const supported = await schedulingAvailable()
  if (!supported) return { installed: false, active: false, nextRun: null, supported: false }
  const status = await timerStatus(unitName(setId))
  return {
    installed: status.installed,
    active: status.active,
    nextRun: status.nextRun,
    supported: true,
    ...(status.detail ? { detail: status.detail } : {})
  }
}

export async function applySchedule(setId: string): Promise<ScheduleState> {
  const sets = await loadSets()
  const set = sets.find((item) => item.id === setId)
  if (!set) throw new ResticError('setNotFound', null, setId)

  if (set.schedule.kind === 'off') return removeSchedule(setId)

  if (!(await schedulingAvailable())) throw new ResticError('scheduleUnsupported', null, '')
  const calendar = calendarFor(set.schedule)
  if (!calendar.ok) throw new ResticError(calendar.error, null, '')

  const result = await applyTimer({
    unit: unitName(setId),
    executable: scheduleExecutable(),
    setId,
    calendar: calendar.value
  })
  if (!result.ok)
    throw new ResticError(result.error ?? 'scheduleEnableFailed', null, result.detail ?? '')
  return scheduleState(setId)
}

export async function removeSchedule(setId: string): Promise<ScheduleState> {
  await removeTimer(unitName(setId))
  return { installed: false, active: false, nextRun: null, supported: await schedulingAvailable() }
}

/** Run every set that has a schedule; used by the timer entry point. */
export async function runScheduledSet(setId: string): Promise<JobResult> {
  return runBackup(setId, true)
}

// -- import ------------------------------------------------------------------

export async function importCandidates(): Promise<ImportCandidate[]> {
  return readImportCandidates()
}

// ---------------------------------------------------------------------------
// Browsing a repository without restoring it
// ---------------------------------------------------------------------------

/** State of the read-only FUSE mount used to browse snapshots like a disk. */
export async function mountState(): Promise<MountState> {
  return mountManager.state()
}

/** Mount the repository read-only so the file manager can browse it. */
export async function mountRepository(repositoryId?: string): Promise<MountState> {
  const repository = await requireRepository(repositoryId)
  const password = await requirePassword(repository.id)
  return mountManager.mount(repository.location, password)
}

export async function unmountRepository(): Promise<MountState> {
  return mountManager.stop()
}

/** Stream one file out of a snapshot without restoring anything else. */
export async function exportFile(input: {
  snapshotId: string
  path: string
  destination: string
  repositoryId?: string
}): Promise<{ bytes: number }> {
  const repository = await requireRepository(input.repositoryId)
  const passwordFile = await PasswordFile.create(await requirePassword(repository.id))
  try {
    const env = buildResticEnv({
      repositoryLocation: repository.location,
      passwordFile: passwordFile.file,
      cacheDir: getCacheDir()
    })
    const raw = await runResticToFile({
      binary: resticPath(),
      env,
      logDir: getLogDir(),
      args: dumpArgs(repository.location, input.snapshotId, input.path),
      label: `dump ${input.path}`,
      destination: input.destination
    })
    if (raw.exitCode !== 0) {
      throw new ResticError(describeExit(raw.exitCode), raw.exitCode, raw.errorLines.join('; '))
    }
    const info = await fsp.stat(input.destination).catch(() => null)
    return { bytes: info?.size ?? 0 }
  } finally {
    await passwordFile.dispose()
  }
}

/** Called on shutdown; a FUSE mount must never outlive the app. */
export async function disposeMount(): Promise<void> {
  await mountManager.dispose()
}

export function dataPaths(): { data: string; cache: string; logs: string } {
  return { data: getDataDir(), cache: getCacheDir(), logs: getLogDir() }
}

export function logFileFor(id: string): string {
  return join(getLogDir(), `${id}.log`)
}
