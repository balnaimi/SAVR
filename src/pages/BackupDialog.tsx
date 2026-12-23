import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useI18n } from '@/i18n'
import { useErrorText } from '@/hooks/useErrorText'
import { useToast } from '@/components/ToastProvider'
import { Alert } from '@/components/Alert'
import { Icon, Spinner } from '@/components/Icon'
import { Modal } from '@/components/Modal'
import { ProgressBar } from '@/components/ProgressBar'
import { ProgressPanel } from '@/components/ProgressPanel'
import { pickDirectory, supportsDirectoryPicker } from '@/lib/browser'
import { parsePatterns } from '@/lib/exclusions'
import { SavrError, isAbortError } from '@/lib/errors'
import {
  scanSources,
  sourcesFromFileList,
  type BackupSource,
  type ScanProgress,
  type ScanResult
} from '@/lib/files'
import { formatBytes, formatDate, formatNumber } from '@/lib/format'
import { withExclusiveLock } from '@/lib/locks'
import { createSnapshot, type VaultSession } from '@/lib/vault'
import { DEFAULT_EXCLUSIONS, type BackupProgress, type Snapshot } from '@/lib/types'

interface BackupDialogProps {
  session: VaultSession
  onClose: () => void
  onSession: (session: VaultSession) => void
  onViewSnapshot: (snapshotId: string) => void
}

type Stage = 'sources' | 'scanning' | 'review' | 'storing' | 'done'

interface Notice {
  title: string
  detail?: string
  tone: 'info' | 'error'
}

function newSourceId(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `source-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function stepIndex(stage: Stage): number {
  if (stage === 'sources') return 0
  if (stage === 'scanning' || stage === 'review') return 1
  return 2
}

export function BackupDialog({ session, onClose, onSession, onViewSnapshot }: BackupDialogProps) {
  const { t, language } = useI18n()
  const describeError = useErrorText()
  const { notify } = useToast()
  const canFolder = supportsDirectoryPicker()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const lastProgressAt = useRef(0)
  const lastScanProgressAt = useRef(0)
  const [stage, setStage] = useState<Stage>('sources')
  const [sources, setSources] = useState<BackupSource[]>([])
  const [label, setLabel] = useState(() =>
    t('backup.defaultLabel', { date: formatDate(new Date().toISOString(), language) })
  )
  const [excludeText, setExcludeText] = useState(DEFAULT_EXCLUSIONS.join('\n'))
  const [skipHidden, setSkipHidden] = useState(false)
  const [picking, setPicking] = useState(false)
  const [sourcesNotice, setSourcesNotice] = useState<Notice | null>(null)
  const [reviewNotice, setReviewNotice] = useState<Notice | null>(null)
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null)
  const [scanResult, setScanResult] = useState<ScanResult | null>(null)
  const [storeProgress, setStoreProgress] = useState<BackupProgress | null>(null)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)

  useEffect(() => {
    const input = fileInputRef.current
    if (!input) return
    input.setAttribute('webkitdirectory', '')
    input.setAttribute('directory', '')
  }, [])

  useEffect(
    () => () => {
      abortRef.current?.abort()
    },
    []
  )

  const resetScan = (): void => {
    setScanResult(null)
    setScanProgress(null)
    setReviewNotice(null)
  }

  const addFolder = async (): Promise<void> => {
    setSourcesNotice(null)
    setPicking(true)
    try {
      const handle = await pickDirectory({ mode: 'read', id: 'savr-source' })
      if (!handle) return
      setSources((current) => [
        ...current,
        { id: newSourceId(), kind: 'directory', name: handle.name, handle }
      ])
      resetScan()
    } catch (caught) {
      setSourcesNotice({ tone: 'error', title: describeError(caught) })
    } finally {
      setPicking(false)
    }
  }

  const onFilesChosen = (event: ChangeEvent<HTMLInputElement>): void => {
    const input = event.currentTarget
    const selected = input.files ? Array.from(input.files) : []
    input.value = ''
    if (selected.length === 0) return
    const added = sourcesFromFileList(selected)
    if (added.length === 0) return
    setSources((current) => [...current, ...added])
    setSourcesNotice(null)
    resetScan()
  }

  const removeSource = (id: string): void => {
    setSources((current) => current.filter((source) => source.id !== id))
    resetScan()
  }

  const startScan = async (): Promise<void> => {
    setSourcesNotice(null)
    if (sources.length === 0) {
      setSourcesNotice({ tone: 'error', title: t('backup.noSources') })
      return
    }
    if (!label.trim()) {
      setSourcesNotice({ tone: 'error', title: t('backup.labelRequired') })
      return
    }
    setStage('scanning')
    setScanProgress({ entries: 0, files: 0, bytes: 0, excluded: 0, currentPath: '' })
    const controller = new AbortController()
    abortRef.current = controller
    lastScanProgressAt.current = 0
    try {
      const result = await scanSources(sources, {
        excludePatterns: parsePatterns(excludeText),
        excludeHidden: skipHidden,
        signal: controller.signal,
        onProgress: (next) => {
          const now = performance.now()
          if (now - lastScanProgressAt.current < 80 && next.currentPath !== '') return
          lastScanProgressAt.current = now
          setScanProgress(next)
        }
      })
      setScanResult(result)
      setStage('review')
    } catch (caught) {
      setStage('sources')
      if (isAbortError(caught)) {
        notify(t('errors.aborted'), 'info')
      } else {
        setSourcesNotice({ tone: 'error', title: describeError(caught) })
      }
    } finally {
      abortRef.current = null
    }
  }

  const backToSources = (): void => {
    setReviewNotice(null)
    setScanResult(null)
    setStage('sources')
  }

  const startStore = async (): Promise<void> => {
    if (!scanResult) return
    if (!label.trim()) {
      setReviewNotice({ tone: 'error', title: t('backup.labelRequired') })
      setStage('review')
      return
    }
    setReviewNotice(null)
    setStoreProgress(null)
    setStage('storing')
    const controller = new AbortController()
    abortRef.current = controller
    lastProgressAt.current = 0
    try {
      const created = await withExclusiveLock('vault', () =>
        createSnapshot(session, scanResult.plan, {
          label: label.trim(),
          signal: controller.signal,
          onProgress: (next) => {
            const now = performance.now()
            if (now - lastProgressAt.current < 80 && next.currentPath !== '') return
            lastProgressAt.current = now
            setStoreProgress(next)
          }
        })
      )
      onSession(created.session)
      setSnapshot(created.snapshot)
      setScanResult(null)
      setStoreProgress(null)
      setStage('done')
    } catch (caught) {
      if (isAbortError(caught)) {
        setStage('review')
        setReviewNotice({
          tone: 'info',
          title: t('backup.cancelled'),
          detail: t('backup.cancelledDetail')
        })
      } else if (caught instanceof SavrError && caught.code === 'file_changed') {
        setScanResult(null)
        setStage('sources')
        setSourcesNotice({ tone: 'error', title: describeError(caught) })
      } else {
        setStage('review')
        setReviewNotice({ tone: 'error', title: describeError(caught) })
      }
    } finally {
      abortRef.current = null
    }
  }

  const cancelOperation = (): void => {
    abortRef.current?.abort()
  }

  const footer = (() => {
    if (stage === 'sources') {
      return (
        <>
          <button type="button" className="button button-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => void startScan()}
            disabled={sources.length === 0 || picking}
          >
            {t('backup.reviewButton')}
            <Icon name="chevronRight" size={17} className="icon-flip-rtl" />
          </button>
        </>
      )
    }
    if (stage === 'review' && scanResult) {
      return (
        <>
          <button type="button" className="button button-secondary" onClick={backToSources}>
            <Icon name="arrowLeft" size={17} className="icon-flip-rtl" />
            {t('backup.back')}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => void startStore()}
            disabled={scanResult.plan.files.length === 0}
          >
            <Icon name="upload" size={17} />
            {t('backup.store')}
          </button>
        </>
      )
    }
    if (stage === 'done' && snapshot) {
      return (
        <>
          <button type="button" className="button button-secondary" onClick={onClose}>
            {t('backup.done')}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => onViewSnapshot(snapshot.id)}
          >
            {t('backup.viewSnapshot')}
            <Icon name="chevronRight" size={17} className="icon-flip-rtl" />
          </button>
        </>
      )
    }
    return undefined
  })()

  const activeStep = stepIndex(stage)

  return (
    <Modal
      title={t('backup.title')}
      description={t('backup.subtitle')}
      onClose={onClose}
      size="md"
      dismissible={stage !== 'scanning' && stage !== 'storing'}
      hideClose={stage === 'scanning' || stage === 'storing'}
      footer={footer}
    >
      {stage !== 'done' ? (
        <ol className="stepper" aria-label={t('backup.title')}>
          <li className={activeStep === 0 ? 'step-active' : activeStep > 0 ? 'step-complete' : ''}>
            <span className="step-number">1</span>
            {t('backup.stepSources')}
          </li>
          <li className={activeStep === 1 ? 'step-active' : activeStep > 1 ? 'step-complete' : ''}>
            <span className="step-number">2</span>
            {t('backup.stepReview')}
          </li>
          <li className={activeStep === 2 ? 'step-active' : ''}>
            <span className="step-number">3</span>
            {t('backup.stepStore')}
          </li>
        </ol>
      ) : null}

      {stage === 'sources' ? (
        <div className="backup-sources">
          {sourcesNotice ? (
            <Alert tone={sourcesNotice.tone === 'error' ? 'error' : 'info'}>
              {sourcesNotice.title}
            </Alert>
          ) : null}
          <div className="backup-section-head">
            <div>
              <h3>{t('backup.sourcesTitle')}</h3>
              <p>{t('backup.sourcesBody')}</p>
            </div>
          </div>
          <div className="source-actions">
            {canFolder ? (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => void addFolder()}
                disabled={picking}
              >
                {picking ? <Spinner /> : <Icon name="folderOpen" size={18} />}
                {t('backup.addFolder')}
              </button>
            ) : null}
            <button
              type="button"
              className={`button ${canFolder ? 'button-quiet' : 'button-secondary'}`}
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon name="folder" size={18} />
              {t('backup.chooseFiles')}
            </button>
            <input ref={fileInputRef} type="file" multiple hidden onChange={onFilesChosen} />
          </div>
          {!canFolder ? <p className="hint">{t('backup.noFolderPicker')}</p> : null}

          {sources.length === 0 ? (
            <div className="source-empty">
              <span className="source-empty-icon">
                <Icon name="folderOpen" size={25} />
              </span>
              <p>{t('backup.noSources')}</p>
            </div>
          ) : (
            <ul className="source-list">
              {sources.map((source) => (
                <li key={source.id} className="source-item">
                  <span className="source-item-icon">
                    <Icon name={source.kind === 'directory' ? 'folder' : 'file'} size={18} />
                  </span>
                  <span className="source-item-name">
                    <strong dir="auto">{source.name}</strong>
                    <small>
                      {source.kind === 'directory'
                        ? t('backup.folderSource')
                        : t('backup.filesSource')}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="icon-button icon-button-quiet"
                    onClick={() => removeSource(source.id)}
                    aria-label={`${t('backup.removeSource')}: ${source.name}`}
                    title={t('backup.removeSource')}
                  >
                    <Icon name="x" size={17} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="field">
            <label htmlFor="backup-label">{t('backup.labelLabel')}</label>
            <input
              id="backup-label"
              type="text"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder={t('backup.labelPlaceholder')}
              maxLength={80}
              dir="auto"
              autoComplete="off"
              data-autofocus
            />
          </div>

          <details className="options-disclosure">
            <summary>{t('backup.optionsTitle')}</summary>
            <div className="options-body">
              <div className="field">
                <label htmlFor="backup-exclusions">{t('backup.exclusionsLabel')}</label>
                <textarea
                  id="backup-exclusions"
                  value={excludeText}
                  onChange={(event) => setExcludeText(event.target.value)}
                  rows={8}
                  spellCheck={false}
                  dir="ltr"
                  className="mono"
                />
                <p className="hint">{t('backup.exclusionsHint')}</p>
              </div>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={skipHidden}
                  onChange={(event) => setSkipHidden(event.target.checked)}
                />
                <span>
                  <strong>{t('backup.hiddenLabel')}</strong>
                  <small>{t('backup.hiddenHint')}</small>
                </span>
              </label>
            </div>
          </details>
        </div>
      ) : null}

      {stage === 'scanning' ? (
        <div className="progress-panel" aria-busy="true">
          <div className="progress-heading">
            <Spinner />
            <div>
              <h3>{t('backup.scanTitle')}</h3>
              <p className="muted">{t('backup.scanBody')}</p>
            </div>
          </div>
          <ProgressBar value={null} label={t('backup.scanTitle')} />
          <div className="scan-counters" aria-live="polite">
            <div>
              <span>{t('backup.scanFiles')}</span>
              <strong>{formatNumber(scanProgress?.files ?? 0, language)}</strong>
            </div>
            <div>
              <span>{t('backup.scanBytes')}</span>
              <strong>{formatBytes(scanProgress?.bytes ?? 0, language)}</strong>
            </div>
            <div>
              <span>{t('backup.scanEntries')}</span>
              <strong>{formatNumber(scanProgress?.entries ?? 0, language)}</strong>
            </div>
            <div>
              <span>{t('backup.scanExcluded')}</span>
              <strong>{formatNumber(scanProgress?.excluded ?? 0, language)}</strong>
            </div>
          </div>
          {scanProgress?.currentPath ? (
            <div className="progress-current">
              <span className="muted">{t('backup.scanCurrent')}</span>
              <span className="mono path-text" dir="ltr">
                {scanProgress.currentPath}
              </span>
            </div>
          ) : null}
          <div className="progress-actions">
            <button
              type="button"
              className="button button-secondary button-sm"
              onClick={cancelOperation}
            >
              {t('backup.scanCancel')}
            </button>
          </div>
        </div>
      ) : null}

      {stage === 'review' && scanResult ? (
        <div className="backup-review">
          {reviewNotice ? (
            <Alert
              tone={reviewNotice.tone === 'error' ? 'error' : 'info'}
              title={reviewNotice.title}
            >
              {reviewNotice.detail}
            </Alert>
          ) : null}
          <div className="review-label">
            <span className="muted">{t('backup.labelInReview')}</span>
            <strong dir="auto">{label}</strong>
          </div>
          <div className="review-stats">
            <div>
              <span>{t('backup.filesStat')}</span>
              <strong>{formatNumber(scanResult.plan.files.length, language)}</strong>
            </div>
            <div>
              <span>{t('backup.foldersStat')}</span>
              <strong>{formatNumber(scanResult.plan.directories.length, language)}</strong>
            </div>
            <div>
              <span>{t('backup.sizeStat')}</span>
              <strong>
                {formatBytes(
                  scanResult.plan.files.reduce((sum, file) => sum + file.size, 0),
                  language
                )}
              </strong>
            </div>
            <div>
              <span>{t('backup.excludedStat')}</span>
              <strong>
                {formatNumber(scanResult.excludedPattern + scanResult.excludedHidden, language)}
              </strong>
            </div>
          </div>
          {scanResult.excludedPattern + scanResult.excludedHidden > 0 ? (
            <p className="hint">
              {t('backup.excludedDetail', {
                pattern: formatNumber(scanResult.excludedPattern, language),
                hidden: formatNumber(scanResult.excludedHidden, language)
              })}
            </p>
          ) : null}
          <div className="review-sources">
            {scanResult.plan.roots.map((root) => (
              <span className="source-chip" key={root}>
                <Icon name="folder" size={13} />
                {root}
              </span>
            ))}
          </div>
          {scanResult.unreadable > 0 ? (
            <Alert tone="warning">{t('backup.warningUnreadable')}</Alert>
          ) : null}
          {scanResult.unsafeNames > 0 ? (
            <Alert tone="warning">{t('backup.warningUnsafe')}</Alert>
          ) : null}
          {scanResult.plan.files.length === 0 ? (
            <Alert tone="info" title={t('backup.noFilesTitle')}>
              {t('backup.noFilesBody')}
            </Alert>
          ) : null}
        </div>
      ) : null}

      {stage === 'storing' && scanResult ? (
        <ProgressPanel
          title={t('backup.storingTitle')}
          description={t('backup.storingBody')}
          label={t('backup.storingBytes')}
          percent={
            storeProgress
              ? storeProgress.bytesTotal > 0
                ? storeProgress.bytesDone / storeProgress.bytesTotal
                : storeProgress.filesTotal > 0
                  ? storeProgress.filesDone / storeProgress.filesTotal
                  : 1
              : null
          }
          detail={
            storeProgress
              ? `${formatNumber(storeProgress.filesDone, language)} / ${formatNumber(storeProgress.filesTotal, language)} ${t('backup.storingFiles')}`
              : undefined
          }
          currentPath={storeProgress?.currentPath || undefined}
          currentLabel={t('backup.currentFile')}
          cancelLabel={t('backup.cancelBackup')}
          onCancel={cancelOperation}
        />
      ) : null}

      {stage === 'done' && snapshot ? (
        <div className="backup-complete">
          <span className="result-icon result-success">
            <Icon name="checkCircle" size={32} />
          </span>
          <h3>{t('backup.completeTitle')}</h3>
          <p className="muted">{t('backup.completeBody')}</p>
          <div className="result-stats">
            <div>
              <span>{t('backup.completeFiles')}</span>
              <strong>{formatNumber(snapshot.fileCount, language)}</strong>
            </div>
            <div>
              <span>{t('backup.completeSize')}</span>
              <strong>{formatBytes(snapshot.logicalBytes, language)}</strong>
            </div>
            <div>
              <span>{t('backup.completeStored')}</span>
              <strong>{formatBytes(snapshot.storedBytes, language)}</strong>
            </div>
            <div>
              <span>{t('backup.completeDeduped')}</span>
              <strong>{formatBytes(snapshot.dedupedBytes, language)}</strong>
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  )
}
