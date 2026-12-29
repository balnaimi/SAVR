import { useTranslation } from 'react-i18next'
import type {
  AppState,
  BackupSet,
  HistoryEntry,
  InterfaceMode,
  JobProgress,
  JobResult,
  RepositoryStats
} from '../../../shared/types'
import { Icon } from '../icons'
import { ageLabel, dedupSavingsPercent, formatBytes, formatDateTime, formatNumber } from '../lib'
import JobProgressCard, { JobResultCard } from './JobProgressCard'

interface Props {
  state: AppState
  sets: BackupSet[]
  history: HistoryEntry[]
  stats: RepositoryStats | null
  progress: JobProgress | null
  progressSetName?: string
  lastResult: JobResult | null
  onDismissResult: () => void
  busySetId: string | null
  interfaceMode: InterfaceMode
  statuses: Record<
    string,
    { lastSuccessAt: string | null; stale: boolean; lastStatus: string | null }
  >
  onRun: (setId: string) => void
  onCancel: (jobId: string) => void
  onNavigate: (page: 'sets' | 'history') => void
}

export default function HomePage({
  state,
  sets,
  history,
  stats,
  progress,
  progressSetName,
  lastResult,
  onDismissResult,
  busySetId,
  interfaceMode,
  statuses,
  onRun,
  onCancel,
  onNavigate
}: Props) {
  const { t } = useTranslation()
  const language = state.settings.language
  const simple = interfaceMode === 'simple'

  const successfulRuns = history.filter((entry) => entry.status === 'done')
  const savedPercent = dedupSavingsPercent(successfulRuns)

  const lastRun = history.length > 0 ? history[0] : null
  const runningSet = busySetId ? (sets.find((set) => set.id === busySetId) ?? null) : null
  const staleSets = sets.filter((set) => statuses[set.id]?.stale === true)

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">{t('home.title')}</div>
          <div className="page-subtitle">{t('home.subtitle')}</div>
        </div>
        {sets.length > 0 && (
          <div className="toolbar-row">
            <select
              className="filter-select"
              value={runningSet?.id ?? sets[0]?.id ?? ''}
              disabled={progress !== null}
              onChange={(event) => onRun(event.target.value)}
            >
              {sets.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.name}
                </option>
              ))}
            </select>
            <button
              className="btn btn-primary"
              disabled={progress !== null}
              onClick={() => onRun(runningSet?.id ?? sets[0].id)}
            >
              <Icon name="shield" size={16} />
              {t('home.backupNow')}
            </button>
          </div>
        )}
      </div>

      <div className={'stats' + (simple ? ' stats-simple' : '')}>
        <div className="stat-card">
          <div className="stat-label">{t('home.statSnapshots')}</div>
          <div className="stat-value">
            {stats ? formatNumber(stats.snapshotsCount, language) : '—'}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">{t('home.statStored')}</div>
          <div className="stat-value blue">{stats ? formatBytes(stats.totalSize) : '—'}</div>
        </div>
        {!simple && (
          <div className="stat-card">
            <div className="stat-label">{t('home.statSaved')}</div>
            <div className="stat-value green">
              {savedPercent !== null ? `${formatNumber(savedPercent, language)}%` : '—'}
            </div>
          </div>
        )}
        <div className="stat-card">
          <div className="stat-label">{t('home.statSets')}</div>
          <div className="stat-value">{formatNumber(sets.length, language)}</div>
        </div>
      </div>

      <div className="settings-content">
        {staleSets.length > 0 && !progress && (
          <div className="notice warn">
            <Icon name="alert" size={16} />
            <div className="job-result-body">
              <div className="job-result-title">
                {t('home.staleTitle', { count: staleSets.length })}
              </div>
              <div className="job-meta">
                {staleSets.map((set) => (
                  <span key={set.id}>
                    {set.name}: {ageLabel(statuses[set.id]?.lastSuccessAt ?? null, t, language)}
                  </span>
                ))}
              </div>
            </div>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => onNavigate(simple ? 'sets' : 'history')}
            >
              <Icon name={simple ? 'layers' : 'activity'} size={14} />
              {simple ? t('home.goToSets') : t('nav.history')}
            </button>
          </div>
        )}

        {progress ? (
          <JobProgressCard progress={progress} setName={progressSetName} onCancel={onCancel} />
        ) : (
          lastResult && <JobResultCard result={lastResult} onDismiss={onDismissResult} />
        )}

        {sets.length === 0 && (
          <div className="empty">
            <div className="empty-icon">
              <Icon name="layers" size={24} />
            </div>
            <div className="empty-title">{t('home.noSets')}</div>
            <button className="btn btn-primary" onClick={() => onNavigate('sets')}>
              <Icon name="plus" size={16} />
              {t('home.goToSets')}
            </button>
          </div>
        )}

        {sets.length > 0 && (
          <div className="card">
            <div className="card-title">
              <Icon name="clock" size={16} />
              {t('home.lastRun')}
            </div>
            {lastRun ? (
              <div className="detail-grid">
                <div className="detail-item">
                  <div className="label">{t('common.name')}</div>
                  <div className="value">{lastRun.setName ?? '—'}</div>
                </div>
                <div className="detail-item">
                  <div className="label">{t('snapshots.time')}</div>
                  <div className="value mono">{formatDateTime(lastRun.finishedAt, language)}</div>
                </div>
                {!simple && (
                  <>
                    <div className="detail-item">
                      <div className="label">{t('snapshots.files')}</div>
                      <div className="value mono">
                        {formatNumber(lastRun.filesProcessed, language)}
                      </div>
                    </div>
                    <div className="detail-item">
                      <div className="label">{t('snapshots.added')}</div>
                      <div className="value mono">{formatBytes(lastRun.dataAdded)}</div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="hint">{t('home.never')}</div>
            )}
            {!simple && savedPercent !== null && (
              <div className="notice good">
                <Icon name="check-circle" size={16} />
                <div>
                  {t('home.dedupNote', { percent: formatNumber(savedPercent, language) })}
                  <span className="muted small"> {t('home.dedupBasis')}</span>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="card">
          <div className="card-title">
            <Icon name="history" size={16} />
            {t('home.recent')}
          </div>
          {history.length === 0 ? (
            <div className="hint">{t('home.noHistory')}</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('snapshots.time')}</th>
                    <th>{t('snapshots.set')}</th>
                    <th>{t('common.status')}</th>
                    {!simple && <th>{t('snapshots.files')}</th>}
                    {!simple && <th>{t('snapshots.added')}</th>}
                    {!simple && <th>{t('common2.size')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {history.slice(0, 8).map((entry) => (
                    <tr key={entry.id}>
                      <td className="cell-mono">{formatDateTime(entry.startedAt, language)}</td>
                      <td className="cell-name">{entry.setName ?? '—'}</td>
                      <td>
                        <span
                          className={
                            'badge ' +
                            (entry.status === 'done'
                              ? 'green'
                              : entry.status === 'failed'
                                ? 'red'
                                : 'amber')
                          }
                        >
                          {t(`job.${entry.status}`)}
                        </span>
                      </td>
                      {!simple && (
                        <>
                          <td className="cell-mono">
                            {formatNumber(entry.filesProcessed, language)}
                          </td>
                          <td className="cell-mono">{formatBytes(entry.dataAdded)}</td>
                          <td className="cell-mono">{formatBytes(entry.bytesProcessed)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
