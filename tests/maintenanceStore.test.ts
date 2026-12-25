import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setDataDir } from '../src/main/paths'
import {
  loadMaintenance,
  removeMaintenance,
  saveMaintenanceCheck,
  saveMaintenanceConfig,
  saveMaintenanceDrill,
  saveMaintenanceRun
} from '../src/main/store'
import type { HealthReport, MaintenanceRun, RestoreDrillReport } from '../src/shared/types'

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'savr-maint-'))
  setDataDir(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const check: HealthReport = {
  checkedAt: '2026-12-25T01:00:00.000Z',
  ok: true,
  readDataSubset: '5%',
  errors: [],
  suggestion: null
}

const drill: RestoreDrillReport = {
  startedAt: '2026-12-25T01:01:00.000Z',
  finishedAt: '2026-12-25T01:01:02.000Z',
  ok: true,
  snapshotId: 'abc123',
  snapshotShortId: 'abc12345',
  snapshotTime: '2026-12-25T00:00:00.000Z',
  files: [{ path: '/data/a.txt', size: 12 }],
  filesChecked: 1,
  bytesChecked: 12,
  errors: [],
  durationMs: 2000
}

const run: MaintenanceRun = {
  id: 'run-1',
  repositoryId: 'repo-1',
  startedAt: '2026-12-25T01:00:00.000Z',
  finishedAt: '2026-12-25T01:02:00.000Z',
  scheduled: true,
  ok: true,
  message: 'ok',
  check,
  drill,
  retention: { ok: true, sets: 1, removed: 2, errors: [] },
  skipped: []
}

describe('maintenance store', () => {
  it('returns safe defaults for a repository with no maintenance file', async () => {
    const stored = await loadMaintenance('repo-1')
    expect(stored.config).toMatchObject({
      schedule: { kind: 'off' },
      check: true,
      drill: true,
      retention: false,
      readDataSubset: null
    })
    expect(stored.lastCheck).toBeNull()
    expect(stored.lastDrill).toBeNull()
    expect(stored.lastRun).toBeNull()
  })

  it('persists each result without losing concurrent updates', async () => {
    await Promise.all([
      saveMaintenanceCheck('repo-1', check),
      saveMaintenanceDrill('repo-1', drill)
    ])
    await saveMaintenanceRun('repo-1', run)

    const stored = await loadMaintenance('repo-1')
    expect(stored.lastCheck).toEqual(check)
    expect(stored.lastDrill).toEqual(drill)
    expect(stored.lastRun).toEqual(run)
  })

  it('round-trips the config and can remove a repository record', async () => {
    await saveMaintenanceConfig('repo-1', {
      schedule: { kind: 'weekly', weekday: 'Sun', hour: 4, minute: 30 },
      check: false,
      drill: true,
      retention: true,
      readDataSubset: null
    })
    let stored = await loadMaintenance('repo-1')
    expect(stored.config.schedule).toMatchObject({
      kind: 'weekly',
      weekday: 'Sun',
      hour: 4,
      minute: 30
    })
    expect(stored.config).toMatchObject({
      check: false,
      drill: true,
      retention: true
    })

    await removeMaintenance('repo-1')
    stored = await loadMaintenance('repo-1')
    expect(stored.config.check).toBe(true)
    expect(stored.lastRun).toBeNull()
  })
})
