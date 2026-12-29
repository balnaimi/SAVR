import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppState,
  BackupSet,
  DiffResult,
  MountState,
  ImportCandidate,
  MirrorConfig,
  RunDetails,
  ScheduleState,
  FilterRules,
  HealthReport,
  HistoryEntry,
  InterfaceMode,
  JobProgressPayload,
  JobResult,
  Language,
  MaintenanceConfig,
  MaintenanceState,
  RepositoryConfig,
  RepositoryStats,
  RestoreDrillReport,
  SelectionPreview,
  Snapshot,
  SnapshotNode,
  UpdateDownloadProgress,
  UpdateDownloadResult,
  UpdateInfo
} from '../shared/types'
import { CHANNELS, type Result } from '../shared/ipc'

export type { Result }
export type PreviewPayload = { preview: SelectionPreview; missing: string[] }

const api = {
  // app ---------------------------------------------------------------------
  getState: (): Promise<Result<AppState>> => ipcRenderer.invoke(CHANNELS.appGetState),
  setLanguage: (language: Language): Promise<Result<void>> =>
    ipcRenderer.invoke(CHANNELS.settingsSetLanguage, language),
  setInterfaceMode: (mode: InterfaceMode): Promise<Result<void>> =>
    ipcRenderer.invoke(CHANNELS.settingsSetInterfaceMode, mode),
  setGeneral: (general: Partial<AppState['settings']['general']>): Promise<Result<void>> =>
    ipcRenderer.invoke(CHANNELS.settingsSetGeneral, general),
  writeClipboard: (text: string): Promise<Result<void>> =>
    ipcRenderer.invoke(CHANNELS.clipboardWrite, text),
  checkForUpdates: (): Promise<Result<UpdateInfo>> => ipcRenderer.invoke(CHANNELS.updatesCheck),
  downloadUpdate: (): Promise<Result<UpdateDownloadResult>> =>
    ipcRenderer.invoke(CHANNELS.updatesDownload),
  cancelUpdateDownload: (): Promise<Result<void>> => ipcRenderer.invoke(CHANNELS.updatesCancel),
  installUpdate: (): Promise<Result<void>> => ipcRenderer.invoke(CHANNELS.updatesInstall),
  openExternal: (url: string): Promise<Result<void>> =>
    ipcRenderer.invoke(CHANNELS.shellOpenExternal, url),
  openPath: (path: string): Promise<Result<void>> =>
    ipcRenderer.invoke(CHANNELS.shellOpenPath, path),
  showItem: (path: string): Promise<Result<void>> =>
    ipcRenderer.invoke(CHANNELS.shellShowItem, path),

  // pickers -----------------------------------------------------------------
  pickDirectory: (): Promise<Result<string[]>> => ipcRenderer.invoke(CHANNELS.pickDirectory),
  pickFiles: (): Promise<Result<string[]>> => ipcRenderer.invoke(CHANNELS.pickFiles),

  // repository --------------------------------------------------------------
  configureRepository: (input: {
    kind: RepositoryConfig['kind']
    location: string
    password: string
    remember: boolean
    id?: string
    name?: string
  }): Promise<Result<RepositoryConfig>> => ipcRenderer.invoke(CHANNELS.repoConfigure, input),
  listRepositories: (): Promise<Result<RepositoryConfig[]>> =>
    ipcRenderer.invoke(CHANNELS.repoList),
  setActiveRepository: (id: string): Promise<Result<RepositoryConfig>> =>
    ipcRenderer.invoke(CHANNELS.repoSetActive, id),
  deleteRepository: (id: string): Promise<Result<{ repositories: RepositoryConfig[] }>> =>
    ipcRenderer.invoke(CHANNELS.repoDelete, id),
  renameRepository: (input: {
    id: string
    name: string
  }): Promise<Result<RepositoryConfig | null>> => ipcRenderer.invoke(CHANNELS.repoRename, input),
  initRepository: (repositoryId?: string): Promise<Result<{ repository: RepositoryConfig }>> =>
    ipcRenderer.invoke(CHANNELS.repoInit, repositoryId),
  repositoryStats: (): Promise<Result<RepositoryStats>> => ipcRenderer.invoke(CHANNELS.repoStats),
  unlockRepository: (): Promise<Result<void>> => ipcRenderer.invoke(CHANNELS.repoUnlock),
  forgetPassword: (repositoryId?: string): Promise<Result<RepositoryConfig | null>> =>
    ipcRenderer.invoke(CHANNELS.repoForgetPassword, repositoryId),
  keyringStatus: (): Promise<Result<{ available: boolean; backend: string }>> =>
    ipcRenderer.invoke(CHANNELS.repoKeyring),
  passwordStorage: (repositoryId?: string): Promise<Result<string>> =>
    ipcRenderer.invoke(CHANNELS.repoPasswordStorage, repositoryId),

  // backup sets -------------------------------------------------------------
  listSets: (): Promise<Result<BackupSet[]>> => ipcRenderer.invoke(CHANNELS.setsList),
  createSet: (input: {
    name: string
    roots: string[]
    rules?: FilterRules
    repoId?: string
  }): Promise<Result<BackupSet>> => ipcRenderer.invoke(CHANNELS.setsCreate, input),
  updateSet: (set: BackupSet): Promise<Result<BackupSet>> =>
    ipcRenderer.invoke(CHANNELS.setsUpdate, set),
  deleteSet: (setId: string): Promise<Result<BackupSet[]>> =>
    ipcRenderer.invoke(CHANNELS.setsDelete, setId),
  previewSet: (input: { roots: string[]; rules: FilterRules }): Promise<Result<PreviewPayload>> =>
    ipcRenderer.invoke(CHANNELS.setsPreview, input),

  // jobs --------------------------------------------------------------------
  startBackup: (setId: string): Promise<Result<JobResult>> =>
    ipcRenderer.invoke(CHANNELS.backupStart, setId),
  cancelJob: (jobId: string): Promise<Result<boolean>> =>
    ipcRenderer.invoke(CHANNELS.jobCancel, jobId),
  listHistory: (): Promise<Result<HistoryEntry[]>> => ipcRenderer.invoke(CHANNELS.historyList),

  // snapshots ---------------------------------------------------------------
  listSnapshots: (input?: { setId?: string; repositoryId?: string }): Promise<Result<Snapshot[]>> =>
    ipcRenderer.invoke(CHANNELS.snapshotsList, input),
  listSnapshotNodes: (input: {
    snapshotId: string
    path?: string
    repositoryId?: string
  }): Promise<Result<SnapshotNode[]>> => ipcRenderer.invoke(CHANNELS.snapshotsNodes, input),
  forgetSnapshots: (snapshotIds: string[]): Promise<Result<{ removed: string[] }>> =>
    ipcRenderer.invoke(CHANNELS.snapshotsForget, snapshotIds),
  diffSnapshots: (from: string, to: string, repositoryId?: string): Promise<Result<DiffResult>> =>
    ipcRenderer.invoke(CHANNELS.snapshotsDiff, { from, to, repositoryId }),
  runDetails: (jobId: string): Promise<Result<RunDetails>> =>
    ipcRenderer.invoke(CHANNELS.runDetails, jobId),
  setStatuses: (): Promise<
    Result<
      Record<string, { lastSuccessAt: string | null; stale: boolean; lastStatus: string | null }>
    >
  > => ipcRenderer.invoke(CHANNELS.setsStatuses),
  testConnection: (
    repositoryId?: string
  ): Promise<Result<{ ok: boolean; snapshots: number; version: string }>> =>
    ipcRenderer.invoke(CHANNELS.repoTest, repositoryId),
  configureMirror: (input: {
    location: string
    password: string
    remember: boolean
  }): Promise<Result<MirrorConfig>> => ipcRenderer.invoke(CHANNELS.mirrorConfigure, input),
  initMirror: (): Promise<Result<MirrorConfig>> => ipcRenderer.invoke(CHANNELS.mirrorInit),
  forgetMirror: (): Promise<Result<void>> => ipcRenderer.invoke(CHANNELS.mirrorForget),
  copyToMirror: (setId: string): Promise<Result<JobResult>> =>
    ipcRenderer.invoke(CHANNELS.mirrorCopy, setId),
  scheduleState: (setId: string): Promise<Result<ScheduleState>> =>
    ipcRenderer.invoke(CHANNELS.scheduleState, setId),
  applySchedule: (setId: string): Promise<Result<ScheduleState>> =>
    ipcRenderer.invoke(CHANNELS.scheduleApply, setId),
  removeSchedule: (setId: string): Promise<Result<ScheduleState>> =>
    ipcRenderer.invoke(CHANNELS.scheduleRemove, setId),
  importCandidates: (): Promise<Result<ImportCandidate[]>> =>
    ipcRenderer.invoke(CHANNELS.importCandidates),
  startRestore: (input: {
    snapshotId: string
    target: string
    includes: string[]
    excludes: string[]
    overwrite: 'always' | 'if-changed' | 'if-newer' | 'never'
    dryRun: boolean
    keepReplaced?: boolean
    repositoryId?: string
  }): Promise<Result<JobResult>> => ipcRenderer.invoke(CHANNELS.restoreStart, input),
  replacedFileSummary: (input: {
    snapshotId: string
    repositoryId?: string
    target: string
    includes: string[]
  }): Promise<Result<{ files: number; bytes: number }>> =>
    ipcRenderer.invoke(CHANNELS.restoreReplaced, input),
  mountState: (): Promise<Result<MountState>> => ipcRenderer.invoke(CHANNELS.mountState),
  mountRepository: (repositoryId?: string): Promise<Result<MountState>> =>
    ipcRenderer.invoke(CHANNELS.mountOpen, repositoryId),
  unmountRepository: (): Promise<Result<MountState>> => ipcRenderer.invoke(CHANNELS.mountClose),
  revealMount: (): Promise<Result<string>> => ipcRenderer.invoke(CHANNELS.mountReveal),
  pickExportTarget: (): Promise<Result<string | null>> =>
    ipcRenderer.invoke(CHANNELS.browsePickTarget),
  exportFile: (input: {
    snapshotId: string
    path: string
    destination: string
    repositoryId?: string
  }): Promise<Result<{ bytes: number }>> => ipcRenderer.invoke(CHANNELS.exportFile, input),
  applyRetention: (input: {
    setId: string
    dryRun: boolean
  }): Promise<Result<{ removed: string[] }>> => ipcRenderer.invoke(CHANNELS.retentionApply, input),

  // health ------------------------------------------------------------------
  checkHealth: (subset: string | null, repositoryId?: string): Promise<Result<HealthReport>> =>
    ipcRenderer.invoke(CHANNELS.healthCheck, { subset, repositoryId }),
  runRestoreDrill: (repositoryId?: string): Promise<Result<RestoreDrillReport>> =>
    ipcRenderer.invoke(CHANNELS.drillRun, repositoryId),
  maintenanceState: (repositoryId?: string): Promise<Result<MaintenanceState>> =>
    ipcRenderer.invoke(CHANNELS.maintenanceState, repositoryId),
  saveMaintenance: (input: {
    repositoryId?: string
    config: MaintenanceConfig
  }): Promise<Result<MaintenanceState>> => ipcRenderer.invoke(CHANNELS.maintenanceSave, input),
  runMaintenance: (repositoryId?: string): Promise<Result<MaintenanceState>> =>
    ipcRenderer.invoke(CHANNELS.maintenanceRun, repositoryId),
  dataPaths: (): Promise<Result<{ data: string; cache: string; logs: string }>> =>
    ipcRenderer.invoke(CHANNELS.dataPaths),
  logFile: (jobId: string): Promise<Result<string>> => ipcRenderer.invoke(CHANNELS.logFile, jobId),

  // events ------------------------------------------------------------------
  onProgress: (listener: (payload: JobProgressPayload) => void): (() => void) =>
    subscribe(CHANNELS.jobProgress, listener),
  onFinished: (listener: (result: JobResult) => void): (() => void) =>
    subscribe(CHANNELS.jobFinished, listener),
  onUpdateProgress: (listener: (progress: UpdateDownloadProgress) => void): (() => void) =>
    subscribe(CHANNELS.updatesProgress, listener)
}

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: unknown, payload: T): void => listener(payload)
  ipcRenderer.on(channel, wrapped)
  return () => {
    ipcRenderer.removeListener(channel, wrapped)
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
