import type { Language } from '../../shared/types'
import type { TFunction } from 'i18next'

export function getErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  const idx = msg.lastIndexOf('Error: ')
  return idx >= 0 ? msg.slice(idx + 'Error: '.length) : msg
}

export function formatDate(iso: string | null | undefined, lang: Language): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  return d.toLocaleDateString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  })
}

export function formatDateTime(iso: string | null | undefined, lang: Language): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  return d.toLocaleString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function formatNumber(value: number, lang: Language): string {
  const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  return value.toLocaleString(locale)
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / Math.pow(1024, index)
  const digits = value >= 100 || index === 0 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[index]}`
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s'
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${rest}s`
  return `${rest}s`
}

/** Trim a long absolute path to its last few segments for narrow cells. */
export function shortenPath(path: string, maxSegments = 3): string {
  const parts = path.split('/').filter(Boolean)
  if (parts.length <= maxSegments) return path
  return `…/${parts.slice(-maxSegments).join('/')}`
}

/** Snapshot paths are absolute inside restic; normalise for the include list. */
export function toSnapshotPath(path: string): string {
  if (!path.startsWith('/')) return `/${path}`
  return path
}

export function parseExtensionList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[,\s]+/)
        .map((item) =>
          item
            .trim()
            .replace(/^\*?\.?/, '')
            .toLowerCase()
        )
        .filter(Boolean)
    )
  ]
}

export function joinExtensionList(values: string[]): string {
  return values.join(', ')
}

/** One cell of the backup calendar. */
export interface CalendarDay {
  /** ISO date, YYYY-MM-DD */
  date: string
  runs: number
  succeeded: number
  failed: number
  bytesAdded: number
  /** true for days outside the requested window */
  outside: boolean
}

export interface CalendarWeek {
  /** ISO date of the week's first day */
  start: string
  days: CalendarDay[]
}

function isoDay(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * Build the grid for the backup calendar.
 *
 * Weeks start on Monday (the convention on the platforms this app targets) and the window
 * always ends on the current week, so the last column is "now".
 */
export function buildCalendar(
  runs: Array<{ startedAt: string; status: string; dataAdded: number }>,
  weeks = 12,
  now = new Date()
): CalendarWeek[] {
  const byDay = new Map<string, CalendarDay>()

  for (const run of runs) {
    const date = new Date(run.startedAt)
    if (Number.isNaN(date.getTime())) continue
    const key = isoDay(date)
    const day = byDay.get(key) ?? {
      date: key,
      runs: 0,
      succeeded: 0,
      failed: 0,
      bytesAdded: 0,
      outside: false
    }
    day.runs++
    if (run.status === 'done') day.succeeded++
    else if (run.status === 'failed') day.failed++
    day.bytesAdded += run.dataAdded
    byDay.set(key, day)
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  // Monday-based offset of the current day (0 = Monday).
  const offset = (today.getDay() + 6) % 7
  const lastMonday = new Date(today)
  lastMonday.setDate(today.getDate() - offset)
  const firstMonday = new Date(lastMonday)
  firstMonday.setDate(lastMonday.getDate() - (weeks - 1) * 7)

  const result: CalendarWeek[] = []
  for (let week = 0; week < weeks; week++) {
    const start = new Date(firstMonday)
    start.setDate(firstMonday.getDate() + week * 7)
    const days: CalendarDay[] = []
    for (let day = 0; day < 7; day++) {
      const current = new Date(start)
      current.setDate(start.getDate() + day)
      const key = isoDay(current)
      const found = byDay.get(key)
      days.push(
        found
          ? { ...found, outside: current > today }
          : { date: key, runs: 0, succeeded: 0, failed: 0, bytesAdded: 0, outside: current > today }
      )
    }
    result.push({ start: isoDay(start), days })
  }
  return result
}

/** Intensity bucket for a calendar cell, 0-4. */
export function calendarLevel(day: CalendarDay): number {
  if (day.failed > 0 && day.succeeded === 0) return 4
  if (day.runs === 0) return 0
  if (day.runs === 1) return 1
  if (day.runs === 2) return 2
  return 3
}

/**
 * Age of a timestamp as a translation key plus its count, so the wording stays in the
 * locale files instead of living in code.
 */
export type RelativeAge =
  | { key: 'today'; count: 0 }
  | { key: 'yesterday'; count: 1 }
  | { key: 'daysAgo'; count: number }
  | { key: 'unknown'; count: 0 }

export function relativeAge(iso: string | null | undefined, now = Date.now()): RelativeAge {
  if (!iso) return { key: 'unknown', count: 0 }
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return { key: 'unknown', count: 0 }
  const days = Math.floor((now - then) / (24 * 60 * 60 * 1000))
  if (days <= 0) return { key: 'today', count: 0 }
  if (days === 1) return { key: 'yesterday', count: 1 }
  return { key: 'daysAgo', count: days }
}

/**
 * Render a RelativeAge using the caller's translator, so the wording stays in the locale
 * files. The `common.never` fallback covers a set that has never succeeded.
 */
export function ageLabel(iso: string | null | undefined, t: TFunction, language: Language): string {
  const age = relativeAge(iso)
  if (age.key === 'unknown') return t('common2.notAvailable')
  if (age.key === 'today') return t('common.today')
  if (age.key === 'yesterday') return t('common.yesterday')
  return t('common.daysAgo', {
    count: age.count.toLocaleString(language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB')
  })
}

/**
 * How much the repository saved by deduplicating.
 *
 * Two different numbers were shown before: the home-page percentage came from the run log and
 * the stat card came from `restic stats`. Both now use this single definition, so the figures
 * cannot disagree: the share of the data that restic read but did not have to store.
 */
export function dedupSavingsPercent(
  runs: Array<{ bytesProcessed: number; dataAdded: number }>
): number | null {
  let processed = 0
  let added = 0
  for (const run of runs) {
    processed += Math.max(0, run.bytesProcessed)
    added += Math.max(0, run.dataAdded)
  }
  if (processed <= 0) return null
  return Math.max(0, Math.min(100, Math.round((1 - added / processed) * 100)))
}

/** Repository-level savings, used when no run history is available yet. */
export function repositorySavingsPercent(storedBytes: number, rawBytes: number): number | null {
  if (rawBytes <= 0) return null
  return Math.max(0, Math.min(100, Math.round((1 - storedBytes / rawBytes) * 100)))
}
