import { describe, expect, it } from 'vitest'
import {
  buildCalendar,
  calendarLevel,
  dedupSavingsPercent,
  relativeAge,
  repositorySavingsPercent
} from '../src/renderer/src/lib'

const now = new Date(2026, 8, 27) // Sunday 27 September 2026

function run(startedAt: string, status = 'done', dataAdded = 100) {
  return { startedAt, status, dataAdded }
}

describe('buildCalendar', () => {
  it('returns the requested number of weeks ending with the current one', () => {
    const weeks = buildCalendar([], 12, now)
    expect(weeks).toHaveLength(12)
    expect(weeks[0].days).toHaveLength(7)
    // The final column contains today and nothing after it.
    const last = weeks[weeks.length - 1]
    expect(last.days.some((day) => day.date === '2026-09-27')).toBe(true)
    // Today is a Sunday, so it closes its own week and nothing is in the future.
    expect(last.days.filter((day) => day.outside)).toHaveLength(0)

    // Mid-week, the remaining days of the current week are marked as not yet reached.
    const midweek = buildCalendar([], 2, new Date(2026, 8, 23))
    expect(midweek[midweek.length - 1].days.filter((day) => day.outside).length).toBeGreaterThan(0)
  })

  it('starts every week on a Monday', () => {
    for (const week of buildCalendar([], 6, now)) {
      const [year, month, day] = week.start.split('-').map(Number)
      expect(new Date(year, month - 1, day).getDay()).toBe(1)
    }
  })

  it('counts runs per day and splits successes from failures', () => {
    const weeks = buildCalendar(
      [
        run('2026-09-27T03:00:00.000Z', 'done', 500),
        run('2026-09-27T15:00:00.000Z', 'failed', 0),
        run('2026-09-26T03:00:00.000Z', 'done', 200)
      ],
      4,
      now
    )
    const flat = weeks.flatMap((week) => week.days)
    const today = flat.find((day) => day.date === '2026-09-27')
    expect(today?.runs).toBe(2)
    expect(today?.succeeded).toBe(1)
    expect(today?.failed).toBe(1)
    expect(today?.bytesAdded).toBe(500)
    const yesterday = flat.find((day) => day.date === '2026-09-26')
    expect(yesterday?.runs).toBe(1)
  })

  it('ignores runs outside the window and unparsable timestamps', () => {
    const weeks = buildCalendar([run('2020-01-01T00:00:00.000Z'), run('not-a-date')], 4, now)
    expect(weeks.flatMap((week) => week.days).every((day) => day.runs === 0)).toBe(true)
  })
})

describe('calendarLevel', () => {
  it('maps counts and failures to intensity buckets', () => {
    expect(
      calendarLevel({ date: '', runs: 0, succeeded: 0, failed: 0, bytesAdded: 0, outside: false })
    ).toBe(0)
    expect(
      calendarLevel({ date: '', runs: 1, succeeded: 1, failed: 0, bytesAdded: 0, outside: false })
    ).toBe(1)
    expect(
      calendarLevel({ date: '', runs: 2, succeeded: 2, failed: 0, bytesAdded: 0, outside: false })
    ).toBe(2)
    expect(
      calendarLevel({ date: '', runs: 5, succeeded: 5, failed: 0, bytesAdded: 0, outside: false })
    ).toBe(3)
    // A day that only failed stands out.
    expect(
      calendarLevel({ date: '', runs: 1, succeeded: 0, failed: 1, bytesAdded: 0, outside: false })
    ).toBe(4)
  })
})

describe('relativeAge', () => {
  const now = Date.parse('2026-09-27T12:00:00.000Z')

  it('describes recent dates as a key plus a count', () => {
    expect(relativeAge('2026-09-27T09:00:00.000Z', now)).toEqual({ key: 'today', count: 0 })
    expect(relativeAge('2026-09-26T09:00:00.000Z', now)).toEqual({ key: 'yesterday', count: 1 })
    expect(relativeAge('2026-09-22T09:00:00.000Z', now)).toEqual({ key: 'daysAgo', count: 5 })
  })

  it('reports unknown for missing or unparsable input', () => {
    expect(relativeAge(null, now)).toEqual({ key: 'unknown', count: 0 })
    expect(relativeAge('nonsense', now)).toEqual({ key: 'unknown', count: 0 })
  })
})

describe('dedupSavingsPercent', () => {
  it('is null without any processed bytes', () => {
    expect(dedupSavingsPercent([])).toBeNull()
    expect(dedupSavingsPercent([{ bytesProcessed: 0, dataAdded: 0 }])).toBeNull()
  })

  it('reports the share of data that did not need storing', () => {
    // 100 MB read, 5 MB written -> 95% saved.
    expect(dedupSavingsPercent([{ bytesProcessed: 100_000_000, dataAdded: 5_000_000 }])).toBe(95)
  })

  it('aggregates across runs', () => {
    expect(
      dedupSavingsPercent([
        { bytesProcessed: 50_000_000, dataAdded: 2_500_000 },
        { bytesProcessed: 50_000_000, dataAdded: 2_500_000 }
      ])
    ).toBe(95)
  })

  it('never reports a negative or over-100 figure', () => {
    expect(dedupSavingsPercent([{ bytesProcessed: 100, dataAdded: 100 }])).toBe(0)
    // Metadata can make the stored size exceed the processed size on a tiny run.
    expect(dedupSavingsPercent([{ bytesProcessed: 100, dataAdded: 500 }])).toBe(0)
  })

  it('ignores failed runs, which the caller filters out', () => {
    expect(dedupSavingsPercent([{ bytesProcessed: 0, dataAdded: 10 }])).toBeNull()
  })
})

describe('repositorySavingsPercent', () => {
  it('reports the repository-level ratio and guards bad input', () => {
    expect(repositorySavingsPercent(25, 100)).toBe(75)
    expect(repositorySavingsPercent(100, 100)).toBe(0)
    expect(repositorySavingsPercent(10, 0)).toBeNull()
  })
})
