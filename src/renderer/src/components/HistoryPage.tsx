import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  BackupSet,
  DiffResult,
  HistoryEntry,
  Language,
  RunDetails
} from '../../../shared/types'
import { Icon } from '../icons'
import {
  ageLabel,
  buildCalendar,
  calendarLevel,
  formatBytes,
  formatDateTime,
  formatNumber
} from '../lib'
import Modal from './Modal'

interface Props {
  sets: BackupSet[]
  language: Language
  notify: (message: string) => void
  refreshToken: number
  onRerun: (setId: string) => void
}

/**
 * Activity view: a calendar of the last weeks so gaps are obvious at a glance, plus the run
 * log with a details view for every entry.
 */
export default function HistoryPage({ sets, language, notify, refreshToken, onRerun }: Props) {
  const { t } = useTranslation()
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [details, setDetails] = useState<RunDetails | null>(null)
  const [diff, setDiff] = useState<DiffResult | null>(null)
  const [diffPair, setDiffPair] = useState<[string, string] | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const result = await window.api.listHistory()
    if (result.ok && result.data) setHistory(result.data)
    else if (!result.ok) notify(result.error ?? t('errors.generic'))
    setLoading(false)
  }, [notify, t])

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  const weeks = useMemo(() => buildCalendar(history, 12), [history])
  const rowLabels = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) =>
        new Date(2026, 0, 5 + index).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-GB', {
          weekday: 'short'
        })
      ),
    [language]
  )

  const setNames = useMemo(() => {
    const map = new Map<string, string>()
    for (const set of sets) map.set(set.id, set.name)
    return map
  }, [sets])

  const openDetails = async (entry: HistoryEntry): Promise<void> => {
    const result = await window.api.runDetails(entry.id)
    if (!result.ok || !result.data) {
      notify(result.error ?? t('errors.generic'))
      return
    }
    setDetails(result.data)
  }

  const openDiff = async (): Promise<void> => {
    if (!diffPair) return
    setBusy(true)
    try {
      const result = await window.api.diffSnapshots(diffPair[0], diffPair[1])
      if (!result.ok || !result.data) throw new Error(result.error)
      setDiff(result.data)
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  const successfulRuns = useMemo(
    () => history.filter((entry) => entry.status === 'done'),
    [history]
  )
  const lastSuccess = successfulRuns[0]?.finishedAt ?? null

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">{t('history.title')}</div>
          <div className="page-subtitle">{t('history.subtitle')}</div>
        </div>
        <div className="toolbar-row">
          <span className={'badge ' + (lastSuccess ? 'green' : 'amber')}>
            {t('history.lastSuccess')}: {ageLabel(lastSuccess, t, language)}
          </span>
          <button className="btn btn-secondary btn-sm" onClick={() => void load()}>
            <Icon name="refresh" size={14} />
            {t('common2.refresh')}
          </button>
        </div>
      </div>

      <div className="settings-content">
        <div className="card">
          <div className="card-title">
            <Icon name="activity" size={16} />
            {t('history.calendar')}
          </div>
          <div className="calendar">
            <div className="calendar-labels">
              {rowLabels.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            <div className="calendar-grid">
              {weeks.map((week) => (
                <div className="calendar-week" key={week.start}>
                  {week.days.map((day) => (
                    <span
                      key={day.date}
                      className={`calendar-cell level-${calendarLevel(day)}${day.outside ? ' outside' : ''}`}
                      title={t('history.dayTooltip', {
                        date: day.date,
                        runs: day.runs,
                        size: formatBytes(day.bytesAdded)
                      })}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="calendar-legend">
            <span className="muted small">{t('history.less')}</span>
            {[0, 1, 2, 3, 4].map((level) => (
              <span key={level} className={`calendar-cell level-${level}`} />
            ))}
            <span className="muted small">{t('history.more')}</span>
            <span className="calendar-cell level-4" />
            <span className="muted small">{t('history.failedDay')}</span>
          </div>
        </div>

        <div className="card">
          <div className="card-title">
            <Icon name="history" size={16} />
            {t('history.runs')}
          </div>
          {loading ? (
            <div className="hint">{t('common.loading')}</div>
          ) : history.length === 0 ? (
            <div className="hint">{t('home.noHistory')}</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('snapshots.time')}</th>
                    <th>{t('snapshots.set')}</th>
                    <th>{t('common.status')}</th>
                    <th>{t('snapshots.files')}</th>
                    <th>{t('snapshots.added')}</th>
                    <th>{t('history.errors')}</th>
                    <th className="right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {history.slice(0, 50).map((entry) => (
                    <tr key={entry.id}>
                      <td className="cell-mono">
                        {formatDateTime(entry.startedAt, language)}
                        {entry.scheduled && (
                          <span className="badge slate scheduled-badge">
                            <Icon name="clock" size={11} />
                            {t('history.scheduled')}
                          </span>
                        )}
                      </td>
                      <td className="cell-name">
                        {entry.setName ?? setNames.get(entry.setId ?? '') ?? '—'}
                      </td>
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
                      <td className="cell-mono">{formatNumber(entry.filesProcessed, language)}</td>
                      <td className="cell-mono">{formatBytes(entry.dataAdded)}</td>
                      <td className="cell-mono">
                        {entry.errorCount > 0 ? (
                          <span className="danger-text">{entry.errorCount}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => void openDetails(entry)}
                          >
                            <Icon name="eye" size={14} />
                            {t('common2.details')}
                          </button>
                          {entry.setId && (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => onRerun(entry.setId as string)}
                            >
                              <Icon name="play" size={14} />
                              {t('sets.runNow')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-title">
            <Icon name="layers" size={16} />
            {t('history.compare')}
          </div>
          <div className="form-row">
            <div className="field">
              <label htmlFor="diff-from">{t('history.from')}</label>
              <input
                id="diff-from"
                type="text"
                placeholder="a1b2c3d4"
                onChange={(event) => setDiffPair([event.target.value.trim(), diffPair?.[1] ?? ''])}
              />
            </div>
            <div className="field">
              <label htmlFor="diff-to">{t('history.to')}</label>
              <input
                id="diff-to"
                type="text"
                placeholder="latest"
                onChange={(event) => setDiffPair([diffPair?.[0] ?? '', event.target.value.trim()])}
              />
            </div>
          </div>
          <div className="toolbar-row">
            <button
              className="btn btn-primary"
              disabled={busy || !diffPair || !diffPair[0] || !diffPair[1]}
              onClick={() => void openDiff()}
            >
              <Icon name="search" size={15} />
              {t('history.compareNow')}
            </button>
            <span className="muted small">{t('history.compareHint')}</span>
          </div>
        </div>
      </div>

      {details && (
        <Modal
          title={t('history.detailsTitle')}
          onClose={() => setDetails(null)}
          wide
          footer={
            <>
              {details.logExists && (
                <button
                  className="btn btn-secondary"
                  onClick={() => void window.api.showItem(details.logFile)}
                >
                  <Icon name="external" size={15} />
                  {t('common2.showLog')}
                </button>
              )}
              <button className="btn btn-primary" onClick={() => setDetails(null)}>
                {t('common.close')}
              </button>
            </>
          }
        >
          <div className="detail-grid">
            <div className="detail-item">
              <div className="label">{t('snapshots.time')}</div>
              <div className="value mono">{formatDateTime(details.entry.startedAt, language)}</div>
            </div>
            <div className="detail-item">
              <div className="label">{t('snapshots.set')}</div>
              <div className="value">{details.entry.setName ?? '—'}</div>
            </div>
            <div className="detail-item">
              <div className="label">{t('common.status')}</div>
              <div className="value">
                <span className={'badge ' + (details.entry.status === 'done' ? 'green' : 'red')}>
                  {t(`job.${details.entry.status}`)}
                </span>
              </div>
            </div>
            <div className="detail-item">
              <div className="label">{t('snapshots.files')}</div>
              <div className="value mono">
                {formatNumber(details.entry.filesProcessed, language)}
              </div>
            </div>
            <div className="detail-item">
              <div className="label">{t('snapshots.added')}</div>
              <div className="value mono">{formatBytes(details.entry.dataAdded)}</div>
            </div>
            <div className="detail-item">
              <div className="label">{t('history.errors')}</div>
              <div className="value mono">{details.entry.errorCount}</div>
            </div>
          </div>

          {details.entry.status === 'done' && details.entry.errorCount === 0 && (
            <div className="notice good">
              <Icon name="check-circle" size={16} />
              <div>{t('history.noProblems')}</div>
            </div>
          )}

          {(details.entry.errors.length > 0 || details.logErrors.length > 0) && (
            <div className="notice warn">
              <Icon name="alert" size={16} />
              <div className="log-list">
                <div>{t('history.problems')}</div>
                <ul className="plain-list">
                  {[...new Set([...details.entry.errors, ...details.logErrors])]
                    .slice(0, 30)
                    .map((line) => (
                      <li key={line} className="mono small">
                        {line}
                      </li>
                    ))}
                </ul>
              </div>
            </div>
          )}

          {details.entry.status === 'failed' && details.logErrors.length === 0 && (
            <div className="notice warn">
              <Icon name="alert" size={16} />
              <div>{t('history.noLog')}</div>
            </div>
          )}
        </Modal>
      )}

      {diff && (
        <Modal
          title={t('history.diffTitle')}
          onClose={() => setDiff(null)}
          wide
          footer={
            <button className="btn btn-primary" onClick={() => setDiff(null)}>
              {t('common.close')}
            </button>
          }
        >
          <div className="detail-grid">
            <div className="detail-item">
              <div className="label">{t('history.newFiles')}</div>
              <div className="value mono">{formatNumber(diff.filesNew, language)}</div>
            </div>
            <div className="detail-item">
              <div className="label">{t('history.removedFiles')}</div>
              <div className="value mono">{formatNumber(diff.filesRemoved, language)}</div>
            </div>
            <div className="detail-item">
              <div className="label">{t('history.changedFiles')}</div>
              <div className="value mono">{formatNumber(diff.filesChanged, language)}</div>
            </div>
            <div className="detail-item">
              <div className="label">{t('history.newDirs')}</div>
              <div className="value mono">
                {formatNumber(diff.dirsNew, language)} / {formatNumber(diff.dirsRemoved, language)}
              </div>
            </div>
          </div>

          {diff.entries.length === 0 ? (
            <div className="notice good">
              <Icon name="check-circle" size={16} />
              <div>{t('history.noChanges')}</div>
            </div>
          ) : (
            <div className="table-wrap diff-table">
              <table>
                <thead>
                  <tr>
                    <th>{t('history.change')}</th>
                    <th>{t('common.name')}</th>
                  </tr>
                </thead>
                <tbody>
                  {diff.entries.slice(0, 300).map((entry) => (
                    <tr key={`${entry.modifier}-${entry.path}`}>
                      <td>
                        <span className={'badge ' + diffBadge(entry.modifier)}>
                          {t(`history.modifier.${entry.modifier}`)}
                        </span>
                      </td>
                      <td className="cell-mono">{entry.path}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}

function diffBadge(modifier: DiffResult['entries'][number]['modifier']): string {
  switch (modifier) {
    case 'added':
      return 'green'
    case 'removed':
      return 'red'
    case 'metadata':
      return 'slate'
    default:
      return 'amber'
  }
}
