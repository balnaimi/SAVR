import { useI18n } from '@/i18n'
import { formatDateTime, formatDuration, formatNumber } from '@/lib/format'
import type { VerificationSummary } from '@/lib/types'
import { Icon } from './Icon'
import { Modal } from './Modal'

interface VerificationResultDialogProps {
  mode: 'vault' | 'snapshot'
  result: VerificationSummary
  snapshotLabel?: string
  onClose: () => void
}

export function VerificationResultDialog({
  mode,
  result,
  snapshotLabel,
  onClose
}: VerificationResultDialogProps) {
  const { t, language } = useI18n()
  return (
    <Modal
      title={mode === 'vault' ? t('verify.resultTitle') : t('verify.resultSnapshotTitle')}
      onClose={onClose}
      size="sm"
      footer={
        <button type="button" className="button button-primary" onClick={onClose}>
          {t('verify.close')}
        </button>
      }
    >
      <div className="verification-result">
        <span className={`result-icon ${result.ok ? 'result-success' : 'result-failure'}`}>
          <Icon name={result.ok ? 'checkCircle' : 'alertTriangle'} size={32} />
        </span>
        <h3>{result.ok ? t('verify.passed') : t('verify.failed')}</h3>
        <p className="muted">
          {t('verify.checkedAt', { date: formatDateTime(result.checkedAt, language) })}
        </p>
        {snapshotLabel ? (
          <p className="verification-snapshot">
            <span>{t('verify.label')}</span>
            <strong dir="auto">{snapshotLabel}</strong>
          </p>
        ) : null}
        <p className="muted">{result.ok ? t('verify.summaryOk') : t('verify.summaryFailed')}</p>
        <div className="verify-stat-grid verify-stat-grid-compact">
          <div>
            <span>{t('verify.objects')}</span>
            <strong>{formatNumber(result.objectsChecked, language)}</strong>
          </div>
          <div>
            <span>{t('verify.chunks')}</span>
            <strong>{formatNumber(result.chunksChecked, language)}</strong>
          </div>
          <div>
            <span>{t('verify.snapshots')}</span>
            <strong>{formatNumber(result.snapshotsChecked, language)}</strong>
          </div>
          <div>
            <span>{t('verify.duration')}</span>
            <strong>{formatDuration(result.durationMs, language)}</strong>
          </div>
          <div>
            <span>{t('verify.resultErrors')}</span>
            <strong>{formatNumber(result.errorCount, language)}</strong>
          </div>
        </div>
        {result.errors.length > 0 ? (
          <div className="verify-errors">
            <h4>{t('verify.errorList')}</h4>
            <ul className="error-list">
              {result.errors.map((error, index) => (
                <li key={`${index}-${error}`}>
                  <code dir="ltr">{error}</code>
                </li>
              ))}
            </ul>
            {result.errorCount > result.errors.length ? (
              <p className="hint">
                {t('verify.moreErrors', {
                  shown: formatNumber(result.errors.length, language),
                  total: formatNumber(result.errorCount, language)
                })}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="hint">{t('verify.noErrors')}</p>
        )}
      </div>
    </Modal>
  )
}
