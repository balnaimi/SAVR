import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/i18n'
import { useErrorText } from '@/hooks/useErrorText'
import { useToast } from '@/components/ToastProvider'
import { Alert } from '@/components/Alert'
import { Icon, Spinner } from '@/components/Icon'
import { Modal } from '@/components/Modal'
import { ProgressPanel } from '@/components/ProgressPanel'
import {
  downloadBytes,
  pickDirectory,
  requestReadWritePermission,
  supportsDirectoryPicker
} from '@/lib/browser'
import { isAbortError } from '@/lib/errors'
import { formatBytes, formatNumber } from '@/lib/format'
import { createFileSystemRestoreDestination } from '@/lib/fsRestore'
import { withExclusiveLock } from '@/lib/locks'
import { createZipFromSelection, restoreToDirectory } from '@/lib/restore'
import {
  MAX_ZIP_BYTES,
  type Bytes,
  type RestoreProgress,
  type RestoreResult,
  type RestoreSelection,
  type Snapshot
} from '@/lib/types'
import type { VaultSession } from '@/lib/vault'

interface RestoreDialogProps {
  session: VaultSession
  snapshot: Snapshot
  scope: 'all' | 'selection'
  selection: RestoreSelection
  onClose: () => void
}

interface ZipResult {
  filename: string
  bytes: Bytes
  fileCount: number
  totalBytes: number
}

type Phase = 'setup' | 'working' | 'done'

export function RestoreDialog({
  session,
  snapshot,
  scope,
  selection,
  onClose
}: RestoreDialogProps) {
  const { t, language } = useI18n()
  const describeError = useErrorText()
  const { notify } = useToast()
  const canFolder = supportsDirectoryPicker()
  const tooLargeForZip = selection.totalBytes > MAX_ZIP_BYTES
  const [phase, setPhase] = useState<Phase>('setup')
  const [mode, setMode] = useState<'folder' | 'zip'>('folder')
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null>(null)
  const [skipExisting, setSkipExisting] = useState(true)
  const [picking, setPicking] = useState(false)
  const [progress, setProgress] = useState<RestoreProgress | null>(null)
  const [result, setResult] = useState<RestoreResult | null>(null)
  const [zipResult, setZipResult] = useState<ZipResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const lastProgressAt = useRef(0)

  useEffect(
    () => () => {
      abortRef.current?.abort()
    },
    []
  )

  const reportProgress = (next: RestoreProgress): void => {
    const now = performance.now()
    if (now - lastProgressAt.current < 80) return
    lastProgressAt.current = now
    setProgress(next)
  }

  const chooseFolder = async (): Promise<void> => {
    setError(null)
    setPicking(true)
    try {
      const handle = await pickDirectory({ mode: 'readwrite', id: 'savr-restore' })
      if (!handle) return
      if (!(await requestReadWritePermission(handle))) {
        setError(t('restore.requirementsFolder'))
        return
      }
      setFolder(handle)
    } catch (caught) {
      setError(describeError(caught))
    } finally {
      setPicking(false)
    }
  }

  const startFolder = async (): Promise<void> => {
    if (!folder) {
      setError(t('restore.requirementsFolder'))
      return
    }
    setMode('folder')
    setError(null)
    setProgress(null)
    setPhase('working')
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const restored = await withExclusiveLock('vault', () =>
        restoreToDirectory(session, selection, createFileSystemRestoreDestination(folder), {
          skipExisting,
          signal: controller.signal,
          onProgress: reportProgress
        })
      )
      setResult(restored)
      setPhase('done')
    } catch (caught) {
      setPhase('setup')
      if (isAbortError(caught) || (caught instanceof Error && caught.name === 'AbortError')) {
        notify(t('errors.aborted'), 'info')
      } else {
        setError(describeError(caught))
      }
    } finally {
      abortRef.current = null
    }
  }

  const startZip = async (): Promise<void> => {
    if (tooLargeForZip) {
      setError(t('restore.errorZipTooLarge'))
      return
    }
    setMode('zip')
    setError(null)
    setProgress(null)
    setPhase('working')
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const zip = await withExclusiveLock('vault', () =>
        createZipFromSelection(session, selection, {
          label: snapshot.label,
          signal: controller.signal,
          onProgress: reportProgress
        })
      )
      downloadBytes(zip.bytes, zip.filename, 'application/zip')
      setZipResult(zip)
      setPhase('done')
    } catch (caught) {
      setPhase('setup')
      if (isAbortError(caught) || (caught instanceof Error && caught.name === 'AbortError')) {
        notify(t('errors.aborted'), 'info')
      } else {
        setError(describeError(caught))
      }
    } finally {
      abortRef.current = null
    }
  }

  const downloadAgain = (): void => {
    if (!zipResult) return
    downloadBytes(zipResult.bytes, zipResult.filename, 'application/zip')
  }

  const percent = ((): number | null => {
    if (!progress) return null
    if (progress.bytesTotal > 0) return progress.bytesDone / progress.bytesTotal
    if (progress.filesTotal > 0) return progress.filesDone / progress.filesTotal
    return 1
  })()

  return (
    <Modal
      title={t('restore.title')}
      description={t('restore.fromSnapshot', { label: snapshot.label })}
      onClose={onClose}
      size="md"
      dismissible={phase !== 'working'}
      hideClose={phase === 'working'}
    >
      {phase === 'working' ? (
        <ProgressPanel
          title={mode === 'folder' ? t('restore.workingFolder') : t('restore.workingZip')}
          description={t('restore.workingBody')}
          label={t('restore.progressBytes')}
          percent={percent}
          detail={
            progress
              ? `${formatBytes(progress.bytesDone, language)} / ${formatBytes(progress.bytesTotal, language)}`
              : undefined
          }
          currentPath={progress?.currentPath || undefined}
          currentLabel={t('restore.progressCurrent')}
          cancelLabel={t('restore.cancel')}
          onCancel={() => abortRef.current?.abort()}
        />
      ) : phase === 'done' ? (
        <div className="restore-complete">
          <span className="result-icon result-success">
            <Icon name="checkCircle" size={32} />
          </span>
          {zipResult ? (
            <>
              <h3>{t('restore.zipComplete')}</h3>
              <p className="muted">{t('restore.zipDownloaded')}</p>
              <div className="result-stats">
                <div>
                  <span>{t('restore.zipFileCount')}</span>
                  <strong>{formatNumber(zipResult.fileCount, language)}</strong>
                </div>
                <div>
                  <span>{t('restore.zipSize')}</span>
                  <strong>{formatBytes(zipResult.bytes.length, language)}</strong>
                </div>
              </div>
              <div className="result-actions">
                <button type="button" className="button button-secondary" onClick={downloadAgain}>
                  <Icon name="download" size={17} />
                  {t('restore.downloadAgain')}
                </button>
                <button type="button" className="button button-primary" onClick={onClose}>
                  {t('restore.done')}
                </button>
              </div>
            </>
          ) : result ? (
            <>
              <h3>{t('restore.complete')}</h3>
              <div className="result-stats">
                <div>
                  <span>{t('restore.filesRestored')}</span>
                  <strong>{formatNumber(result.filesRestored, language)}</strong>
                </div>
                <div>
                  <span>{t('restore.filesSkipped')}</span>
                  <strong>{formatNumber(result.filesSkipped, language)}</strong>
                </div>
                <div>
                  <span>{t('restore.bytesRestored')}</span>
                  <strong>{formatBytes(result.bytesRestored, language)}</strong>
                </div>
              </div>
              <div className="result-actions">
                <button type="button" className="button button-primary" onClick={onClose}>
                  {t('restore.done')}
                </button>
              </div>
            </>
          ) : null}
        </div>
      ) : (
        <div className="restore-setup">
          {error ? <Alert tone="error">{error}</Alert> : null}
          <div className="restore-scope">
            <span className="restore-scope-icon">
              <Icon name={scope === 'all' ? 'archive' : 'check'} size={19} />
            </span>
            <div>
              <strong>
                {scope === 'all'
                  ? t('restore.wholeSnapshot')
                  : t('restore.selectedFiles', {
                      count: formatNumber(selection.files.length, language)
                    })}
              </strong>
              <p>{scope === 'all' ? t('restore.scopeAll') : t('restore.scopeSelection')}</p>
            </div>
          </div>

          <div className="restore-methods">
            <section className={`restore-method${canFolder ? '' : ' restore-method-disabled'}`}>
              <span className="restore-method-icon">
                <Icon name="folderOpen" size={23} />
              </span>
              <h3>{t('restore.toFolder')}</h3>
              <p>{canFolder ? t('restore.toFolderBody') : t('restore.folderUnavailable')}</p>
              {canFolder ? (
                <>
                  <div className="restore-folder-row">
                    <button
                      type="button"
                      className="button button-secondary button-sm"
                      onClick={() => void chooseFolder()}
                      disabled={picking}
                    >
                      {picking ? <Spinner /> : <Icon name="folder" size={16} />}
                      {t('restore.chooseFolder')}
                    </button>
                    <span className={folder ? 'location-folder' : 'hint'}>
                      {folder ? (
                        <>
                          <span className="location-folder-label">
                            {t('restore.folderChosen')}:
                          </span>{' '}
                          <span className="mono" dir="ltr">
                            {folder.name}
                          </span>
                        </>
                      ) : (
                        t('restore.folderNotChosen')
                      )}
                    </span>
                  </div>
                  <label className="checkbox-field">
                    <input
                      type="checkbox"
                      checked={skipExisting}
                      onChange={(event) => setSkipExisting(event.target.checked)}
                    />
                    <span>
                      <strong>{t('restore.skipExisting')}</strong>
                      <small>{t('restore.skipExistingHint')}</small>
                    </span>
                  </label>
                  <button
                    type="button"
                    className="button button-primary button-block"
                    onClick={() => void startFolder()}
                    disabled={!folder || picking}
                  >
                    <Icon name="restore" size={17} />
                    {t('restore.startFolder')}
                  </button>
                </>
              ) : null}
            </section>

            <section
              className={`restore-method${tooLargeForZip ? ' restore-method-disabled' : ''}`}
            >
              <span className="restore-method-icon">
                <Icon name="download" size={23} />
              </span>
              <h3>{t('restore.zip')}</h3>
              <p>{tooLargeForZip ? t('restore.zipDisabled') : t('restore.zipBody')}</p>
              <button
                type="button"
                className="button button-primary button-block"
                onClick={() => void startZip()}
                disabled={tooLargeForZip}
              >
                <Icon name="download" size={17} />
                {t('restore.startZip')}
              </button>
            </section>
          </div>
        </div>
      )}
    </Modal>
  )
}
