import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ScheduleSpec, ScheduleState } from '../../../shared/types'
import { formatDateTime } from '../lib'
import { Icon } from '../icons'

interface Props {
  schedule: ScheduleSpec
  /** null while a new set has not been saved yet */
  setId: string | null
  notify: (message: string) => void
  onChange: (schedule: ScheduleSpec) => void
  simple?: boolean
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

/**
 * Schedule picker for one backup set.
 *
 * The timer is a systemd user timer, so it also runs while the app is closed. A schedule is
 * only installed once the set has been saved, which is why the status panel is hidden for a
 * brand new set.
 */
export default function ScheduleEditor({
  schedule,
  setId,
  notify,
  onChange,
  simple = false
}: Props) {
  const { t } = useTranslation()
  const [state, setState] = useState<ScheduleState | null>(null)
  const [busy, setBusy] = useState(false)
  const kindLabels: Record<ScheduleSpec['kind'], string> = {
    off: t('schedule.off'),
    hourly: t('schedule.hourly'),
    daily: t('schedule.daily'),
    weekly: t('schedule.weekly'),
    custom: t('schedule.custom')
  }
  const allKinds: ScheduleSpec['kind'][] = ['off', 'hourly', 'daily', 'weekly', 'custom']
  const simpleKinds: ScheduleSpec['kind'][] = ['off', 'daily', 'weekly']
  const availableKinds = simple
    ? simpleKinds.includes(schedule.kind)
      ? simpleKinds
      : [...simpleKinds, schedule.kind]
    : allKinds

  useEffect(() => {
    if (!setId) {
      setState(null)
      return
    }
    let cancelled = false
    void window.api.scheduleState(setId).then((result) => {
      if (!cancelled && result.ok && result.data) setState(result.data)
    })
    return () => {
      cancelled = true
    }
  }, [setId])

  const apply = async (next: ScheduleSpec): Promise<void> => {
    onChange(next)
    if (!setId) return
    setBusy(true)
    try {
      const result =
        next.kind === 'off'
          ? await window.api.removeSchedule(setId)
          : await window.api.applySchedule(setId)
      if (!result.ok || !result.data) throw new Error(result.error)
      setState(result.data)
      notify(next.kind === 'off' ? t('schedule.removed') : t('schedule.applied'))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="schedule-row">
        <select
          className="filter-select"
          value={schedule.kind}
          onChange={(event) => {
            const kind = event.target.value as ScheduleSpec['kind']
            void apply({ ...schedule, kind })
          }}
        >
          {availableKinds.map((kind) => (
            <option key={kind} value={kind}>
              {kindLabels[kind]}
            </option>
          ))}
        </select>

        {schedule.kind === 'weekly' && (
          <select
            className="filter-select"
            value={schedule.weekday ?? 'Mon'}
            onChange={(event) =>
              void apply({
                ...schedule,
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

        {(schedule.kind === 'daily' || schedule.kind === 'weekly') && (
          <>
            <input
              type="number"
              min="0"
              max="23"
              style={{ width: 72 }}
              value={schedule.hour ?? 3}
              onChange={(event) => onChange({ ...schedule, hour: Number(event.target.value) })}
              onBlur={() => void apply(schedule)}
              title={t('schedule.hour')}
            />
            <input
              type="number"
              min="0"
              max="59"
              style={{ width: 72 }}
              value={schedule.minute ?? 0}
              onChange={(event) => onChange({ ...schedule, minute: Number(event.target.value) })}
              onBlur={() => void apply(schedule)}
              title={t('schedule.minute')}
            />
          </>
        )}

        {schedule.kind === 'custom' && (
          <input
            type="text"
            style={{ minWidth: 220 }}
            placeholder="Mon..Fri 02:30"
            value={schedule.custom ?? ''}
            onChange={(event) => onChange({ ...schedule, custom: event.target.value })}
            onBlur={() => void apply(schedule)}
          />
        )}

        {busy && <span className="muted small">{t('setup.saving')}</span>}
      </div>

      <div className="hint">{simple ? t('schedule.simpleHint') : t('schedule.hint')}</div>

      {setId && state && (
        <div className="schedule-status">
          {!state.supported ? (
            <span className="badge amber">
              <Icon name="alert" size={11} />
              {t('schedule.unsupported')}
            </span>
          ) : state.installed ? (
            <>
              <span className={'badge ' + (state.active ? 'green' : 'amber')}>
                {state.active ? t('schedule.active') : t('schedule.inactive')}
              </span>
              {state.nextRun && (
                <span className="muted small">
                  {t('schedule.nextRun')}: {formatDateTime(state.nextRun, 'en')}
                </span>
              )}
            </>
          ) : (
            <span className="badge slate">{t('schedule.none')}</span>
          )}
          {!simple && state.detail && <span className="muted small">{state.detail}</span>}
        </div>
      )}
    </div>
  )
}
