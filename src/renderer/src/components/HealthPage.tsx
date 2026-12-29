import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  BackupSet,
  HealthReport,
  InterfaceMode,
  JobProgress,
  Language,
  MaintenanceState
} from '../../../shared/types'
import { Icon } from '../icons'
import { formatBytes, formatDateTime, formatNumber } from '../lib'
import MaintenancePanel from './MaintenancePanel'
import JobProgressCard from './JobProgressCard'

interface Props {
  repositoryId: string | null
  sets: BackupSet[]
  language: Language
  notify: (message: string) => void
  describe: (code?: string, detail?: string) => string
  onRetentionChanged: () => Promise<void>
  interfaceMode: InterfaceMode
  progress: JobProgress | null
  progressSetName?: string
  onCancel: (jobId: string) => void
}

export default function HealthPage({
  repositoryId,
  sets,
  language,
  notify,
  describe,
  onRetentionChanged,
  interfaceMode,
  progress,
  progressSetName,
  onCancel
}: Props) {
  const { t } = useTranslation()
  const simple = interfaceMode === 'simple'
  const subtitle = simple ? t('health.simpleSubtitle') : t('health.subtitle')
  const [report, setReport] = useState<HealthReport | null>(null)
  const [checking, setChecking] = useState(false)
  const [withData, setWithData] = useState(false)
  const [retentionResult, setRetentionResult] = useState<Record<string, string[]>>({})
  const [busySet, setBusySet] = useState<string | null>(null)
  const [maintenance, setMaintenance] = useState<MaintenanceState | null>(null)
  const [drilling, setDrilling] = useState(false)

  const loadMaintenance = useCallback(async (): Promise<void> => {
    if (!repositoryId) {
      setMaintenance(null)
      setReport(null)
      return
    }
    const result = await window.api.maintenanceState(repositoryId)
    if (result.ok && result.data) {
      setMaintenance(result.data)
      setReport(result.data.lastCheck)
    }
  }, [repositoryId])

  useEffect(() => {
    setReport(null)
    setRetentionResult({})
    setMaintenance(null)
    void loadMaintenance()
  }, [loadMaintenance])

  const applyMaintenanceState = useCallback((next: MaintenanceState): void => {
    setMaintenance(next)
    setReport(next.lastCheck)
  }, [])

  const runCheck = async (): Promise<void> => {
    setChecking(true)
    try {
      const result = await window.api.checkHealth(withData ? '5%' : null, repositoryId ?? undefined)
      if (!result.ok || !result.data) {
        throw new Error(describe(result.error, result.detail))
      }
      setReport(result.data)
      await loadMaintenance()
      if (!result.data.ok) notify(t('health.failed'))
      else notify(t('health.ok'))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setChecking(false)
    }
  }

  const runDrill = async (): Promise<void> => {
    if (!repositoryId) return
    setDrilling(true)
    try {
      const result = await window.api.runRestoreDrill(repositoryId)
      if (!result.ok || !result.data) {
        throw new Error(describe(result.error, result.detail))
      }
      notify(result.data.ok ? t('health.drillPassed') : t('health.drillFailed'))
      await loadMaintenance()
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setDrilling(false)
    }
  }

  const runRetention = async (set: BackupSet, dryRun: boolean): Promise<void> => {
    setBusySet(set.id)
    try {
      const result = await window.api.applyRetention({ setId: set.id, dryRun })
      if (!result.ok || !result.data) {
        throw new Error(describe(result.error, result.detail))
      }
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
          <div className="page-subtitle">{subtitle}</div>
        </div>
        <div className="toolbar-row">
          {!simple && (
            <label className="check">
              <input
                type="checkbox"
                checked={withData}
                onChange={(event) => setWithData(event.target.checked)}
              />
              {t('health.checkWithData')}
            </label>
          )}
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
                {!simple && report.readDataSubset && (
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
            <Icon name="shield" size={16} />
            {t('health.drillTitle')}
          </div>
          <div className="card-desc">{t('health.drillDesc')}</div>
          <div className="toolbar-row">
            <button
              className="btn btn-primary"
              onClick={() => void runDrill()}
              disabled={drilling || !repositoryId}
            >
              <Icon name="play" size={15} />
              {drilling ? t('health.drillRunning') : t('health.drillRun')}
            </button>
          </div>

          {!maintenance?.lastDrill ? (
            <div className="hint" style={{ marginTop: 14 }}>
              {t('health.drillNever')}
            </div>
          ) : (
            <>
              <div className="detail-grid" style={{ marginTop: 18 }}>
                <div className="detail-item">
                  <div className="label">{t('common2.date')}</div>
                  <div className="value mono">
                    {formatDateTime(maintenance.lastDrill.finishedAt, language)}
                  </div>
                </div>
                <div className="detail-item">
                  <div className="label">{t('common.status')}</div>
                  <div className="value">
                    <span className={'badge ' + (maintenance.lastDrill.ok ? 'green' : 'red')}>
                      {maintenance.lastDrill.ok
                        ? t('health.maintenancePassed')
                        : t('health.maintenanceFailedShort')}
                    </span>
                  </div>
                </div>
                {!simple && (
                  <>
                    <div className="detail-item">
                      <div className="label">{t('health.drillSnapshot')}</div>
                      <div className="value mono">
                        {maintenance.lastDrill.snapshotShortId ?? '—'}
                      </div>
                    </div>
                    <div className="detail-item">
                      <div className="label">{t('health.drillFiles')}</div>
                      <div className="value mono">
                        {formatNumber(maintenance.lastDrill.filesChecked, language)}
                      </div>
                    </div>
                    <div className="detail-item">
                      <div className="label">{t('health.drillBytes')}</div>
                      <div className="value mono">
                        {formatBytes(maintenance.lastDrill.bytesChecked)}
                      </div>
                    </div>
                  </>
                )}
              </div>
              {maintenance.lastDrill.errors.length > 0 && (
                <div className="notice warn">
                  <Icon name="alert" size={16} />
                  <div>
                    <div>{t('health.drillErrors')}</div>
                    <ul className="plain-list">
                      {maintenance.lastDrill.errors.map((error) => (
                        <li key={error} className="mono small">
                          {error}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {!simple && maintenance && repositoryId && (
          <MaintenancePanel
            key={repositoryId}
            repositoryId={repositoryId}
            state={maintenance}
            language={language}
            notify={notify}
            describe={describe}
            onState={applyMaintenanceState}
          />
        )}

        {!simple && (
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
        )}
      </div>
    </>
  )
}
