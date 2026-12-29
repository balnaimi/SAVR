export type Language = 'ar' | 'en'

export type ThemePreference = 'system' | 'light' | 'dark'

export type InterfaceMode = 'simple' | 'advanced'

// ---------------------------------------------------------------------------
// Repository
// ---------------------------------------------------------------------------

export type RepositoryKind = 'local' | 'sftp' | 'rest'

export interface RepositoryConfig {
  /** stable id, referenced by backup sets so a set always targets its own repository */
  id: string
  /** display name shown in the switcher */
  name: string
  kind: RepositoryKind
  /** restic repository location, e.g. /mnt/backup/savr or sftp:user@host:/srv/repo */
  location: string
  /** false until the repository has been created with `restic init` */
  initialized: boolean
  /** true when the password is stored encrypted in the OS keyring */
  hasPassword: boolean
}

// ---------------------------------------------------------------------------
// Backup sets
// ---------------------------------------------------------------------------

export type FileCategory =
  'images' | 'videos' | 'audio' | 'documents' | 'archives' | 'code' | 'other'

export const FILE_CATEGORIES: FileCategory[] = [
  'images',
  'videos',
  'audio',
  'documents',
  'archives',
  'code',
  'other'
]

export type SelectionMode = 'all' | 'categories'

export interface FilterRules {
  /** all = back up every file under the roots; categories = back up only selected types */
  mode: SelectionMode
  /** categories enabled when mode === 'categories' */
  categories: FileCategory[]
  /** extra extensions to include, lowercase without the leading dot (e.g. "raf") */
  extensions: string[]
  /** extensions to always skip, wins over categories and extensions */
  excludedExtensions: string[]
  /** directory names to skip anywhere in the tree (e.g. "node_modules") */
  excludeDirs: string[]
  /** skip files larger than this many bytes */
  maxFileSize: number | null
  /** skip files smaller than this many bytes */
  minFileSize: number | null
  /** skip files modified more than this many days ago */
  modifiedWithinDays: number | null
  /** skip files and folders whose name starts with a dot */
  excludeHidden: boolean
  /**
   * Classify files by their content (signature/magic bytes) when the extension is unknown or
   * missing, so an image saved without an extension still counts as an image.
   */
  detectByContent: boolean
  /** skip symbolic links instead of storing them as links */
  excludeSymlinks: boolean
  /** do not cross filesystem boundaries */
  oneFileSystem: boolean
  /** restic --exclude-caches */
  excludeCaches: boolean
}

export interface RetentionPolicy {
  keepLast: number
  keepDaily: number
  keepWeekly: number
  keepMonthly: number
}

export type ScheduleKind = 'off' | 'hourly' | 'daily' | 'weekly' | 'custom'

export interface ScheduleSpec {
  kind: ScheduleKind
  /** 0-23, used by daily and weekly */
  hour?: number
  /** 0-59 */
  minute?: number
  weekday?: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun'
  /** systemd OnCalendar expression for kind "custom" */
  custom?: string
}

export const DEFAULT_SCHEDULE: ScheduleSpec = { kind: 'off', hour: 3, minute: 0, weekday: 'Mon' }

export interface ScheduleState {
  /** systemd timer installed for this set */
  installed: boolean
  active: boolean
  nextRun: string | null
  /** false when the host cannot run user timers */
  supported: boolean
  detail?: string
}

export interface BackupSet {
  id: string
  name: string
  /** repository this set writes to; empty means "the only repository" */
  repoId: string
  roots: string[]
  rules: FilterRules
  tags: string[]
  /** restic --group-by value; fixes which parent snapshot is used for change detection */
  groupBy: string
  /** restic --compression value; empty means repository default */
  compression: string
  retention: RetentionPolicy
  schedule: ScheduleSpec
  createdAt: string
  lastRunAt: string | null
  lastSnapshotId: string | null
}

export const DEFAULT_RETENTION: RetentionPolicy = {
  keepLast: 5,
  keepDaily: 7,
  keepWeekly: 4,
  keepMonthly: 6
}

export const DEFAULT_RULES: FilterRules = {
  mode: 'categories',
  categories: ['images'],
  extensions: [],
  excludedExtensions: ['tmp', 'part', 'crdownload', 'swp'],
  excludeDirs: ['node_modules', '.git', '.cache', 'lost+found'],
  maxFileSize: null,
  minFileSize: null,
  modifiedWithinDays: null,
  excludeHidden: true,
  excludeSymlinks: false,
  oneFileSystem: true,
  excludeCaches: true,
  detectByContent: false
}

// ---------------------------------------------------------------------------
// File selection
// ---------------------------------------------------------------------------

export interface FileEntry {
  path: string
  size: number
  mtimeMs: number
  category: FileCategory
  isSymlink: boolean
}

export interface ExtensionBucket {
  extension: string
  files: number
  bytes: number
}

export interface SelectionPreview {
  files: number
  bytes: number
  directories: number
  byCategory: Record<FileCategory, { files: number; bytes: number }>
  topExtensions: ExtensionBucket[]
  excluded: {
    byExtension: number
    byDirectory: number
    bySize: number
    byAge: number
    byHidden: number
    bySymlink: number
    unreadable: number
  }
  /** files that matched only because their content was recognised */
  detectedByContent: number
  /** true when the walk stopped before finishing (cancelled) */
  partial: boolean
  durationMs: number
}

export interface SelectionProgress {
  scanned: number
  matched: number
  bytes: number
  currentPath: string
}

// ---------------------------------------------------------------------------
// Snapshots and health
// ---------------------------------------------------------------------------

export interface Snapshot {
  id: string
  shortId: string
  time: string
  hostname: string
  paths: string[]
  tags: string[]
  filesNew: number
  filesChanged: number
  filesUnmodified: number
  totalFilesProcessed: number
  totalBytesProcessed: number
  dataAdded: number
  dataAddedPacked: number
}

export interface SnapshotNode {
  name: string
  path: string
  type: 'file' | 'dir' | 'symlink' | 'other'
  size: number
  mtime: string
}

export interface RepositoryStats {
  totalSize: number
  snapshotsCount: number
}

export interface HealthReport {
  checkedAt: string
  ok: boolean
  readDataSubset: string | null
  errors: string[]
  suggestion: string | null
}

export interface RestoreDrillFile {
  path: string
  size: number
}

export interface RestoreDrillReport {
  startedAt: string
  finishedAt: string
  ok: boolean
  snapshotId: string | null
  snapshotShortId: string | null
  snapshotTime: string | null
  files: RestoreDrillFile[]
  filesChecked: number
  bytesChecked: number
  errors: string[]
  durationMs: number
}

export interface MaintenanceConfig {
  schedule: ScheduleSpec
  check: boolean
  drill: boolean
  retention: boolean
  /** optional restic `--read-data-subset` value for the scheduled check */
  readDataSubset: string | null
}

export const DEFAULT_MAINTENANCE_CONFIG: MaintenanceConfig = {
  schedule: { ...DEFAULT_SCHEDULE, kind: 'off' },
  check: true,
  drill: true,
  retention: false,
  readDataSubset: null
}

export type MaintenanceTask = 'check' | 'drill' | 'retention'

export interface RetentionRunResult {
  ok: boolean
  /** number of backup sets processed */
  sets: number
  removed: number
  errors: string[]
}

export interface MaintenanceRun {
  id: string
  repositoryId: string
  startedAt: string
  finishedAt: string
  scheduled: boolean
  ok: boolean
  message: string
  check: HealthReport | null
  drill: RestoreDrillReport | null
  retention: RetentionRunResult | null
  /** tasks that were selected but intentionally skipped after an earlier failure */
  skipped: MaintenanceTask[]
}

export interface MaintenanceState {
  config: MaintenanceConfig
  timer: ScheduleState
  lastRun: MaintenanceRun | null
  lastCheck: HealthReport | null
  lastDrill: RestoreDrillReport | null
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------

export type JobKind =
  'backup' | 'restore' | 'check' | 'forget' | 'init' | 'unlock' | 'preview' | 'copy'

export type JobStatus = 'running' | 'done' | 'failed' | 'cancelled'

export interface JobProgress {
  jobId: string
  kind: JobKind
  setId?: string
  /** which stage of the job the numbers describe */
  phase?: 'scan' | 'transfer' | 'restore'
  percent: number
  filesDone: number
  totalFiles: number
  bytesDone: number
  totalBytes: number
  secondsElapsed: number
  secondsRemaining: number
  currentFiles: string[]
  errorCount: number
  /** files inspected so far during a scan phase */
  scanned?: number
  /** directories whose listing came from the scan cache instead of disk */
  cacheHits?: number
  /** restic reports the bytes it has actually read; restored/processed volume can differ */
  totalBytesHint?: number
}

export interface BackupSummary {
  filesNew: number
  filesChanged: number
  filesUnmodified: number
  dirsNew: number
  totalFilesProcessed: number
  totalBytesProcessed: number
  dataAdded: number
  dataAddedPacked: number
}

export interface JobProgressPayload {
  progress: JobProgress
  /** display name of the backup set, when the job belongs to one */
  setName?: string
}

export interface JobResult {
  jobId: string
  kind: JobKind
  status: JobStatus
  startedAt: string
  finishedAt: string
  message: string
  exitCode: number | null
  /** restic summary, present for backup jobs */
  summary?: BackupSummary
  snapshotId?: string
  errorLines: string[]
  /** display name of the backup set, when the job belongs to one */
  setName?: string
}

export interface HistoryEntry {
  id: string
  kind: JobKind
  setId: string | null
  setName: string | null
  status: JobStatus
  startedAt: string
  finishedAt: string
  filesProcessed: number
  bytesProcessed: number
  dataAdded: number
  message: string
  /** files restic could not read during the run */
  errorCount: number
  /** first few errors, enough to explain the run without opening the log */
  errors: string[]
  /** true when this run came from a schedule rather than the UI */
  scheduled?: boolean
}

export interface RunDetails {
  entry: HistoryEntry
  logFile: string
  logExists: boolean
  /** error lines read back from the run log */
  logErrors: string[]
  partial: boolean
}

// ---------------------------------------------------------------------------
// Mounted repository
// ---------------------------------------------------------------------------

export interface MountState {
  mounted: boolean
  mountPoint: string
  /** false when the required FUSE pieces are missing on this system */
  fuseAvailable: boolean
  detail?: string
}

// ---------------------------------------------------------------------------
// Snapshots diff
// ---------------------------------------------------------------------------

export interface DiffEntry {
  path: string
  modifier: 'added' | 'removed' | 'changed' | 'typeChanged' | 'metadata'
}

export interface DiffResult {
  from: string
  to: string
  filesNew: number
  filesRemoved: number
  filesChanged: number
  dirsNew: number
  dirsRemoved: number
  entries: DiffEntry[]
}

// ---------------------------------------------------------------------------
// Mirror
// ---------------------------------------------------------------------------

export interface MirrorConfig {
  location: string
  initialized: boolean
  hasPassword: boolean
  lastCopyAt: string | null
}

export interface ImportCandidate {
  source: 'pika' | 'vorta'
  name: string
  repository: string
  paths: string[]
  /** true when the source is a borg repository, which savr cannot read */
  borg: boolean
}

// ---------------------------------------------------------------------------
// Settings and app state
// ---------------------------------------------------------------------------

export interface GeneralSettings {
  /** reuse the scan cache to skip unchanged directories during selection */
  useScanCache: boolean
  /** default overwrite policy offered on the restore page */
  defaultOverwrite: 'always' | 'if-changed' | 'if-newer' | 'never'
  /** keep at most this many history entries */
  historyLimit: number
  /** days without a successful run before the UI warns */
  staleAfterDays: number
  /** how long a headless run waits for its notification to appear */
  notificationDelayMs: number
}

export interface Settings {
  language: Language
  /** how much of the app the renderer exposes; advanced reveals every tool */
  interfaceMode: InterfaceMode
  general: GeneralSettings
}

export interface AppState {
  settings: Settings
  version: string
  /** every configured repository */
  repositories: RepositoryConfig[]
  /** repository the read-only pages (snapshots, browse, health) are looking at */
  activeRepository: RepositoryConfig | null
  activeRepositoryId: string | null
  mirror: MirrorConfig | null
  resticVersion: string
  platform: string
  /** whether user-level systemd timers can be installed here */
  schedulingAvailable: boolean
}

export interface UpdateInfo {
  currentVersion: string
  latestVersion: string
  hasUpdate: boolean
  name: string
  url: string
  sourceUrl: string
  /** direct download URL for the release's SHA-256 checksum file */
  checksumUrl: string
  /** release asset file name for the AppImage */
  assetName: string
  /** download size in bytes of the release asset, when the server reports it */
  size: number | null
}

export interface UpdateDownloadProgress {
  phase: 'download' | 'verify'
  receivedBytes: number
  totalBytes: number | null
  percent: number | null
}

export interface UpdateDownloadResult {
  version: string
  path: string
  fileName: string
  sha256: string
  verified: boolean
  /** true when the running AppImage can be replaced automatically */
  canInstall: boolean
}

export type UpdateDownloadStatus =
  'idle' | 'downloading' | 'verifying' | 'ready' | 'installing' | 'error'

export interface UpdateDownloadState {
  version: string | null
  status: UpdateDownloadStatus
  progress: UpdateDownloadProgress | null
  result: UpdateDownloadResult | null
  error: string | null
}
