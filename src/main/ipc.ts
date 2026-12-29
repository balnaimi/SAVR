import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import type {
  BackupSet,
  FilterRules,
  JobResult,
  Language,
  MaintenanceConfig,
  RepositoryConfig
} from '../shared/types'
import {
  DEFAULT_SETTINGS,
  loadHistory,
  loadSettings,
  saveSettings,
  type StoredSettings
} from './store'
import {
  cancelUpdateDownload,
  checkForUpdates,
  downloadUpdate,
  installUpdate,
  setUpdateEvents
} from './updates'
import * as service from './service'
import { ResticError } from './restic/runner'

export interface IpcResult<T> {
  ok: boolean
  data?: T
  error?: string
  /** restic-side error code, when the failure came from restic or the repository layer */
  code?: string
  detail?: string
}

function ok<T>(data: T): IpcResult<T> {
  return { ok: true, data }
}

function fail(error: unknown): IpcResult<never> {
  if (error instanceof ResticError) {
    return { ok: false, error: error.code, code: error.code, detail: error.detail }
  }
  const message = error instanceof Error ? error.message : String(error)
  return { ok: false, error: message }
}

/**
 * Register one IPC channel.
 *
 * The Electron event object is consumed by this wrapper and never forwarded: `ipcMain.handle`
 * already delivers the caller's arguments separately, so a listener is written as
 * `(arg1, arg2)` and not `(event, arg1)`. Getting that wrong silently shifts every argument by
 * one position, which is why the language switch used to write the wrong value.
 */
function handle<T>(channel: string, listener: (...args: never[]) => Promise<T> | T): void {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return ok(await listener(...(args as never[])))
    } catch (error) {
      return fail(error)
    }
  })
}

function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(channel, payload)
  }
}

function registerIpc(): void {
  // -- app -----------------------------------------------------------------
  handle('app:getState', () => service.getState())

  handle('settings:setLanguage', async (language: Language) => {
    const settings = await loadSettings()
    const next: StoredSettings = { ...settings, language: language === 'ar' ? 'ar' : 'en' }
    await saveSettings(next)
  })

  handle('settings:setInterfaceMode', async (mode: StoredSettings['interfaceMode']) => {
    const settings = await loadSettings()
    const next: StoredSettings = {
      ...settings,
      interfaceMode: mode === 'simple' ? 'simple' : 'advanced'
    }
    await saveSettings(next)
  })

  handle('settings:setGeneral', async (general: Partial<StoredSettings['general']>) => {
    const settings = await loadSettings()
    const next: StoredSettings = {
      ...settings,
      general: { ...DEFAULT_SETTINGS.general, ...settings.general, ...general }
    }
    await saveSettings(next)
  })

  handle('clipboard:write', (text: string) => {
    clipboard.writeText(text)
  })

  handle('updates:check', () => checkForUpdates())
  handle('updates:download', () => downloadUpdate())
  handle('updates:cancel', () => cancelUpdateDownload())
  handle('updates:install', () => installUpdate())

  handle('shell:openExternal', (url: string) => {
    if (typeof url === 'string' && /^https?:\/\//.test(url)) {
      void shell.openExternal(url)
    }
  })

  handle('shell:openPath', (path: string) => {
    if (typeof path === 'string' && path) void shell.openPath(path)
  })

  handle('shell:showItem', (path: string) => {
    if (typeof path === 'string' && path) shell.showItemInFolder(path)
  })

  // -- filesystem pickers --------------------------------------------------
  handle('dialog:pickDirectory', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory', 'multiSelections']
    })
    return result.canceled ? [] : result.filePaths
  })

  handle('dialog:pickFiles', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] })
    return result.canceled ? [] : result.filePaths
  })

  // -- repository ----------------------------------------------------------
  handle(
    'repo:configure',
    (input: {
      kind: RepositoryConfig['kind']
      location: string
      password: string
      remember: boolean
      id?: string
      name?: string
    }) => service.configureRepository(input)
  )

  handle('repo:list', () => service.listRepositories())

  handle('repo:setActive', (id: string) => service.setActiveRepository(id))

  handle('repo:delete', (id: string) => service.deleteRepository(id))

  handle('repo:rename', (input: { id: string; name: string }) =>
    service.renameRepository(input.id, input.name)
  )

  handle('repo:init', (repositoryId?: string) =>
    service.initializeRepository(undefined, repositoryId)
  )

  handle('repo:stats', () => service.repositoryStats())

  handle('repo:unlock', () => service.unlockRepository())

  handle('repo:forgetPassword', (repositoryId?: string) => service.forgetPassword(repositoryId))

  handle('repo:keyring', () => service.keyringStatus())

  handle('repo:passwordStorage', (repositoryId?: string) =>
    service.passwordStorageKind(repositoryId)
  )

  // -- backup sets ---------------------------------------------------------
  handle('sets:list', () => service.listSets())

  handle(
    'sets:create',
    (input: { name: string; roots: string[]; rules?: FilterRules; repoId?: string }) =>
      service.createSet(input)
  )

  handle('sets:update', (set: BackupSet) => service.updateSet(set))

  handle('sets:delete', (setId: string) => service.deleteSet(setId))

  handle('sets:preview', (input: { roots: string[]; rules: FilterRules }) =>
    service.previewSet(input)
  )

  // -- jobs ----------------------------------------------------------------
  handle('backup:start', (setId: string) => service.runBackup(setId))

  handle('job:cancel', (jobId: string) => service.cancelJob(jobId))

  handle('history:list', () => loadHistory())

  // -- snapshots -----------------------------------------------------------
  handle('snapshots:list', (input?: { setId?: string; repositoryId?: string }) =>
    service.listSnapshots(input?.setId, input?.repositoryId)
  )

  handle('snapshots:nodes', (input: { snapshotId: string; path?: string; repositoryId?: string }) =>
    service.listSnapshotNodes(input.snapshotId, input.path, input.repositoryId)
  )

  handle('snapshots:forget', (snapshotIds: string[]) => service.forgetSnapshots(snapshotIds))

  handle('snapshots:diff', (input: { from: string; to: string; repositoryId?: string }) =>
    service.diffSnapshots(input.from, input.to, input.repositoryId)
  )

  handle('run:details', (jobId: string) => service.runDetails(jobId))

  handle('sets:statuses', () => service.setStatuses())

  handle('repo:test', (repositoryId?: string) => service.testConnection(repositoryId))

  handle('mirror:configure', (input: { location: string; password: string; remember: boolean }) =>
    service.configureMirror(input)
  )

  handle('mirror:init', () => service.initializeMirror())

  handle('mirror:forget', () => service.forgetMirror())

  handle('mirror:copy', (setId: string) => service.copyToMirror(setId))

  handle('schedule:state', (setId: string) => service.scheduleState(setId))

  handle('schedule:apply', (setId: string) => service.applySchedule(setId))

  handle('schedule:remove', (setId: string) => service.removeSchedule(setId))

  handle('import:candidates', () => service.importCandidates())

  handle(
    'restore:start',
    (input: {
      snapshotId: string
      target: string
      includes: string[]
      excludes: string[]
      overwrite: 'always' | 'if-changed' | 'if-newer' | 'never'
      dryRun: boolean
      keepReplaced?: boolean
    }) => service.restoreSnapshot(input)
  )

  handle(
    'restore:replaced',
    (input: { snapshotId: string; repositoryId?: string; target: string; includes: string[] }) =>
      service.replacedFileSummary(input)
  )

  handle('mount:state', () => service.mountState())

  handle('mount:open', (repositoryId?: string) => service.mountRepository(repositoryId))

  handle('mount:close', () => service.unmountRepository())

  handle('mount:reveal', async () => {
    const state = await service.mountState()
    if (state.mounted) await shell.openPath(state.mountPoint)
    return state.mountPoint
  })

  handle('browse:pickTarget', async () => {
    const result = await dialog.showSaveDialog({ properties: ['createDirectory'] })
    return result.canceled || !result.filePath ? null : result.filePath
  })

  handle(
    'browse:exportFile',
    (input: { snapshotId: string; path: string; destination: string; repositoryId?: string }) =>
      service.exportFile(input)
  )

  handle('retention:apply', (input: { setId: string; dryRun: boolean }) =>
    service.applyRetention(input.setId, input.dryRun)
  )

  // -- health --------------------------------------------------------------
  handle('health:check', (input: { subset: string | null; repositoryId?: string } | null) =>
    service.checkRepository(input?.subset ?? null, input?.repositoryId)
  )

  handle('drill:run', (repositoryId?: string) => service.runRestoreDrill(repositoryId))

  handle('maintenance:state', (repositoryId?: string) => service.getMaintenanceState(repositoryId))

  handle('maintenance:save', (input: { repositoryId?: string; config: MaintenanceConfig }) =>
    service.updateMaintenanceConfig(input.repositoryId, input.config)
  )

  handle('maintenance:run', (repositoryId?: string) => service.runMaintenanceNow(repositoryId))

  handle('app:dataPaths', () => service.dataPaths())

  handle('app:logFile', (jobId: string) => service.logFileFor(jobId))
}

export function initBackend(): void {
  service.setServiceEvents({
    onProgress: (payload) => broadcast('job:progress', payload),
    onFinished: (result: JobResult) => broadcast('job:finished', result)
  })
  registerIpc()
  setUpdateEvents({
    onProgress: (progress) => broadcast('updates:progress', progress)
  })

  app.on('before-quit', () => {
    cancelUpdateDownload()
    service.cancelAll()
    // A FUSE mount whose process outlives the app leaves a hanging directory behind.
    void service.disposeMount()
  })
}
