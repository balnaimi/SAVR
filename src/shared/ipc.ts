/**
 * The IPC contract. Everything the renderer can call lives on `window.api`, and every call
 * resolves to a Result so a failed restic command never turns into an unhandled rejection
 * in the UI.
 */
export interface Result<T> {
  ok: boolean
  data?: T
  /** error code (from ResticError) or a plain message */
  error?: string
  detail?: string
}

export const CHANNELS = {
  appGetState: 'app:getState',
  settingsSetLanguage: 'settings:setLanguage',
  settingsSetInterfaceMode: 'settings:setInterfaceMode',
  settingsSetGeneral: 'settings:setGeneral',
  clipboardWrite: 'clipboard:write',
  updatesCheck: 'updates:check',
  updatesDownload: 'updates:download',
  updatesCancel: 'updates:cancel',
  updatesInstall: 'updates:install',
  shellOpenExternal: 'shell:openExternal',
  shellOpenPath: 'shell:openPath',
  shellShowItem: 'shell:showItem',
  pickDirectory: 'dialog:pickDirectory',
  pickFiles: 'dialog:pickFiles',
  repoConfigure: 'repo:configure',
  repoList: 'repo:list',
  repoSetActive: 'repo:setActive',
  repoDelete: 'repo:delete',
  repoRename: 'repo:rename',
  repoInit: 'repo:init',
  repoStats: 'repo:stats',
  repoUnlock: 'repo:unlock',
  repoForgetPassword: 'repo:forgetPassword',
  repoKeyring: 'repo:keyring',
  repoPasswordStorage: 'repo:passwordStorage',
  setsList: 'sets:list',
  setsCreate: 'sets:create',
  setsUpdate: 'sets:update',
  setsDelete: 'sets:delete',
  setsPreview: 'sets:preview',
  backupStart: 'backup:start',
  jobCancel: 'job:cancel',
  historyList: 'history:list',
  snapshotsList: 'snapshots:list',
  snapshotsNodes: 'snapshots:nodes',
  snapshotsForget: 'snapshots:forget',
  snapshotsDiff: 'snapshots:diff',
  runDetails: 'run:details',
  setsStatuses: 'sets:statuses',
  mirrorConfigure: 'mirror:configure',
  mirrorInit: 'mirror:init',
  mirrorForget: 'mirror:forget',
  mirrorCopy: 'mirror:copy',
  scheduleState: 'schedule:state',
  scheduleApply: 'schedule:apply',
  scheduleRemove: 'schedule:remove',
  importCandidates: 'import:candidates',
  repoTest: 'repo:test',
  restoreStart: 'restore:start',
  restoreReplaced: 'restore:replaced',
  mountState: 'mount:state',
  mountOpen: 'mount:open',
  mountClose: 'mount:close',
  mountReveal: 'mount:reveal',
  exportFile: 'browse:exportFile',
  browsePickTarget: 'browse:pickTarget',
  retentionApply: 'retention:apply',
  healthCheck: 'health:check',
  drillRun: 'drill:run',
  maintenanceState: 'maintenance:state',
  maintenanceSave: 'maintenance:save',
  maintenanceRun: 'maintenance:run',
  dataPaths: 'app:dataPaths',
  logFile: 'app:logFile',
  // events (main -> renderer)
  jobProgress: 'job:progress',
  jobFinished: 'job:finished',
  updatesProgress: 'updates:progress'
} as const

export const EVENT_CHANNELS = [
  CHANNELS.jobProgress,
  CHANNELS.jobFinished,
  CHANNELS.updatesProgress
] as const
