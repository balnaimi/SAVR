import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { UpdateDownloadState, UpdateInfo } from '../../../shared/types'
import { Icon } from '../icons'
import { formatBytes } from '../lib'
import Modal from './Modal'

interface Props {
  update: UpdateInfo
  download: UpdateDownloadState
  installBlocked: boolean
  describe: (code?: string, detail?: string) => string
  onDismiss: () => void
  onDownload: () => void
  onCancel: () => void
  onInstall: () => void
  onShowFile: () => void
  onSource: () => void
}

export default function UpdateNotice({
  update,
  download,
  installBlocked,
  describe,
  onDismiss,
  onDownload,
  onCancel,
  onInstall,
  onShowFile,
  onSource
}: Props) {
  const { t } = useTranslation()
  const [confirmInstall, setConfirmInstall] = useState(false)

  const busy =
    download.status === 'downloading' ||
    download.status === 'verifying' ||
    download.status === 'installing'
  const canDownload = Boolean(update.url && update.checksumUrl && update.assetName)
  const error = download.error ? describe(download.error) : null
  const result = download.result
  const ready = download.status === 'ready' && result !== null
  const percent = download.progress?.percent ?? null

  return (
    <div className="update-notice">
      <div className="update-notice-head">
        <span className="update-notice-title">
          <Icon name="download" size={14} />
          {t('update.available')}
        </span>
        {!busy && (
          <button className="icon-btn" onClick={onDismiss} title={t('common.close')}>
            <Icon name="close" size={14} />
          </button>
        )}
      </div>

      <div className="update-notice-version">
        v{update.latestVersion}
        {update.size !== null && update.size > 0 && (
          <span className="update-notice-size">{formatBytes(update.size)}</span>
        )}
      </div>

      {(download.status === 'downloading' || download.status === 'verifying') && (
        <>
          {download.progress && (
            <div
              className="update-progress"
              role="progressbar"
              aria-label={
                download.status === 'verifying' ? t('update.verifying') : t('update.downloading')
              }
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent ?? undefined}
            >
              <div className="update-progress-fill" style={{ width: `${percent ?? 0}%` }} />
            </div>
          )}
          <div className="update-notice-status" role="status">
            {download.status === 'verifying' ? t('update.verifying') : t('update.downloading')}
            {download.status === 'downloading' && percent !== null && ` ${percent}%`}
          </div>
          <div className="update-notice-actions">
            <button className="update-notice-source" onClick={onCancel}>
              {t('common.cancel')}
            </button>
          </div>
        </>
      )}

      {download.status === 'installing' && (
        <div className="update-notice-status" role="status">
          {t('update.installing')}
        </div>
      )}

      {ready && result && (
        <>
          {error && (
            <div className="update-notice-error" role="alert">
              <Icon name="alert" size={14} />
              <span>{error}</span>
            </div>
          )}
          <div className="update-notice-verified">
            <Icon name="check-circle" size={14} />
            <span>{t('update.verified')}</span>
          </div>
          <div className="update-notice-file" title={result.path}>
            {result.fileName}
          </div>
          <div className="update-notice-actions">
            {result.canInstall && (
              <button
                className="update-notice-download"
                onClick={() => setConfirmInstall(true)}
                disabled={installBlocked}
                title={installBlocked ? t('update.installBusy') : undefined}
              >
                <Icon name="refresh" size={14} />
                {t('update.installRestart')}
              </button>
            )}
            <button className="update-notice-source" onClick={onShowFile}>
              <Icon name="folder" size={14} />
              {t('update.showFile')}
            </button>
          </div>
          {!result.canInstall && <div className="hint">{t('update.installUnavailable')}</div>}
          {update.sourceUrl && (
            <button className="update-notice-link" onClick={onSource}>
              {t('update.source')}
            </button>
          )}
        </>
      )}

      {!busy && !ready && (
        <>
          {error && (
            <div className="update-notice-error" role="alert">
              <Icon name="alert" size={14} />
              <span>{error}</span>
            </div>
          )}
          {canDownload ? (
            <div className="update-notice-actions">
              <button className="update-notice-download" onClick={onDownload}>
                <Icon name="download" size={14} />
                {download.status === 'error' ? t('common2.retry') : t('update.download')}
              </button>
              {update.sourceUrl && (
                <button className="update-notice-source" onClick={onSource}>
                  {t('update.source')}
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="update-notice-status">{t('update.downloadUnavailable')}</div>
              {update.sourceUrl && (
                <div className="update-notice-actions">
                  <button className="update-notice-source" onClick={onSource}>
                    {t('update.source')}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {confirmInstall && result && (
        <Modal
          title={t('update.installTitle')}
          onClose={() => setConfirmInstall(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setConfirmInstall(false)}>
                {t('common.cancel')}
              </button>
              <button
                className="btn btn-primary"
                disabled={installBlocked}
                title={installBlocked ? t('update.installBusy') : undefined}
                onClick={() => {
                  setConfirmInstall(false)
                  onInstall()
                }}
              >
                <Icon name="refresh" size={15} />
                {t('update.installConfirm')}
              </button>
            </>
          }
        >
          <div className="notice good">
            <Icon name="check-circle" size={16} />
            <div>{t('update.verified')}</div>
          </div>
          <div>{t('update.installBody', { version: update.latestVersion })}</div>
        </Modal>
      )}
    </div>
  )
}
