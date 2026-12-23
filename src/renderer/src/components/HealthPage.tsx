import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BackupSet, HealthReport, JobProgress, Language } from '../../../shared/types'
import { Icon } from '../icons'
import { formatDateTime } from '../lib'
import JobProgressCard from './JobProgressCard'

interface Props {
  sets: BackupSet[]
  language: Language
  notify: (message: string) => void
  onRetentionChanged: () => Promise<void>
  progress: JobProgress | null
  progressSetName?: string
  onCancel: (jobId: string) => void
}

export default function HealthPage({
  sets,
  language,
  notify,
  onRetentionChanged,
  progress,
  progressSetName,
  onCancel
}: Props) {
  const { t } = useTranslation()
  const [report, setReport] = useState<HealthReport | null>(null)
  const [checking, setChecking] = useState(false)
  const [withData, setWithData] = useState(false)
  const [retentionResult, setRetentionResult] = useState<Record<string, string[]>>({})
  const [busySet, setBusySet] = useState<string | null>(null)

  const runCheck = async (): Promise<void> => {
    setChecking(true)
    try {
      const result = await window.api.checkHealth(withData ? '5%' : null)
      if (!result.ok || !result.data) throw new Error(result.error)
      setReport(result.data)
      if (!result.data.ok) notify(t('health.failed'))
      else notify(t('health.ok'))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setChecking(false)
    }
  }

  const runRetention = async (set: BackupSet, dryRun: boolean): Promise<void> => {
    setBusySet(set.id)
    try {
      const result = await window.api.applyRetention({ setId: set.id, dryRun })
      if (!result.ok || !result.data) throw new Error(result.error)
      setRetentionResult((previous) => ({ ...previous, [set.id]: result.data?.removed ?? [] }))
      if (!dryRun) {
        notify(
          result.data.removed.length > 0
            ? t('snapshots.retentionApplied', { count: result.data.removed.length })
            : t('snapshots.retentionNone')
        )
        await onRetentionChanged()
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusySet(null)
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">{t('health.title')}</div>
          <div className="page-subtitle">{t('health.subtitle')}</div>
        </div>
        <div className="toolbar-row">
          <label className="check">
            <input
              type="checkbox"
              checked={withData}
              onChange={(event) => setWithData(event.target.checked)}
            />
            {t('health.checkWithData')}
          </label>
          <button className="btn btn-primary" onClick={() => void runCheck()} disabled={checking}>
            <Icon name="shield" size={16} />
            {checking ? t('health.checking') : t('health.check')}
          </button>
        </div>
      </div>

      <div className="settings-content">
        {progress && (
          <JobProgressCard progress={progress} setName={progressSetName} onCancel={onCancel} />
        )}

        <div className="card">
          <div className="card-title">
            <Icon name="activity" size={16} />
            {t('health.lastCheck')}
          </div>
          {!report ? (
            <div className="hint">{t('health.never')}</div>
          ) : (
            <>
              <div className="detail-grid">
                <div className="detail-item">
                  <div className="label">{t('common2.date')}</div>
                  <div className="value mono">{formatDateTime(report.checkedAt, language)}</div>
                </div>
                <div className="detail-item">
                  <div className="label">{t('common.status')}</div>
                  <div className="value">
                    <span className={'badge ' + (report.ok ? 'green' : 'red')}>
                      {report.ok ? t('health.ok') : t('health.failed')}
                    </span>
                  </div>
                </div>
                {report.readDataSubset && (
                  <div className="detail-item">
                    <div className="label">{t('health.checkWithData')}</div>
                    <div className="value mono">{report.readDataSubset}</div>
                  </div>
                )}
              </div>
              {report.errors.length > 0 && (
                <div className="notice warn">
                  <Icon name="alert" size={16} />
                  <div>
                    <div>{t('health.errors')}</div>
                    <ul className="plain-list">
                      {report.errors.map((error) => (
                        <li key={error} className="mono small">
                          {error}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
              {report.suggestion === 'repair-index' && (
                <div className="notice warn">
                  <Icon name="alert" size={16} />
                  <div>{t('health.suggestionIndex')}</div>
                </div>
              )}
              {report.suggestion === 'prune' && (
                <div className="notice info">
                  <Icon name="info" size={16} />
                  <div>{t('health.suggestionPrune')}</div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="card">
          <div className="card-title">
            <Icon name="archive" size={16} />
            {t('health.retention')}
          </div>
          {sets.length === 0 ? (
            <div className="hint">{t('sets.empty')}</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('common.name')}</th>
                    <th>{t('sets.retention')}</th>
                    <th>{t('snapshots.retentionPreview')}</th>
                    <th className="right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sets.map((set) => {
                    const preview = retentionResult[set.id]
                    return (
                      <tr key={set.id}>
                        <td className="cell-name">{set.name}</td>
                        <td className="cell-mono">
                          {t('health.policy', {
                            last: set.retention.keepLast,
                            daily: set.retention.keepDaily,
                            weekly: set.retention.keepWeekly,
                            monthly: set.retention.keepMonthly
                          })}
                        </td>
                        <td className="cell-mono">
                          {preview === undefined
                            ? '—'
                            : preview.length === 0
                              ? t('health.removedNone')
                              : preview.join(', ')}
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              className="btn btn-secondary btn-sm"
                              disabled={busySet === set.id}
                              onClick={() => void runRetention(set, true)}
                            >
                              <Icon name="eye" size={14} />
                              {t('health.preview')}
                            </button>
                            <button
                              className="btn btn-danger btn-sm"
                              disabled={busySet === set.id || !preview || preview.length === 0}
                              onClick={() => void runRetention(set, false)}
                            >
                              <Icon name="trash" size={14} />
                              {t('health.apply')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
