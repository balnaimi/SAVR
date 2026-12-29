import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AppState,
  BackupSet,
  HistoryEntry,
  InterfaceMode,
  JobProgress,
  JobResult,
  Language,
  RepositoryConfig,
  RepositoryStats,
  ThemePreference,
  UpdateDownloadState,
  UpdateInfo
} from '../../shared/types'
import type { Result } from '../../shared/ipc'
import Sidebar, { pageVisibleInMode, type Page } from './components/Sidebar'
import HomePage from './components/HomePage'
import SetsPage from './components/SetsPage'
import SnapshotsPage from './components/SnapshotsPage'
import RestorePage from './components/RestorePage'
import HealthPage from './components/HealthPage'
import SettingsPage from './components/SettingsPage'
import HistoryPage from './components/HistoryPage'
import BrowsePage from './components/BrowsePage'
import SetupPage from './components/SetupPage'
import GuidePage from './components/GuidePage'
import UpdateNotice from './components/UpdateNotice'
import { Icon } from './icons'

const EMPTY_UPDATE_DOWNLOAD: UpdateDownloadState = {
  version: null,
  status: 'idle',
  progress: null,
  result: null,
  error: null
}

function idleUpdateDownload(version: string | null): UpdateDownloadState {
  return { ...EMPTY_UPDATE_DOWNLOAD, version }
}

export default function App() {
  const { i18n, t } = useTranslation()
  const [state, setState] = useState<AppState | null>(null)
  const [page, setPage] = useState<Page>('home')
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [updateDismissed, setUpdateDismissed] = useState(false)
  const [updateChecking, setUpdateChecking] = useState(false)
  const [updateDownload, setUpdateDownload] = useState<UpdateDownloadState>(EMPTY_UPDATE_DOWNLOAD)
  const updateCheckInFlight = useRef(false)
  const updateDownloadInFlight = useRef(false)

  const [sets, setSets] = useState<BackupSet[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [stats, setStats] = useState<RepositoryStats | null>(null)
  const [progress, setProgress] = useState<JobProgress | null>(null)
  const [progressSetName, setProgressSetName] = useState<string | undefined>(undefined)
  const [lastResult, setLastResult] = useState<JobResult | null>(null)
  const [busySetId, setBusySetId] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const [restoreTarget, setRestoreTarget] = useState<string | null>(null)
  const [browseTarget, setBrowseTarget] = useState<string | null>(null)
  const [statuses, setStatuses] = useState<
    Record<string, { lastSuccessAt: string | null; stale: boolean; lastStatus: string | null }>
  >({})

  const [theme, setTheme] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem('theme')
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  })
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches
  )

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const dark = theme === 'dark' || (theme === 'system' && systemDark)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', theme)
  }, [dark, theme])

  const applyLanguage = useCallback(
    async (language: Language) => {
      await i18n.changeLanguage(language)
      document.documentElement.lang = language
      document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
      document.title = i18n.t('app.title')
    },
    [i18n]
  )

  const notify = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 3200)
  }, [])

  /** Translate a backend error code; unknown values are shown verbatim. */
  const describe = useCallback(
    (code: string | undefined, detail?: string): string => {
      if (!code) return t('errors.generic')
      const key = `errors.${code}`
      const translated = t(key)
      if (translated !== key) return translated
      return detail ? `${code}: ${detail}` : code
    },
    [t]
  )

  const checkForUpdates = useCallback(async (): Promise<Result<UpdateInfo> | null> => {
    if (updateCheckInFlight.current) return null
    updateCheckInFlight.current = true
    setUpdateChecking(true)
    try {
      const result = await window.api.checkForUpdates()
      if (result.ok && result.data) {
        const info = result.data
        if (info.hasUpdate) {
          setUpdate(info)
          setUpdateDismissed(false)
          setUpdateDownload((current) =>
            current.version === info.latestVersion
              ? current
              : idleUpdateDownload(info.latestVersion)
          )
        } else {
          setUpdate(null)
          setUpdateDownload(idleUpdateDownload(null))
        }
      }
      return result
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'updateCheckFailed'
      }
    } finally {
      updateCheckInFlight.current = false
      setUpdateChecking(false)
    }
  }, [])

  const manualCheckUpdates = useCallback(async (): Promise<void> => {
    if (
      updateDownload.status === 'downloading' ||
      updateDownload.status === 'verifying' ||
      updateDownload.status === 'installing'
    ) {
      notify(t('errors.updateDownloadInProgress'))
      return
    }
    const result = await checkForUpdates()
    if (!result) return
    if (!result.ok || !result.data) {
      notify(describe(result.error, result.detail))
      return
    }
    if (result.data.hasUpdate) {
      notify(t('update.found', { version: result.data.latestVersion }))
    } else {
      notify(t('update.upToDate'))
    }
  }, [checkForUpdates, describe, notify, t, updateDownload.status])

  const startUpdateDownload = useCallback(async (): Promise<void> => {
    if (!update || updateDownloadInFlight.current) return
    if (
      updateDownload.status === 'downloading' ||
      updateDownload.status === 'verifying' ||
      updateDownload.status === 'installing'
    ) {
      return
    }
    updateDownloadInFlight.current = true
    const version = update.latestVersion
    setUpdateDownload({
      version,
      status: 'downloading',
      progress: null,
      result: null,
      error: null
    })
    try {
      const result = await window.api.downloadUpdate()
      if (!result.ok || !result.data) {
        throw new Error(result.error ?? 'updateDownloadFailed')
      }
      const downloaded = result.data
      setUpdateDownload((current) =>
        current.version === version
          ? { version, status: 'ready', progress: null, result: downloaded, error: null }
          : current
      )
    } catch (error) {
      const code = error instanceof Error ? error.message : 'updateDownloadFailed'
      setUpdateDownload((current) => {
        if (current.version !== version) return current
        if (code === 'updateDownloadCancelled') return idleUpdateDownload(version)
        return { version, status: 'error', progress: null, result: null, error: code }
      })
    } finally {
      updateDownloadInFlight.current = false
    }
  }, [update, updateDownload.status])

  const cancelUpdateDownload = useCallback(async (): Promise<void> => {
    const result = await window.api.cancelUpdateDownload()
    if (!result.ok) notify(describe(result.error, result.detail))
  }, [describe, notify])

  const installUpdate = useCallback(async (): Promise<void> => {
    if (progress) {
      notify(t('update.installBusy'))
      return
    }
    setUpdateDownload((current) =>
      current.status === 'ready' ? { ...current, status: 'installing', error: null } : current
    )
    try {
      const result = await window.api.installUpdate()
      if (!result.ok) throw new Error(result.error ?? 'updateInstallFailed')
    } catch (error) {
      const code = error instanceof Error ? error.message : 'updateInstallFailed'
      setUpdateDownload((current) =>
        current.status === 'installing' ? { ...current, status: 'ready', error: code } : current
      )
      notify(describe(code))
    }
  }, [describe, notify, progress, t])

  const showUpdateFile = useCallback(async (): Promise<void> => {
    const file = updateDownload.result?.path
    if (!file) return
    const result = await window.api.showItem(file)
    if (!result.ok) notify(describe(result.error, result.detail))
  }, [describe, notify, updateDownload.result?.path])

  const openUpdateSource = useCallback(async (): Promise<void> => {
    if (!update?.sourceUrl) return
    const result = await window.api.openExternal(update.sourceUrl)
    if (!result.ok) notify(describe(result.error, result.detail))
  }, [describe, notify, update?.sourceUrl])

  const refreshState = useCallback(async () => {
    const result = await window.api.getState()
    if (!result.ok || !result.data) return
    setState(result.data)
    await applyLanguage(result.data.settings.language)
  }, [applyLanguage])

  const loadRepositoryData = useCallback(async () => {
    const [setsResult, historyResult] = await Promise.all([
      window.api.listSets(),
      window.api.listHistory()
    ])
    if (setsResult.ok && setsResult.data) setSets(setsResult.data)
    if (historyResult.ok && historyResult.data) setHistory(historyResult.data)
    const statsResult = await window.api.repositoryStats()
    if (statsResult.ok && statsResult.data) setStats(statsResult.data)
    const statusResult = await window.api.setStatuses()
    if (statusResult.ok && statusResult.data) setStatuses(statusResult.data)
  }, [])

  const reload = useCallback(async () => {
    await refreshState()
    await loadRepositoryData()
    setRefreshToken((value) => value + 1)
  }, [loadRepositoryData, refreshState])

  useEffect(() => {
    void (async () => {
      const stateResult = await window.api.getState()
      if (stateResult.ok && stateResult.data) {
        setState(stateResult.data)
        await applyLanguage(stateResult.data.settings.language)
        if (stateResult.data.activeRepository) await loadRepositoryData()
      }
      await checkForUpdates()
    })()
  }, [applyLanguage, checkForUpdates, loadRepositoryData])

  useEffect(() => {
    const offProgress = window.api.onProgress((payload) => {
      setProgress(payload.progress)
      setProgressSetName(payload.setName ?? payload.progress.setId ?? undefined)
      setLastResult(null)
      if (payload.progress.setId) setBusySetId(payload.progress.setId)
    })
    const offFinished = window.api.onFinished((result: JobResult) => {
      // Keep a visible result banner: a short backup shows no progress at all otherwise.
      setProgress(null)
      setProgressSetName(undefined)
      setBusySetId(null)
      setLastResult(result)
      if (result.status === 'failed') notify(describe(result.message) || t('job.failed'))
      void loadRepositoryData()
      setRefreshToken((value) => value + 1)
    })
    return () => {
      offProgress()
      offFinished()
    }
  }, [describe, loadRepositoryData, notify, t])

  useEffect(() => {
    const off = window.api.onUpdateProgress((updateProgress) => {
      setUpdateDownload((current) => {
        if (current.status !== 'downloading' && current.status !== 'verifying') return current
        return {
          ...current,
          status: updateProgress.phase === 'verify' ? 'verifying' : 'downloading',
          progress: updateProgress
        }
      })
    })
    return off
  }, [])

  const startBackup = useCallback(
    async (setId: string) => {
      setBusySetId(setId)
      setLastResult(null)
      // Show the card immediately: the scan phase reports through a throttled callback, so
      // without this the first visible feedback could be a whole second away.
      setProgress({
        jobId: `pending-${setId}`,
        kind: 'backup',
        setId,
        phase: 'scan',
        percent: 0,
        filesDone: 0,
        totalFiles: 0,
        bytesDone: 0,
        totalBytes: 0,
        secondsElapsed: 0,
        secondsRemaining: 0,
        currentFiles: [],
        errorCount: 0,
        scanned: 0
      })
      setProgressSetName(sets.find((item) => item.id === setId)?.name)
      const result = await window.api.startBackup(setId)
      if (!result.ok) {
        setBusySetId(null)
        setProgress(null)
        setProgressSetName(undefined)
        notify(describe(result.error, result.detail))
        return
      }
      await loadRepositoryData()
      setRefreshToken((value) => value + 1)
    },
    [describe, loadRepositoryData, notify, sets]
  )

  const cancelJob = useCallback(async (jobId: string) => {
    await window.api.cancelJob(jobId)
  }, [])

  const changeLanguage = async (language: Language): Promise<void> => {
    await window.api.setLanguage(language)
    await refreshState()
  }

  const changeInterfaceMode = useCallback(
    async (mode: InterfaceMode): Promise<void> => {
      if (!state || state.settings.interfaceMode === mode) return
      const result = await window.api.setInterfaceMode(mode)
      if (!result.ok) {
        notify(describe(result.error, result.detail))
        return
      }
      setState((current) =>
        current ? { ...current, settings: { ...current.settings, interfaceMode: mode } } : current
      )
      if (!pageVisibleInMode(page, mode)) setPage('home')
      notify(mode === 'simple' ? t('mode.simpleActivated') : t('mode.advancedActivated'))
    },
    [describe, notify, page, state, t]
  )

  useEffect(() => {
    const mode = state?.settings.interfaceMode
    if (mode && !pageVisibleInMode(page, mode)) setPage('home')
  }, [page, state?.settings.interfaceMode])

  /** The snapshots page opens the read-only browser, not the restore form. */
  /** Switching repository re-points every read-only page at it. */
  const changeRepository = async (repositoryId: string): Promise<void> => {
    const result = await window.api.setActiveRepository(repositoryId)
    if (!result.ok) {
      notify(describe(result.error, result.detail))
      return
    }
    await refreshState()
    await loadRepositoryData()
    setRefreshToken((value) => value + 1)
  }

  const browseSnapshot = (snapshotId: string): void => {
    setBrowseTarget(snapshotId)
    setPage('browse')
  }

  const restoreFromSnapshot = (snapshotId: string): void => {
    setRestoreTarget(snapshotId)
    setPage('restore')
  }

  if (!state) {
    return <div className="boot">{t('common.loading')}</div>
  }

  if (state.repositories.length === 0) {
    return (
      <>
        <SetupPage
          notify={notify}
          describe={describe}
          language={state.settings.language}
          interfaceMode={state.settings.interfaceMode}
          onInterfaceMode={changeInterfaceMode}
          onLanguage={async (language: Language) => {
            const result = await window.api.setLanguage(language)
            if (!result.ok) notify(describe(result.error, result.detail))
            await applyLanguage(language)
            setState({ ...state, settings: { ...state.settings, language } })
          }}
          onDone={async (repository: RepositoryConfig) => {
            setState({
              ...state,
              repositories: [...state.repositories, repository],
              activeRepository: repository,
              activeRepositoryId: repository.id
            })
            await reload()
          }}
        />
        {toast && (
          <div className="toast">
            <Icon name="info" size={16} /> {toast}
          </div>
        )}
      </>
    )
  }

  const updateNotice =
    update && !updateDismissed ? (
      <UpdateNotice
        update={update}
        download={updateDownload}
        installBlocked={progress !== null}
        describe={describe}
        onDismiss={() => setUpdateDismissed(true)}
        onDownload={() => void startUpdateDownload()}
        onCancel={() => void cancelUpdateDownload()}
        onInstall={() => void installUpdate()}
        onShowFile={() => void showUpdateFile()}
        onSource={() => void openUpdateSource()}
      />
    ) : null

  return (
    <div className="app">
      <Sidebar
        page={page}
        onNavigate={setPage}
        repositories={state.repositories}
        activeRepositoryId={state.activeRepositoryId}
        onSelectRepository={changeRepository}
        language={state.settings.language}
        onChangeLanguage={changeLanguage}
        interfaceMode={state.settings.interfaceMode}
        onChangeInterfaceMode={changeInterfaceMode}
        updateNotice={updateNotice}
        theme={theme}
        onChangeTheme={setTheme}
        version={state.version}
      />
      <main className="main">
        {page === 'home' && (
          <HomePage
            state={state}
            sets={sets}
            history={history}
            stats={stats}
            progress={progress}
            progressSetName={progressSetName}
            lastResult={lastResult}
            onDismissResult={() => setLastResult(null)}
            busySetId={busySetId}
            statuses={statuses}
            interfaceMode={state.settings.interfaceMode}
            onRun={startBackup}
            onCancel={cancelJob}
            onNavigate={setPage}
          />
        )}
        {page === 'sets' && (
          <SetsPage
            sets={sets}
            language={state.settings.language}
            notify={notify}
            onReload={reload}
            onRun={startBackup}
            busySetId={busySetId}
            progress={progress}
            progressSetName={progressSetName}
            lastResult={lastResult}
            statuses={statuses}
            repositories={state.repositories}
            activeRepositoryId={state.activeRepositoryId}
            interfaceMode={state.settings.interfaceMode}
            onCancel={cancelJob}
          />
        )}
        {page === 'snapshots' && (
          <SnapshotsPage
            sets={sets}
            language={state.settings.language}
            notify={notify}
            onBrowse={browseSnapshot}
            onRestore={restoreFromSnapshot}
            interfaceMode={state.settings.interfaceMode}
            refreshToken={refreshToken}
            progress={progress}
            progressSetName={progressSetName}
            onCancel={cancelJob}
          />
        )}
        {page === 'restore' && (
          <RestorePage
            language={state.settings.language}
            notify={notify}
            preselected={restoreTarget}
            interfaceMode={state.settings.interfaceMode}
            progress={progress}
            progressSetName={progressSetName}
            onCancel={cancelJob}
            refreshToken={refreshToken}
          />
        )}
        {page === 'browse' && (
          <BrowsePage
            language={state.settings.language}
            notify={notify}
            refreshToken={refreshToken}
            preselected={browseTarget}
            onConsumePreselection={() => setBrowseTarget(null)}
          />
        )}
        {page === 'history' && (
          <HistoryPage
            sets={sets}
            language={state.settings.language}
            notify={notify}
            refreshToken={refreshToken}
            onRerun={startBackup}
          />
        )}
        {page === 'health' && (
          <HealthPage
            repositoryId={state.activeRepositoryId}
            sets={sets}
            language={state.settings.language}
            notify={notify}
            describe={describe}
            onRetentionChanged={loadRepositoryData}
            interfaceMode={state.settings.interfaceMode}
            progress={progress}
            progressSetName={progressSetName}
            onCancel={cancelJob}
          />
        )}
        {page === 'guide' && (
          <GuidePage onNavigate={setPage} interfaceMode={state.settings.interfaceMode} />
        )}
        {page === 'settings' && (
          <SettingsPage
            state={state}
            sets={sets}
            onChanged={reload}
            notify={notify}
            checkingUpdates={updateChecking}
            onCheckUpdates={manualCheckUpdates}
            onInterfaceMode={changeInterfaceMode}
          />
        )}
      </main>
      {toast && (
        <div className="toast">
          <Icon name="check" size={16} /> {toast}
        </div>
      )}
    </div>
  )
}
