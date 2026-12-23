import { useTranslation } from 'react-i18next'
import type { JobProgress, JobResult } from '../../../shared/types'
import { formatBytes, formatDuration, shortenPath } from '../lib'
import { Icon } from '../icons'

interface Props {
  progress: JobProgress
  setName?: string
  onCancel?: (jobId: string) => void
}

/**
 * Live view of a running job.
 *
 * Three phases are shown explicitly because they look very different: the scan has no
 * known total (counter only, indeterminate bar), the transfer can report a percentage,
 * and a short transfer produces no restic status records at all, so the card stays
 * visible with an indeterminate bar until the summary arrives.
 */
export default function JobProgressCard({ progress, setName, onCancel }: Props) {
  const { t } = useTranslation()

  const phase = progress.phase ?? 'transfer'
  const kindLabel =
    progress.kind === 'restore'
      ? t('job.restoring')
      : progress.kind === 'check'
        ? t('job.checking')
        : phase === 'scan'
          ? t('job.scanning')
          : t('job.backingUp')

  // The shell shows a placeholder job the moment the button is pressed, before the first
  // real report arrives; that state says "starting" instead of showing misleading zeros.
  const starting =
    progress.jobId.startsWith('pending-') || (phase === 'scan' && progress.filesDone === 0)

  // A transfer that has not reported a single status record yet is indeterminate.
  const hasTransferDetail =
    progress.totalFiles > 0 && (progress.filesDone > 0 || progress.percent > 0)
  const indeterminate = phase === 'scan' || progress.kind === 'check' || !hasTransferDetail

  const percent = phase === 'scan' ? 0 : Math.min(100, Math.max(0, progress.percent))
  const barWidth = indeterminate ? 100 : Math.max(2, percent)

  return (
    <div className="card job-card">
      <div className="job-head">
        <div className="card-title">
          <Icon name={progress.kind === 'restore' ? 'download' : 'shield'} size={16} />
          {kindLabel}
          {setName ? <span className="job-set">{setName}</span> : null}
        </div>
        <div className="job-head-actions">
          <span className="job-elapsed">
            <Icon name="clock" size={13} />
            {formatDuration(progress.secondsElapsed)}
          </span>
          {onCancel && (
            <button className="btn btn-secondary btn-sm" onClick={() => onCancel(progress.jobId)}>
              <Icon name="x-circle" size={14} />
              {t('common.cancel')}
            </button>
          )}
        </div>
      </div>

      <div className={'progress' + (indeterminate ? ' indeterminate' : '')}>
        <div className="progress-bar" style={{ width: `${barWidth}%` }} />
      </div>

      {phase === 'scan' && starting ? (
        <div className="job-meta">
          <span className="muted">{t('job.starting')}</span>
        </div>
      ) : phase === 'scan' ? (
        <div className="job-meta">
          <span className="job-figure">
            <strong>{progress.scanned ?? 0}</strong> {t('job.inspected')}
          </span>
          <span className="job-figure">
            <strong>{progress.filesDone}</strong> {t('job.selected')}
          </span>
          <span className="job-figure">{formatBytes(progress.bytesDone)}</span>
          <span className="muted">{t('job.scanNote')}</span>
        </div>
      ) : (
        <div className="job-meta">
          {!indeterminate && <span className="mono">{percent.toFixed(1)}%</span>}
          {progress.totalFiles > 0 && (
            <span>
              {t('job.filesOf', { done: progress.filesDone, total: progress.totalFiles })}
            </span>
          )}
          {progress.bytesDone > 0 && (
            <span>
              {t('job.ofBytes', {
                done: formatBytes(progress.bytesDone),
                total: formatBytes(progress.totalBytes)
              })}
            </span>
          )}
          {progress.secondsRemaining > 1 && (
            <span>{t('job.remaining', { time: formatDuration(progress.secondsRemaining) })}</span>
          )}
          {progress.errorCount > 0 && (
            <span className="danger-text">{t('job.errors', { count: progress.errorCount })}</span>
          )}
          {indeterminate && <span className="muted">{t('job.preparing')}</span>}
        </div>
      )}

      {progress.currentFiles.length > 0 && (
        <div className="job-current mono" title={progress.currentFiles[0]}>
          {shortenPath(progress.currentFiles[0], 5)}
        </div>
      )}
    </div>
  )
}

interface ResultProps {
  result: JobResult
  onDismiss: () => void
}

/** Persistent banner for the last finished job, so a fast run still leaves a trace. */
export function JobResultCard({ result, onDismiss }: ResultProps) {
  const { t } = useTranslation()
  const summary = result.summary
  const added = summary?.dataAdded ?? 0
  const processed = summary?.totalBytesProcessed ?? 0
  const savedPercent = processed > 0 ? Math.max(0, Math.round((1 - added / processed) * 100)) : null

  const tone = result.status === 'done' ? 'good' : result.status === 'failed' ? 'warn' : 'info'
  const icon =
    result.status === 'done' ? 'check-circle' : result.status === 'failed' ? 'alert' : 'info'

  return (
    <div className={'notice ' + tone + ' job-result'}>
      <Icon name={icon} size={16} />
      <div className="job-result-body">
        <div className="job-result-title">
          {result.kind === 'restore' ? t('job.restoring') : t('job.backingUp')}
          {result.setName ? ` — ${result.setName}` : ''}
          {': '}
          {result.status === 'done'
            ? t('job.done')
            : result.status === 'cancelled'
              ? t('job.cancelled')
              : t('job.failed')}
        </div>
        {summary && result.status === 'done' && (
          <div className="job-meta">
            <span>{t('job.resultFiles', { count: summary.totalFilesProcessed })}</span>
            <span>{t('job.resultAdded', { size: formatBytes(added) })}</span>
            {savedPercent !== null && (
              <span className="green-text">{t('job.resultSaved', { percent: savedPercent })}</span>
            )}
          </div>
        )}
        {result.status === 'failed' && result.errorLines.length > 0 && (
          <div className="mono small">{result.errorLines[0]}</div>
        )}
      </div>
      <button className="icon-btn" onClick={onDismiss} title={t('common.close')}>
        <Icon name="close" size={14} />
      </button>
    </div>
  )
}
