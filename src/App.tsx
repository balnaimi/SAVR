import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/i18n'
import { useErrorText } from '@/hooks/useErrorText'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Header } from '@/components/Header'
import { Spinner } from '@/components/Icon'
import { BrandMark } from '@/components/Logo'
import { ProgressDialog } from '@/components/ProgressDialog'
import { SiteFooter } from '@/components/SiteFooter'
import { useToast } from '@/components/ToastProvider'
import { VerificationResultDialog } from '@/components/VerificationResultDialog'
import {
  browserVaultExists,
  clearSavedVaultLocation,
  loadLastVaultLocation,
  removeBrowserVault,
  saveLastVaultLocation,
  storeForLocation,
  type VaultLocation
} from '@/lib/locations'
import {
  pickDirectory,
  requestPersistentStorage,
  requestReadWritePermission,
  supportsDirectoryPicker
} from '@/lib/browser'
import { parseVaultRoot } from '@/lib/crypto'
import { FsaVaultStore } from '@/lib/fsaStore'
import { withExclusiveLock } from '@/lib/locks'
import { formatNumber } from '@/lib/format'
import { SavrError } from '@/lib/errors'
import {
  cleanupUnusedObjects,
  deleteSnapshot,
  openVault,
  verifyVault,
  type CleanupProgress,
  type VaultSession
} from '@/lib/vault'
import type {
  CleanupResult,
  Snapshot,
  VerificationMode,
  VerificationProgress,
  VerificationSummary
} from '@/lib/types'
import { BackupDialog } from '@/pages/BackupDialog'
import { CreateVaultDialog } from '@/pages/CreateVaultDialog'
import { GuidePage } from '@/pages/GuidePage'
import { LandingPage } from '@/pages/LandingPage'
import { OverviewPage } from '@/pages/OverviewPage'
import { SettingsDialog } from '@/pages/SettingsDialog'
import { SnapshotPage } from '@/pages/SnapshotPage'
import { SnapshotsPage } from '@/pages/SnapshotsPage'
import { UnlockPage } from '@/pages/UnlockPage'
import { VerifyPage } from '@/pages/VerifyPage'

type AppMode = 'booting' | 'landing' | 'unlock' | 'guide' | 'app'
type AppTab = 'overview' | 'snapshots' | 'verify' | 'guide'
type AppRoute = { page: AppTab } | { page: 'snapshot'; snapshotId: string }

type Operation =
  | { kind: 'verify'; mode: VerificationMode; progress: VerificationProgress | null }
  | { kind: 'cleanup'; progress: CleanupProgress | null }

interface VerificationDialogState {
  mode: 'vault' | 'snapshot'
  result: VerificationSummary
  snapshotLabel?: string
}

function BootScreen({ label }: { label: string }) {
  return (
    <div className="boot-screen">
      <div className="boot-mark">
        <BrandMark size={58} />
      </div>
      <div className="boot-label">
        <Spinner />
        <span>{label}</span>
      </div>
    </div>
  )
}

export default function App() {
  const { t, language } = useI18n()
  const describeError = useErrorText()
  const { notify } = useToast()
  const [mode, setMode] = useState<AppMode>('booting')
  const [session, setSession] = useState<VaultSession | null>(null)
  const [vaultLocation, setVaultLocation] = useState<VaultLocation | null>(null)
  const [pendingTarget, setPendingTarget] = useState<VaultLocation | null>(null)
  const [hasBrowserVault, setHasBrowserVault] = useState(false)
  const [route, setRoute] = useState<AppRoute>({ page: 'overview' })
  const [createOpen, setCreateOpen] = useState(false)
  const [backupOpen, setBackupOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Snapshot | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [removeVaultOpen, setRemoveVaultOpen] = useState(false)
  const [removeVaultBusy, setRemoveVaultBusy] = useState(false)
  const [operation, setOperation] = useState<Operation | null>(null)
  const [verificationDialog, setVerificationDialog] = useState<VerificationDialogState | null>(null)
  const operationRunning = useRef(false)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const [last, browser] = await Promise.all([loadLastVaultLocation(), browserVaultExists()])
        if (!active) return
        setHasBrowserVault(browser)
        if (last) {
          setPendingTarget(last)
          setMode('unlock')
        } else {
          setMode('landing')
        }
      } catch {
        if (active) setMode('landing')
      }
    })()
    return () => {
      active = false
    }
  }, [])

  const activeTab: AppTab = route.page === 'snapshot' ? 'snapshots' : route.page

  useEffect(() => {
    const brand = t('brand.name')
    if (mode === 'app' && session) {
      if (route.page === 'snapshot') {
        const snapshot = session.index.snapshots.find((entry) => entry.id === route.snapshotId)
        document.title = `${snapshot?.label ?? t('snapshot.titleFallback')} - ${brand}`
      } else if (route.page === 'guide') {
        document.title = `${t('guide.title')} - ${brand}`
      } else {
        document.title = `${session.index.name} - ${brand}`
      }
    } else if (mode === 'unlock') {
      document.title = `${t('unlock.title')} - ${brand}`
    } else if (mode === 'guide') {
      document.title = `${t('guide.title')} - ${brand}`
    } else {
      document.title = t('meta.title')
    }
  }, [mode, session, route, t])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [mode, route])

  const refreshBrowserVault = async (): Promise<void> => {
    setHasBrowserVault(await browserVaultExists())
  }

  const returnToLanding = (): void => {
    setPendingTarget(null)
    setMode('landing')
    void refreshBrowserVault()
  }

  const handleUnlock = async (password: string): Promise<void> => {
    if (!pendingTarget) throw new SavrError('not_a_vault', 'No vault is selected.')
    const location = pendingTarget
    const opened = await withExclusiveLock('vault', async () => {
      const store = await storeForLocation(location)
      return openVault(store, password)
    })
    await saveLastVaultLocation(location)
    if (location.kind === 'browser') void requestPersistentStorage()
    setSession(opened)
    setVaultLocation(location)
    setMode('app')
    setRoute({ page: 'overview' })
  }

  const handleVaultCreated = async (
    created: VaultSession,
    location: VaultLocation
  ): Promise<void> => {
    await saveLastVaultLocation(location)
    setSession(created)
    setVaultLocation(location)
    setPendingTarget(null)
    setCreateOpen(false)
    setMode('app')
    setRoute({ page: 'overview' })
    void refreshBrowserVault()
  }

  const openFolderVault = async (): Promise<void> => {
    try {
      if (!supportsDirectoryPicker()) {
        throw new SavrError('folder_picker_unavailable', 'Folder access is unavailable.')
      }
      const handle = await pickDirectory({ mode: 'readwrite', id: 'savr-vault' })
      if (!handle) return
      if (!(await requestReadWritePermission(handle))) {
        throw new SavrError('vault_not_saved', 'Folder permission was not granted.')
      }
      const store = new FsaVaultStore(handle)
      const root = await store.readRoot()
      if (root === null) throw new SavrError('not_a_vault', 'No vault was found.')
      parseVaultRoot(root)
      setPendingTarget({ kind: 'folder', handle })
      setMode('unlock')
    } catch (caught) {
      notify(describeError(caught), 'error')
    }
  }

  const openBrowserVault = async (): Promise<void> => {
    try {
      if (!(await browserVaultExists())) {
        throw new SavrError('not_a_vault', 'No browser vault was found.')
      }
      setPendingTarget({ kind: 'browser' })
      setMode('unlock')
    } catch (caught) {
      notify(describeError(caught), 'error')
    }
  }

  const lockVault = (): void => {
    setSession(null)
    setVaultLocation(null)
    setPendingTarget(null)
    setMode('landing')
    setRoute({ page: 'overview' })
    setOperation(null)
    setVerificationDialog(null)
    void refreshBrowserVault()
  }

  const runVerify = (verifyMode: VerificationMode): void => {
    if (!session || operationRunning.current) return
    operationRunning.current = true
    const controller = new AbortController()
    abortRef.current = controller
    setOperation({ kind: 'verify', mode: verifyMode, progress: null })
    let lastProgress = 0
    void (async () => {
      try {
        const result = await withExclusiveLock('vault', () =>
          verifyVault(session, verifyMode, {
            signal: controller.signal,
            onProgress: (progress) => {
              const now = performance.now()
              if (now - lastProgress < 80) return
              lastProgress = now
              setOperation({ kind: 'verify', mode: verifyMode, progress })
            }
          })
        )
        setSession(result.session)
        const snapshotLabel =
          verifyMode.kind === 'snapshot'
            ? result.session.index.snapshots.find((entry) => entry.id === verifyMode.snapshotId)
                ?.label
            : undefined
        setOperation(null)
        setVerificationDialog({
          mode: verifyMode.kind,
          result: result.result,
          snapshotLabel
        })
      } catch (caught) {
        setOperation(null)
        const aborted = caught instanceof SavrError && caught.code === 'aborted'
        if (aborted) notify(t('errors.aborted'), 'info')
        else notify(describeError(caught), 'error')
      } finally {
        operationRunning.current = false
        abortRef.current = null
      }
    })()
  }

  const runCleanup = async (): Promise<CleanupResult | null> => {
    if (!session || operationRunning.current) return null
    operationRunning.current = true
    const controller = new AbortController()
    abortRef.current = controller
    setOperation({ kind: 'cleanup', progress: null })
    let lastProgress = 0
    try {
      const outcome = await withExclusiveLock('vault', () =>
        cleanupUnusedObjects(session, {
          signal: controller.signal,
          onProgress: (progress) => {
            const now = performance.now()
            if (now - lastProgress < 80) return
            lastProgress = now
            setOperation({ kind: 'cleanup', progress })
          }
        })
      )
      setSession(outcome.session)
      setOperation(null)
      return outcome.result
    } catch (caught) {
      setOperation(null)
      if (caught instanceof SavrError && caught.code === 'aborted') {
        notify(t('errors.aborted'), 'info')
      } else {
        notify(describeError(caught), 'error')
      }
      return null
    } finally {
      operationRunning.current = false
      abortRef.current = null
    }
  }

  const requestDeleteSnapshot = (snapshotId: string): void => {
    const snapshot = session?.index.snapshots.find((entry) => entry.id === snapshotId)
    if (snapshot) setDeleteTarget(snapshot)
  }

  const confirmDelete = async (): Promise<void> => {
    if (!session || !deleteTarget || deleteBusy) return
    setDeleteBusy(true)
    try {
      const updated = await withExclusiveLock('vault', () =>
        deleteSnapshot(session, deleteTarget.id)
      )
      setSession(updated)
      if (route.page === 'snapshot' && route.snapshotId === deleteTarget.id) {
        setRoute({ page: 'snapshots' })
      }
      setDeleteTarget(null)
      notify(t('snapshots.deleted'), 'success')
    } catch (caught) {
      notify(describeError(caught), 'error')
    } finally {
      setDeleteBusy(false)
    }
  }

  const confirmRemoveBrowserVault = async (): Promise<void> => {
    if (!session || !vaultLocation || removeVaultBusy) return
    setRemoveVaultBusy(true)
    try {
      await withExclusiveLock('vault', async () => {
        await removeBrowserVault()
        await clearSavedVaultLocation()
      })
      setRemoveVaultOpen(false)
      setSession(null)
      setVaultLocation(null)
      setPendingTarget(null)
      setRoute({ page: 'overview' })
      setOperation(null)
      setVerificationDialog(null)
      setMode('landing')
      setHasBrowserVault(false)
      notify(t('settings.browserVaultRemoved'), 'success')
    } catch (caught) {
      notify(describeError(caught), 'error')
    } finally {
      setRemoveVaultBusy(false)
    }
  }

  if (mode === 'booting') {
    return <BootScreen label={t('common.loading')} />
  }

  if (mode === 'app' && session && vaultLocation) {
    return (
      <div className="app-shell">
        <Header
          variant="app"
          onBrandClick={() => setRoute({ page: 'overview' })}
          vaultName={session.index.name}
          activeTab={activeTab}
          onNavigate={(tab) => setRoute({ page: tab })}
          onSettings={() => setSettingsOpen(true)}
          onLock={lockVault}
        />
        <main id="main" className="app-main">
          {route.page === 'overview' ? (
            <OverviewPage
              session={session}
              location={vaultLocation}
              onNewSnapshot={() => setBackupOpen(true)}
              onOpenSnapshot={(snapshotId) => setRoute({ page: 'snapshot', snapshotId })}
              onVerify={() => runVerify({ kind: 'vault' })}
              onReviewErrors={() => setRoute({ page: 'verify' })}
              onViewSnapshots={() => setRoute({ page: 'snapshots' })}
              onOpenGuide={() => setRoute({ page: 'guide' })}
            />
          ) : null}
          {route.page === 'snapshots' ? (
            <SnapshotsPage
              session={session}
              onNewSnapshot={() => setBackupOpen(true)}
              onOpenSnapshot={(snapshotId) => setRoute({ page: 'snapshot', snapshotId })}
              onRequestDelete={(snapshot) => requestDeleteSnapshot(snapshot.id)}
            />
          ) : null}
          {route.page === 'snapshot' ? (
            <SnapshotPage
              session={session}
              snapshotId={route.snapshotId}
              onBack={() => setRoute({ page: 'snapshots' })}
              onVerify={(snapshotId) => runVerify({ kind: 'snapshot', snapshotId })}
              onRequestDelete={requestDeleteSnapshot}
            />
          ) : null}
          {route.page === 'verify' ? (
            <VerifyPage
              session={session}
              onVerify={() => runVerify({ kind: 'vault' })}
              onCleanup={runCleanup}
            />
          ) : null}
          {route.page === 'guide' ? <GuidePage /> : null}
        </main>

        {backupOpen ? (
          <BackupDialog
            session={session}
            onClose={() => setBackupOpen(false)}
            onSession={setSession}
            onViewSnapshot={(snapshotId) => {
              setBackupOpen(false)
              setRoute({ page: 'snapshot', snapshotId })
            }}
          />
        ) : null}
        {settingsOpen ? (
          <SettingsDialog
            session={session}
            location={vaultLocation}
            onSession={setSession}
            onClose={() => setSettingsOpen(false)}
            onOpenGuide={() => setRoute({ page: 'guide' })}
            onRequestRemoveVault={() => {
              setSettingsOpen(false)
              setRemoveVaultOpen(true)
            }}
          />
        ) : null}
        {deleteTarget ? (
          <ConfirmDialog
            title={t('snapshots.deleteTitle')}
            body={t('snapshots.deleteBody')}
            confirmLabel={t('snapshots.deleteConfirm')}
            tone="danger"
            busy={deleteBusy}
            onConfirm={() => void confirmDelete()}
            onClose={() => {
              if (!deleteBusy) setDeleteTarget(null)
            }}
          />
        ) : null}
        {removeVaultOpen ? (
          <ConfirmDialog
            title={t('settings.removeVaultTitle')}
            body={t('settings.removeVaultBody')}
            confirmLabel={t('settings.removeVaultConfirm')}
            tone="danger"
            busy={removeVaultBusy}
            onConfirm={() => void confirmRemoveBrowserVault()}
            onClose={() => {
              if (!removeVaultBusy) setRemoveVaultOpen(false)
            }}
          />
        ) : null}
        {operation ? renderOperationDialog() : null}
        {verificationDialog ? (
          <VerificationResultDialog
            mode={verificationDialog.mode}
            result={verificationDialog.result}
            snapshotLabel={verificationDialog.snapshotLabel}
            onClose={() => setVerificationDialog(null)}
          />
        ) : null}
      </div>
    )
  }

  return (
    <div className="site-shell">
      <Header
        variant="site"
        showGithub
        onBrandClick={
          mode === 'landing'
            ? () => window.scrollTo({ top: 0, behavior: 'smooth' })
            : returnToLanding
        }
      />
      <main id="main" className="site-main">
        {mode === 'landing' ? (
          <LandingPage
            hasBrowserVault={hasBrowserVault}
            onCreate={() => setCreateOpen(true)}
            onOpenFolder={() => void openFolderVault()}
            onOpenBrowser={() => void openBrowserVault()}
            onOpenGuide={() => setMode('guide')}
          />
        ) : null}
        {mode === 'guide' ? <GuidePage onBack={returnToLanding} /> : null}
        {mode === 'unlock' && pendingTarget ? (
          <UnlockPage location={pendingTarget} onUnlock={handleUnlock} onBack={returnToLanding} />
        ) : null}
      </main>
      <SiteFooter />
      {createOpen ? (
        <CreateVaultDialog
          browserVaultExists={hasBrowserVault}
          onClose={() => setCreateOpen(false)}
          onCreated={handleVaultCreated}
        />
      ) : null}
    </div>
  )

  function renderOperationDialog() {
    if (!operation) return null
    if (operation.kind === 'cleanup') {
      const progress = operation.progress
      const title = t('verify.progressCleanupTitle')
      return (
        <ProgressDialog
          title={title}
          panelTitle={t('verify.cleanupRunning')}
          description={t('common.keepTabOpen')}
          percent={progress && progress.total > 0 ? progress.done / progress.total : null}
          detail={
            progress && progress.total > 0
              ? t('verify.progressDone', {
                  done: formatNumber(progress.done, language),
                  total: formatNumber(progress.total, language)
                })
              : undefined
          }
          currentPath={progress?.currentId || undefined}
          currentLabel={t('verify.progressCurrent')}
          cancelLabel={t('verify.cancel')}
          onCancel={() => abortRef.current?.abort()}
        />
      )
    }

    const progress = operation.progress
    const snapshotMode = operation.mode.kind === 'snapshot'
    const phase = progress?.phase
    const panelTitle =
      phase === 'objects'
        ? t('verify.progressObjects')
        : phase === 'saving'
          ? t('verify.progressSaving')
          : t('verify.progressManifests')
    return (
      <ProgressDialog
        title={snapshotMode ? t('verify.progressSnapshotTitle') : t('verify.progressTitle')}
        panelTitle={panelTitle}
        description={t('common.keepTabOpen')}
        percent={progress && progress.total > 0 ? progress.done / progress.total : null}
        detail={
          progress && progress.total > 0
            ? t('verify.progressDone', {
                done: formatNumber(progress.done, language),
                total: formatNumber(progress.total, language)
              })
            : undefined
        }
        currentPath={progress?.currentId || undefined}
        currentLabel={t('verify.progressCurrent')}
        cancelLabel={t('verify.cancel')}
        onCancel={() => abortRef.current?.abort()}
      />
    )
  }
}
