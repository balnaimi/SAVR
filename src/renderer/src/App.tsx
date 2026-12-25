import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AppState,
  BackupSet,
  HistoryEntry,
  JobProgress,
  JobResult,
  Language,
  RepositoryConfig,
  RepositoryStats,
  ThemePreference,
  UpdateInfo
} from '../../shared/types'
import Sidebar, { type Page } from './components/Sidebar'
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
import { Icon } from './icons'

export default function App() {
  const { i18n, t } = useTranslation()
  const [state, setState] = useState<AppState | null>(null)
  const [page, setPage] = useState<Page>('home')
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [updateDismissed, setUpdateDismissed] = useState(false)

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
      const updateResult = await window.api.checkForUpdates()
      if (updateResult.ok && updateResult.data?.hasUpdate) setUpdate(updateResult.data)
    })()
  }, [applyLanguage, loadRepositoryData])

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
        update={updateDismissed ? null : update}
        onDismissUpdate={() => setUpdateDismissed(true)}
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
            progress={progress}
            progressSetName={progressSetName}
            onCancel={cancelJob}
          />
        )}
        {page === 'guide' && <GuidePage onNavigate={setPage} />}
        {page === 'settings' && (
          <SettingsPage state={state} sets={sets} onChanged={reload} notify={notify} />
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
