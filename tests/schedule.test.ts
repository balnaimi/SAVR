import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setDataDir } from '../src/main/paths'
import {
  applyMaintenanceTimer,
  applyTimer,
  calendarFor,
  maintenanceTimerFiles,
  maintenanceUnitName,
  removeTimer,
  timerFiles,
  unitDirectory,
  unitName
} from '../src/main/system/schedule'
import { parseCliArgs } from '../src/main/cli'
import { staleness, lastSuccessFor } from '../src/main/system/notify'
import type { HistoryEntry, ScheduleSpec } from '../src/shared/types'

describe('calendarFor', () => {
  it('maps the simple kinds', () => {
    expect(calendarFor({ kind: 'hourly' })).toEqual({ ok: true, value: 'hourly' })
    expect(calendarFor({ kind: 'daily', hour: 3, minute: 5 })).toEqual({ ok: true, value: '03:05' })
    expect(calendarFor({ kind: 'weekly', weekday: 'Fri', hour: 23, minute: 59 })).toEqual({
      ok: true,
      value: 'Fri 23:59'
    })
  })

  it('clamps out-of-range hours and minutes instead of producing an invalid timer', () => {
    expect(calendarFor({ kind: 'daily', hour: 99, minute: -4 })).toEqual({
      ok: true,
      value: '23:00'
    })
  })

  it('rejects an unknown weekday', () => {
    const spec = { kind: 'weekly', weekday: 'Funday' } as unknown as ScheduleSpec
    expect(calendarFor(spec).ok).toBe(false)
  })

  it('accepts a plain custom expression', () => {
    expect(calendarFor({ kind: 'custom', custom: 'Mon..Fri 02:30' })).toEqual({
      ok: true,
      value: 'Mon..Fri 02:30'
    })
  })

  it('rejects a custom expression that could inject another directive', () => {
    expect(calendarFor({ kind: 'custom', custom: 'daily\nExecStart=/bin/sh' }).ok).toBe(false)
    expect(calendarFor({ kind: 'custom', custom: '   ' }).ok).toBe(false)
    expect(calendarFor({ kind: 'custom', custom: 'x'.repeat(200) }).ok).toBe(false)
    expect(calendarFor({ kind: 'custom' }).ok).toBe(false)
  })
})

describe('timerFiles', () => {
  it('builds a oneshot service and a persistent timer', () => {
    const files = timerFiles({
      unit: 'savr-backup-set-1',
      executable: '/opt/savr.AppImage',
      setId: 'set-1',
      calendar: '03:30'
    })

    expect(files.service).toContain('Type=oneshot')
    expect(files.service).toContain('ExecStart="/opt/savr.AppImage" --run-set "set-1"')
    expect(files.service).toContain('TimeoutStartSec=infinity')
    expect(files.timer).toContain('OnCalendar=03:30')
    // Catch-up behaviour: a missed run starts as soon as the timer can run again.
    expect(files.timer).toContain('Persistent=true')
    expect(files.timer).toContain('Unit=savr-backup-set-1.service')
    expect(files.timer).toContain('WantedBy=timers.target')
  })

  it('quotes a path containing spaces and quotes', () => {
    const files = timerFiles({
      unit: 'u',
      executable: '/home/u/my "apps"/savr.AppImage',
      setId: 's',
      calendar: 'hourly'
    })
    expect(files.service).toContain('ExecStart="/home/u/my \\"apps\\"/savr.AppImage"')
  })
})

describe('unitName', () => {
  it('sanitises ids that systemd would reject', () => {
    expect(unitName('abc-123')).toBe('savr-backup-abc-123')
    expect(unitName('set/with:odd chars')).toBe('savr-backup-set-with-odd-chars')
    expect(unitName('x'.repeat(80)).length).toBeLessThanOrEqual('savr-backup-'.length + 40)
  })

  it('uses a separate unit namespace for maintenance', () => {
    expect(maintenanceUnitName('abc-123')).toBe('savr-maintenance-abc-123')
    expect(maintenanceUnitName('repo/with:odd chars')).toBe('savr-maintenance-repo-with-odd-chars')
  })
})

describe('maintenanceTimerFiles', () => {
  it('runs the maintenance entry point for one repository', () => {
    const files = maintenanceTimerFiles({
      unit: 'savr-maintenance-repo-1',
      executable: '/opt/savr.AppImage',
      repositoryId: 'repo-1',
      calendar: 'Sun 04:00'
    })
    expect(files.service).toContain('Description=SAVR maintenance (repo-1)')
    expect(files.service).toContain('ExecStart="/opt/savr.AppImage" --maintenance "repo-1"')
    expect(files.timer).toContain('OnCalendar=Sun 04:00')
    expect(files.timer).toContain('Unit=savr-maintenance-repo-1.service')
  })
})

describe('applyTimer and removeTimer', () => {
  let dataDir = ''
  let configHome = ''
  const previousXdg = process.env.XDG_CONFIG_HOME

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'savr-sched-data-'))
    configHome = await mkdtemp(join(tmpdir(), 'savr-sched-config-'))
    setDataDir(dataDir)
    process.env.XDG_CONFIG_HOME = configHome
  })

  afterEach(async () => {
    await removeTimer('savr-backup-unit-test').catch(() => undefined)
    await removeTimer('savr-backup-remove-me').catch(() => undefined)
    await removeTimer('savr-maintenance-unit-test').catch(() => undefined)
    if (previousXdg === undefined) delete process.env.XDG_CONFIG_HOME
    else process.env.XDG_CONFIG_HOME = previousXdg
    await rm(dataDir, { recursive: true, force: true }).catch(() => undefined)
    await rm(configHome, { recursive: true, force: true }).catch(() => undefined)
  })

  it('writes both unit files into the user unit directory', async () => {
    const result = await applyTimer({
      unit: 'savr-backup-unit-test',
      executable: '/usr/bin/savr',
      setId: 'unit-test',
      calendar: 'hourly'
    })

    const directory = unitDirectory()
    expect(directory.startsWith(configHome)).toBe(true)

    const { readFile } = await import('fs/promises')
    const service = await readFile(join(directory, 'savr-backup-unit-test.service'), 'utf8')
    const timer = await readFile(join(directory, 'savr-backup-unit-test.timer'), 'utf8')
    expect(service).toContain('--run-set "unit-test"')
    expect(timer).toContain('OnCalendar=hourly')

    // systemd is not running inside the sandbox, so enabling reports the failure honestly
    // instead of pretending the schedule is live.
    if (!result.ok) {
      expect(result.error).toBe('scheduleEnableFailed')
      expect(result.enabled).toBe(false)
    }
  })

  it('removes the unit files again', async () => {
    await applyTimer({
      unit: 'savr-backup-remove-me',
      executable: '/usr/bin/savr',
      setId: 'remove-me',
      calendar: 'hourly'
    })
    const result = await removeTimer('savr-backup-remove-me')
    expect(result.ok).toBe(true)

    const { access } = await import('fs/promises')
    await expect(access(join(unitDirectory(), 'savr-backup-remove-me.timer'))).rejects.toThrow()
    await expect(access(join(unitDirectory(), 'savr-backup-remove-me.service'))).rejects.toThrow()
  })

  it('writes a maintenance unit with the maintenance entry point', async () => {
    const result = await applyMaintenanceTimer({
      unit: 'savr-maintenance-unit-test',
      executable: '/usr/bin/savr',
      repositoryId: 'unit-test',
      calendar: 'hourly'
    })

    const { readFile } = await import('fs/promises')
    const service = await readFile(
      join(unitDirectory(), 'savr-maintenance-unit-test.service'),
      'utf8'
    )
    expect(service).toContain('--maintenance "unit-test"')
    if (!result.ok) expect(result.error).toBe('scheduleEnableFailed')
  })
})

describe('parseCliArgs', () => {
  it('reads the run-set flag in both forms', () => {
    expect(parseCliArgs(['savr', '--run-set', 'abc'])).toEqual({
      runSet: 'abc',
      maintenance: null,
      quiet: false
    })
    expect(parseCliArgs(['savr', '--run-set=abc'])).toEqual({
      runSet: 'abc',
      maintenance: null,
      quiet: false
    })
    expect(parseCliArgs(['savr', '--quiet', '--run-set', 'abc'])).toEqual({
      runSet: 'abc',
      maintenance: null,
      quiet: true
    })
  })

  it('reads the maintenance flag in both forms', () => {
    expect(parseCliArgs(['savr', '--maintenance', 'repo'])).toEqual({
      runSet: null,
      maintenance: 'repo',
      quiet: false
    })
    expect(parseCliArgs(['savr', '--maintenance=repo'])).toEqual({
      runSet: null,
      maintenance: 'repo',
      quiet: false
    })
    expect(parseCliArgs(['savr', '--maintenance']).maintenance).toBeNull()
  })

  it('ignores a missing value and unknown flags', () => {
    expect(parseCliArgs(['savr']).runSet).toBeNull()
    expect(parseCliArgs(['savr', '--run-set']).runSet).toBeNull()
    expect(parseCliArgs(['savr', '--run-set', '--quiet']).runSet).toBeNull()
    expect(parseCliArgs(['savr', '--something-else']).runSet).toBeNull()
  })
})

describe('staleness', () => {
  const now = Date.parse('2026-09-27T12:00:00.000Z')

  it('flags a set that has never run', () => {
    expect(staleness(null, now)).toEqual({ lastSuccessAt: null, daysSince: null, stale: true })
  })

  it('is fresh within the window and stale after it', () => {
    expect(staleness('2026-09-26T12:00:00.000Z', now).stale).toBe(false)
    expect(staleness('2026-09-25T12:00:00.000Z', now)).toMatchObject({ daysSince: 2, stale: false })
    expect(staleness('2026-09-01T12:00:00.000Z', now).stale).toBe(true)
  })

  it('honours a custom window', () => {
    expect(staleness('2026-09-25T12:00:00.000Z', now, 1).stale).toBe(true)
  })

  it('treats an unparsable timestamp as stale', () => {
    expect(staleness('nonsense', now).stale).toBe(true)
  })

  it('finds the last success for one set', () => {
    const entry = (setId: string, status: HistoryEntry['status'], at: string): HistoryEntry => ({
      id: at,
      kind: 'backup',
      setId,
      setName: setId,
      status,
      startedAt: at,
      finishedAt: at,
      filesProcessed: 1,
      bytesProcessed: 1,
      dataAdded: 1,
      message: 'ok',
      errorCount: 0,
      errors: []
    })
    const history = [
      entry('a', 'failed', '2026-09-27T00:00:00.000Z'),
      entry('a', 'done', '2026-09-26T00:00:00.000Z'),
      entry('b', 'done', '2026-09-25T00:00:00.000Z')
    ]
    expect(lastSuccessFor(history, 'a')).toBe('2026-09-26T00:00:00.000Z')
    expect(lastSuccessFor(history, 'c')).toBe('2026-09-26T00:00:00.000Z')
  })
})
