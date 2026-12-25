import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  Language,
  MaintenanceConfig,
  MaintenanceRun,
  MaintenanceState,
  ScheduleSpec
} from '../../../shared/types'
import { formatDateTime, formatNumber } from '../lib'
import { Icon } from '../icons'
import Modal from './Modal'

interface Props {
  repositoryId: string
  state: MaintenanceState
  language: Language
  notify: (message: string) => void
  describe: (code?: string, detail?: string) => string
  onState: (state: MaintenanceState) => void
}

const WEEKDAYS: Array<NonNullable<ScheduleSpec['weekday']>> = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun'
]

function runErrors(run: MaintenanceRun): string[] {
  return [
    ...(run.check?.errors ?? []),
    ...(run.drill?.errors ?? []),
    ...(run.retention?.errors ?? [])
  ].filter((value, index, all) => value && all.indexOf(value) === index)
}

export default function MaintenancePanel({
  repositoryId,
  state,
  language,
  notify,
  describe,
  onState
}: Props) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<MaintenanceConfig>(state.config)
  const [saving, setSaving] = useState(false)
  const [running, setRunning] = useState(false)
  const [confirmRun, setConfirmRun] = useState(false)

  const dirty = JSON.stringify(draft) !== JSON.stringify(state.config)
  const hasTasks = draft.check || draft.drill || draft.retention
  const busy = saving || running

  const updateSchedule = (patch: Partial<ScheduleSpec>): void => {
    setDraft({ ...draft, schedule: { ...draft.schedule, ...patch } })
  }

  const save = async (): Promise<MaintenanceState | null> => {
    if (draft.schedule.kind !== 'off' && !hasTasks) {
      notify(t('errors.maintenanceTasksRequired'))
      return null
    }
    setSaving(true)
    try {
      const result = await window.api.saveMaintenance({ repositoryId, config: draft })
      if (!result.ok || !result.data) {
        throw new Error(describe(result.error, result.detail))
      }
      setDraft(result.data.config)
      onState(result.data)
      notify(t('health.maintenanceSaved'))
      return result.data
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
      return null
    } finally {
      setSaving(false)
    }
  }

  const run = async (): Promise<void> => {
    setRunning(true)
    try {
      const result = await window.api.runMaintenance(repositoryId)
      if (!result.ok || !result.data) {
        throw new Error(describe(result.error, result.detail))
      }
      setDraft(result.data.config)
      onState(result.data)
      notify(
        result.data.lastRun?.ok
          ? t('health.maintenanceOverallOk')
          : t('health.maintenanceOverallFailed')
      )
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setRunning(false)
    }
  }

  const runNow = (): void => {
    if (state.config.retention) setConfirmRun(true)
    else void run()
  }

  const lastRun = state.lastRun
  const errors = lastRun ? runErrors(lastRun) : []

  return (
    <div className="card">
      <div className="card-title">
        <Icon name="clock" size={16} />
        {t('health.maintenanceTitle')}
      </div>
      <div className="card-desc">{t('health.maintenanceDesc')}</div>

      <div className="schedule-row">
        <select
          className="filter-select"
          value={draft.schedule.kind}
          onChange={(event) => updateSchedule({ kind: event.target.value as ScheduleSpec['kind'] })}
        >
          <option value="off">{t('schedule.off')}</option>
          <option value="hourly">{t('schedule.hourly')}</option>
          <option value="daily">{t('schedule.daily')}</option>
          <option value="weekly">{t('schedule.weekly')}</option>
          <option value="custom">{t('schedule.custom')}</option>
        </select>

        {draft.schedule.kind === 'weekly' && (
          <select
            className="filter-select"
            value={draft.schedule.weekday ?? 'Mon'}
            onChange={(event) =>
              updateSchedule({
                weekday: event.target.value as NonNullable<ScheduleSpec['weekday']>
              })
            }
          >
            {WEEKDAYS.map((day) => (
              <option key={day} value={day}>
                {t(`schedule.weekday_${day}`)}
              </option>
            ))}
          </select>
        )}

        {(draft.schedule.kind === 'daily' || draft.schedule.kind === 'weekly') && (
          <>
            <input
              type="number"
              min="0"
              max="23"
              style={{ width: 72 }}
              value={draft.schedule.hour ?? 3}
              onChange={(event) => updateSchedule({ hour: Number(event.target.value) })}
              title={t('schedule.hour')}
            />
            <input
              type="number"
              min="0"
              max="59"
              style={{ width: 72 }}
              value={draft.schedule.minute ?? 0}
              onChange={(event) => updateSchedule({ minute: Number(event.target.value) })}
              title={t('schedule.minute')}
            />
          </>
        )}

        {draft.schedule.kind === 'custom' && (
          <input
            type="text"
            style={{ minWidth: 220 }}
            placeholder="Mon..Fri 02:30"
            value={draft.schedule.custom ?? ''}
            onChange={(event) => updateSchedule({ custom: event.target.value })}
          />
        )}
      </div>

      <div className="check-list" style={{ marginTop: 16 }}>
        <label className="check">
          <input
            type="checkbox"
            checked={draft.check}
            onChange={(event) => setDraft({ ...draft, check: event.target.checked })}
          />
          {t('health.maintenanceCheck')}
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={draft.check && draft.readDataSubset === '5%'}
            disabled={!draft.check}
            onChange={(event) =>
              setDraft({
                ...draft,
                readDataSubset: event.target.checked ? '5%' : null
              })
            }
          />
          {t('health.maintenanceCheckData')}
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={draft.drill}
            onChange={(event) => setDraft({ ...draft, drill: event.target.checked })}
          />
          {t('health.maintenanceDrill')}
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={draft.retention}
            onChange={(event) => setDraft({ ...draft, retention: event.target.checked })}
          />
          {t('health.maintenanceRetention')}
        </label>
      </div>

      {draft.retention && (
        <div className="notice warn">
          <Icon name="alert" size={16} />
          <div>{t('health.maintenanceRetentionHint')}</div>
        </div>
      )}

      <div className="toolbar-row">
        <button className="btn btn-primary" onClick={() => void save()} disabled={busy}>
          <Icon name="save" size={15} />
          {saving ? t('setup.saving') : t('health.maintenanceSave')}
        </button>
        <button
          className="btn btn-secondary"
          onClick={runNow}
          disabled={busy || dirty || !hasTasks}
          title={
            dirty
              ? t('health.maintenanceDirty')
              : !hasTasks
                ? t('health.maintenanceNoTasks')
                : undefined
          }
        >
          <Icon name="play" size={15} />
          {running ? t('health.maintenanceRunning') : t('health.maintenanceRunNow')}
        </button>
      </div>

      {dirty && <div className="hint">{t('health.maintenanceDirty')}</div>}
      {!hasTasks && <div className="hint">{t('health.maintenanceNoTasks')}</div>}

      <div className="schedule-status">
        {!state.timer.supported ? (
          <span className="badge amber">
            <Icon name="alert" size={11} />
            {t('schedule.unsupported')}
          </span>
        ) : state.timer.installed ? (
          <>
            <span className={'badge ' + (state.timer.active ? 'green' : 'amber')}>
              {state.timer.active ? t('schedule.active') : t('schedule.inactive')}
            </span>
            {state.timer.nextRun && (
              <span className="muted small">
                {t('schedule.nextRun')}: {formatDateTime(state.timer.nextRun, language)}
              </span>
            )}
          </>
        ) : (
          <span className="badge slate">{t('schedule.none')}</span>
        )}
      </div>

      <div style={{ marginTop: 20 }}>
        <div className="label" style={{ marginBottom: 8 }}>
          {t('health.maintenanceLastRun')}
        </div>
        {!lastRun ? (
          <div className="hint">{t('health.maintenanceNeverRun')}</div>
        ) : (
          <>
            <div className="detail-grid">
              <div className="detail-item">
                <div className="label">{t('common2.date')}</div>
                <div className="value mono">{formatDateTime(lastRun.finishedAt, language)}</div>
              </div>
              <div className="detail-item">
                <div className="label">{t('common.status')}</div>
                <div className="value">
                  <span className={'badge ' + (lastRun.ok ? 'green' : 'red')}>
                    {lastRun.ok
                      ? t('health.maintenancePassed')
                      : t('health.maintenanceFailedShort')}
                  </span>
                </div>
              </div>
              <div className="detail-item">
                <div className="label">{t('health.maintenanceTrigger')}</div>
                <div className="value">
                  {lastRun.scheduled
                    ? t('health.maintenanceScheduled')
                    : t('health.maintenanceManual')}
                </div>
              </div>
              {lastRun.retention && (
                <div className="detail-item">
                  <div className="label">{t('health.maintenanceRetention')}</div>
                  <div className="value">
                    {lastRun.retention.ok
                      ? t('health.maintenanceRetentionOk', {
                          count: formatNumber(lastRun.retention.removed, language)
                        })
                      : t('health.maintenanceRetentionFailed')}
                  </div>
                </div>
              )}
            </div>

            <div className="toolbar-row">
              {lastRun.check && (
                <span className="badge slate">
                  {lastRun.check.ok
                    ? t('health.maintenanceCheckOk')
                    : t('health.maintenanceCheckFailed')}
                </span>
              )}
              {lastRun.drill && (
                <span className="badge slate">
                  {lastRun.drill.ok
                    ? t('health.maintenanceDrillOk')
                    : t('health.maintenanceDrillFailed')}
                </span>
              )}
              {lastRun.skipped.includes('retention') && (
                <span className="badge amber">{t('health.maintenanceRetentionSkipped')}</span>
              )}
            </div>

            {errors.length > 0 && (
              <div className="notice warn">
                <Icon name="alert" size={16} />
                <div>
                  <div>{t('health.errors')}</div>
                  <ul className="plain-list">
                    {errors.slice(0, 6).map((error) => (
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

      {confirmRun && (
        <Modal
          title={t('health.maintenanceConfirmTitle')}
          onClose={() => setConfirmRun(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setConfirmRun(false)}>
                {t('common.cancel')}
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  setConfirmRun(false)
                  void run()
                }}
              >
                <Icon name="play" size={15} />
                {t('health.maintenanceRunNow')}
              </button>
            </>
          }
        >
          <div className="notice warn">
            <Icon name="alert" size={16} />
            <div>{t('health.maintenanceConfirmRetention')}</div>
          </div>
        </Modal>
      )}
    </div>
  )
}
