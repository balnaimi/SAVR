import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPercent
} from '@/lib/format'

describe('localized formatting', () => {
  it('formats bytes, percentages, numbers, dates, and durations', () => {
    expect(formatBytes(0, 'en')).toMatch(/0/)
    expect(formatBytes(1536, 'en')).toMatch(/1\.5/)
    expect(formatPercent(0.71, 'en')).toBe('71%')
    expect(formatNumber(1284, 'en')).toBe('1,284')
    expect(formatDuration(125_000, 'en')).toMatch(/2/)
    expect(formatDateTime('2026-06-01T12:00:00.000Z', 'en')).not.toBe('')
  })

  it('uses a localized representation in Arabic', () => {
    expect(formatBytes(1536, 'ar')).not.toBe(formatBytes(1536, 'en'))
    expect(formatNumber(1284, 'ar')).toContain('1')
  })
})
