import { Notification } from 'electron'
import type { HistoryEntry } from '../../shared/types'

/** How long a dataset may go without a successful run before the UI warns. */
export const STALE_AFTER_DAYS = 7

export interface StalenessInfo {
  /** null when the set has never produced a snapshot */
  lastSuccessAt: string | null
  daysSince: number | null
  stale: boolean
}

/** A backup that has not succeeded for a while is worth warning about. */
export function staleness(
  lastSuccessAt: string | null,
  now = Date.now(),
  staleAfterDays = STALE_AFTER_DAYS
): StalenessInfo {
  if (!lastSuccessAt) return { lastSuccessAt: null, daysSince: null, stale: true }
  const timestamp = Date.parse(lastSuccessAt)
  if (Number.isNaN(timestamp)) return { lastSuccessAt, daysSince: null, stale: true }
  const daysSince = (now - timestamp) / (24 * 60 * 60 * 1000)
  return { lastSuccessAt, daysSince, stale: daysSince >= staleAfterDays }
}

/** Latest successful run for one set, from the history log. */
export function lastSuccessFor(history: HistoryEntry[], setId: string): string | null {
  for (const entry of history) {
    if (entry.setId === setId && entry.status === 'done') return entry.finishedAt
  }
  return history.find((entry) => entry.status === 'done')?.finishedAt ?? null
}

export interface NotifyInput {
  title: string
  body: string
  urgent?: boolean
}

/** Show a desktop notification, silently doing nothing when the platform refuses. */
export function notify({ title, body, urgent }: NotifyInput): boolean {
  try {
    if (!Notification.isSupported()) return false
    const notification = new Notification({
      title,
      body,
      urgency: urgent ? 'critical' : 'normal',
      silent: false
    })
    notification.show()
    return true
  } catch {
    return false
  }
}
