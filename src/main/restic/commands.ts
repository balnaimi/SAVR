import type {
  BackupSummary,
  BackupSet,
  HealthReport,
  RepositoryStats,
  Snapshot,
  SnapshotNode
} from '../../shared/types'

/** Wait briefly for another restic operation on the same repository to release its lock. */
export const LOCK_RETRY = '30s'

// ---------------------------------------------------------------------------
// Repository
// ---------------------------------------------------------------------------

export function initArgs(location: string): string[] {
  return ['-r', location, '--json', 'init']
}

export function unlockArgs(location: string): string[] {
  return ['-r', location, '--json', 'unlock']
}

export function snapshotsArgs(location: string, tags?: string[]): string[] {
  const args = ['-r', location, '--json', 'snapshots']
  for (const tag of tags ?? []) args.push('--tag', tag)
  return args
}

export function statsArgs(location: string): string[] {
  return ['-r', location, '--json', 'stats', '--mode', 'raw-data']
}

export function checkArgs(location: string, readDataSubset?: string | null): string[] {
  const args = ['-r', location, '--json', '--retry-lock', LOCK_RETRY, 'check']
  if (readDataSubset) args.push('--read-data-subset', readDataSubset)
  return args
}

export function lsArgs(location: string, snapshotId: string, path?: string): string[] {
  const args = ['-r', location, '--json', 'ls', snapshotId]
  if (path) args.push(path)
  return args
}

export function forgetArgs(
  location: string,
  snapshotIds: string[],
  retention?: { keepLast: number; keepDaily: number; keepWeekly: number; keepMonthly: number },
  setTags?: string[],
  dryRun = false
): string[] {
  const args = ['-r', location, '--json', '--retry-lock', LOCK_RETRY, 'forget']
  if (dryRun) args.push('--dry-run')
  if (snapshotIds.length === 0 && retention) {
    if (retention.keepLast > 0) args.push('--keep-last', String(retention.keepLast))
    if (retention.keepDaily > 0) args.push('--keep-daily', String(retention.keepDaily))
    if (retention.keepWeekly > 0) args.push('--keep-weekly', String(retention.keepWeekly))
    if (retention.keepMonthly > 0) args.push('--keep-monthly', String(retention.keepMonthly))
  }
  for (const tag of setTags ?? []) args.push('--tag', tag)
  args.push('--prune')
  for (const id of snapshotIds) args.push(id)
  return args
}

// ---------------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------------

export interface BackupArgsInput {
  location: string
  set: BackupSet
  /** file containing the NUL-separated list of paths to back up */
  manifestFile: string
  host: string
}

/**
 * Build the `restic backup` argument list.
 *
 * The file selection happens in the app: the manifest holds exactly the files the user
 * saw in the preview, so the resulting snapshot matches the preview one-to-one.
 */
export function backupArgs(input: BackupArgsInput): string[] {
  const { location, set, manifestFile, host } = input
  const args = [
    '-r',
    location,
    '--json',
    'backup',
    '--files-from-raw',
    manifestFile,
    '--host',
    host
  ]

  if (set.groupBy) args.push('--group-by', set.groupBy)
  for (const tag of set.tags) args.push('--tag', tag)
  if (set.compression) args.push('--compression', set.compression)
  if (set.rules.oneFileSystem) args.push('--one-file-system')
  if (set.rules.excludeCaches) args.push('--exclude-caches')

  return args
}

/** The tag that identifies every snapshot belonging to one backup set. */
export function setTag(setId: string): string {
  return `set:${setId}`
}

// ---------------------------------------------------------------------------
// Restore
// ---------------------------------------------------------------------------

export type OverwritePolicy = 'always' | 'if-changed' | 'if-newer' | 'never'

export interface RestoreArgsInput {
  location: string
  snapshotId: string
  target: string
  /** snapshot-absolute paths to restore (empty = everything) */
  includes: string[]
  /** snapshot-absolute paths to skip */
  excludes: string[]
  overwrite: OverwritePolicy
  dryRun: boolean
}

export function restoreArgs(input: RestoreArgsInput): string[] {
  const args = [
    '-r',
    input.location,
    '--json',
    '--retry-lock',
    LOCK_RETRY,
    'restore',
    input.snapshotId,
    '--target',
    input.target,
    '--overwrite',
    input.overwrite
  ]
  for (const include of input.includes) args.push('--include', include)
  for (const exclude of input.excludes) args.push('--exclude', exclude)
  if (input.dryRun) args.push('--dry-run')
  return args
}

/**
 * `restic dump` writes the raw file to stdout and takes no `--json` flag; the caller pipes
 * stdout straight into the chosen destination file.
 */
export function dumpArgs(location: string, snapshotId: string, path: string): string[] {
  return ['-r', location, 'dump', snapshotId, path]
}

// ---------------------------------------------------------------------------
// Diff, copy and remote locations
// ---------------------------------------------------------------------------

export function diffArgs(location: string, from: string, to: string, metadata = false): string[] {
  const args = ['-r', location, '--json', 'diff', from, to]
  if (metadata) args.push('--metadata')
  return args
}

/**
 * `restic copy` moves data between two repositories without re-reading the source, so a
 * mirror only transfers what the destination is missing.
 */
export function copyArgs(input: {
  source: string
  destination: string
  sourcePasswordFile: string
  destinationPasswordFile: string
  /** only copy snapshots carrying this tag */
  tag?: string
}): string[] {
  const args = [
    '-r',
    input.destination,
    '--json',
    'copy',
    '--from-repo',
    input.source,
    '--from-password-file',
    input.sourcePasswordFile,
    '--password-file',
    input.destinationPasswordFile
  ]
  if (input.tag) args.push('--tag', input.tag)
  return args
}

/** The mirror password is looked up through its own variable so one child can hold both. */
export const MIRROR_PASSWORD_ENV = 'SAVR_MIRROR_PASSWORD_FILE'

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

interface RawSnapshot {
  id?: string
  short_id?: string
  time?: string
  hostname?: string
  paths?: string[]
  tags?: string[] | null
  summary?: {
    files_new?: number
    files_changed?: number
    files_unmodified?: number
    total_files_processed?: number
    total_bytes_processed?: number
    data_added?: number
    data_added_packed?: number
  } | null
}

export function parseSnapshots(value: unknown): Snapshot[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      const raw = item as RawSnapshot
      const summary = raw.summary ?? {}
      return {
        id: raw.id ?? '',
        shortId: raw.short_id ?? (raw.id ?? '').slice(0, 8),
        time: raw.time ?? '',
        hostname: raw.hostname ?? '',
        paths: raw.paths ?? [],
        tags: raw.tags ?? [],
        filesNew: summary.files_new ?? 0,
        filesChanged: summary.files_changed ?? 0,
        filesUnmodified: summary.files_unmodified ?? 0,
        totalFilesProcessed: summary.total_files_processed ?? 0,
        totalBytesProcessed: summary.total_bytes_processed ?? 0,
        dataAdded: summary.data_added ?? 0,
        dataAddedPacked: summary.data_added_packed ?? 0
      }
    })
    .filter((snapshot) => snapshot.id !== '')
    .sort((a, b) => b.time.localeCompare(a.time))
}

export function parseStats(value: unknown): RepositoryStats {
  const raw = (value ?? {}) as Record<string, unknown>
  return {
    totalSize: Number(raw.total_size ?? 0),
    snapshotsCount: Number(raw.snapshots_count ?? 0)
  }
}

interface RawNode {
  name?: string
  path?: string
  type?: string
  size?: number
  mtime?: string
}

export function parseLsNodes(value: unknown): SnapshotNode[] {
  if (!Array.isArray(value)) return []
  const known = new Set<SnapshotNode['type']>(['file', 'dir', 'symlink', 'other'])
  return value
    .map((item) => {
      const raw = item as RawNode
      const type: SnapshotNode['type'] =
        raw.type && known.has(raw.type as SnapshotNode['type'])
          ? (raw.type as SnapshotNode['type'])
          : 'other'
      return {
        name: raw.name ?? '',
        path: raw.path ?? '',
        type,
        size: Number(raw.size ?? 0),
        mtime: raw.mtime ?? ''
      }
    })
    .filter((node) => node.name !== '')
    .sort((a, b) => a.path.localeCompare(b.path))
}

export function parseSummary(value: Record<string, unknown> | null): BackupSummary | undefined {
  if (!value) return undefined
  return {
    filesNew: Number(value.files_new ?? 0),
    filesChanged: Number(value.files_changed ?? 0),
    filesUnmodified: Number(value.files_unmodified ?? 0),
    dirsNew: Number(value.dirs_new ?? 0),
    totalFilesProcessed: Number(value.total_files_processed ?? 0),
    totalBytesProcessed: Number(value.total_bytes_processed ?? 0),
    dataAdded: Number(value.data_added ?? 0),
    dataAddedPacked: Number(value.data_added_packed ?? 0)
  }
}

interface RawDiffLine {
  message_type?: string
  path?: string
  modifier?: string
  stats?: {
    files_new?: number
    files_removed?: number
    files_changed?: number
    dirs_new?: number
    dirs_removed?: number
  }
}

/** restic prints one JSON object per changed item followed by a statistics object. */
export function parseDiff(value: unknown): {
  entries: Array<{ path: string; modifier: string }>
  stats: {
    filesNew: number
    filesRemoved: number
    filesChanged: number
    dirsNew: number
    dirsRemoved: number
  }
} {
  const list = Array.isArray(value) ? (value as RawDiffLine[]) : []
  const entries: Array<{ path: string; modifier: string }> = []
  let stats = { filesNew: 0, filesRemoved: 0, filesChanged: 0, dirsNew: 0, dirsRemoved: 0 }

  for (const line of list) {
    if (line.message_type === 'statistics' || line.stats) {
      const source = line.stats ?? (line as unknown as { stats?: RawDiffLine['stats'] }).stats
      if (source) {
        stats = {
          filesNew: Number(source.files_new ?? 0),
          filesRemoved: Number(source.files_removed ?? 0),
          filesChanged: Number(source.files_changed ?? 0),
          dirsNew: Number(source.dirs_new ?? 0),
          dirsRemoved: Number(source.dirs_removed ?? 0)
        }
      }
      continue
    }
    if (typeof line.path === 'string') {
      entries.push({ path: line.path, modifier: line.modifier ?? 'M' })
    }
  }

  return { entries, stats }
}

/** Map restic's single-character modifiers to something the UI can style. */
export function diffModifier(
  value: string
): 'added' | 'removed' | 'changed' | 'typeChanged' | 'metadata' {
  switch (value) {
    case '+':
      return 'added'
    case '-':
      return 'removed'
    case 'T':
      return 'typeChanged'
    case 'U':
      return 'metadata'
    default:
      return 'changed'
  }
}

export function parseHealth(
  raw: { exitCode: number | null; stderrLines: string[]; stdout: string },
  subset: string | null
): HealthReport {
  const errors: string[] = []
  let suggestion: string | null = null

  for (const line of raw.stdout.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>
      if (parsed.message_type === 'error' && typeof parsed.message === 'string') {
        errors.push(parsed.message)
      }
      if (Array.isArray(parsed.broken_packs) && parsed.broken_packs.length > 0) {
        errors.push(`broken packs: ${parsed.broken_packs.length}`)
      }
      if (parsed.suggest_repair_index === true) suggestion = 'repair-index'
      if (parsed.suggest_prune === true && !suggestion) suggestion = 'prune'
    } catch {
      if (/error/i.test(trimmed)) errors.push(trimmed)
    }
  }

  for (const line of raw.stderrLines) {
    if (/error|fatal/i.test(line)) errors.push(line)
  }

  return {
    checkedAt: new Date().toISOString(),
    ok: raw.exitCode === 0 && errors.length === 0,
    readDataSubset: subset,
    errors: errors.slice(0, 20),
    suggestion
  }
}

/** Human-readable snapshot path for the restore include list. */
export function snapshotPathFor(absolutePath: string): string {
  return absolutePath.startsWith('/') ? absolutePath : `/${absolutePath}`
}
