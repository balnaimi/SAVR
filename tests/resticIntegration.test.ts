import { execFile } from 'child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { existsSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { promisify } from 'util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { manifestPathFor, runSelection, writeManifest } from '../src/main/filter/selection'
import { setDataDir } from '../src/main/paths'
import { walkRoots } from '../src/main/filter/walk'
import { backupArgs, lsArgs, setTag } from '../src/main/restic/commands'
import { runRestic } from '../src/main/restic/runner'
import { runScheduledMaintenance } from '../src/main/service'
import { savePasswordFile } from '../src/main/security/keyring'
import {
  loadMaintenance,
  saveMaintenanceConfig,
  saveRepositories,
  saveSets
} from '../src/main/store'
import { DEFAULT_RETENTION, DEFAULT_RULES } from '../src/shared/types'
import type { BackupSet, FilterRules, RepositoryConfig } from '../src/shared/types'

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getVersion: () => 'test',
    getName: () => 'SAVR'
  },
  safeStorage: {
    isEncryptionAvailable: () => false
  }
}))

const execFileAsync = promisify(execFile)
const BINARY = join(process.cwd(), 'vendor', 'restic')
const PASSWORD = 'integration-test-password'
const enabled = process.env.SAVR_IT === '1' && existsSync(BINARY)

/**
 * Drives the real restic binary through the same argument builders the app uses.
 * Run with: SAVR_IT=1 npm test
 */
describe.runIf(enabled)('restic integration', () => {
  let work = ''
  let data = ''
  let repo = ''
  let passwordFile = ''

  function rules(patch: Partial<FilterRules> = {}): FilterRules {
    return { ...DEFAULT_RULES, excludeDirs: [], ...patch }
  }

  function resticEnv(): NodeJS.ProcessEnv {
    return {
      ...process.env,
      RESTIC_REPOSITORY: repo,
      RESTIC_PASSWORD_FILE: passwordFile,
      RESTIC_CACHE_DIR: join(work, 'cache'),
      LC_ALL: 'C.UTF-8'
    }
  }

  async function restic(args: string[]): Promise<{ stdout: string; stderr: string }> {
    return execFileAsync(BINARY, args, { env: resticEnv(), maxBuffer: 32 * 1024 * 1024 })
  }

  beforeAll(async () => {
    if (!enabled) return
    work = await mkdtemp(join(tmpdir(), 'savr-it-'))
    data = join(work, 'data')
    repo = join(work, 'repo')
    passwordFile = join(work, 'password')
    await writeFile(passwordFile, PASSWORD, { mode: 0o600 })
    // paths.ts is normally initialised by the Electron main process.
    setDataDir(join(work, 'userdata'))

    await mkdir(join(data, 'photos', '2024'), { recursive: true })
    await mkdir(join(data, 'docs'), { recursive: true })
    await mkdir(join(data, 'videos'), { recursive: true })
    await writeFile(join(data, 'photos', 'a.jpg'), Buffer.alloc(50_000, 1))
    await writeFile(join(data, 'photos', '2024', 'b.JPG'), Buffer.alloc(40_000, 2))
    await writeFile(join(data, 'photos', 'c.png'), Buffer.alloc(30_000, 3))
    await writeFile(join(data, 'photos', 'notes.txt'), Buffer.alloc(1_000, 4))
    await writeFile(join(data, 'docs', 'report.pdf'), Buffer.alloc(20_000, 5))
    await writeFile(join(data, 'videos', 'clip.mp4'), Buffer.alloc(60_000, 6))

    await restic(['-r', repo, 'init'])
  }, 60_000)

  afterAll(async () => {
    if (work) await rm(work, { recursive: true, force: true })
  })

  it('backs up exactly the files the selector chose', async () => {
    const selection = await walkRoots([data], {
      rules: rules({ mode: 'categories', categories: ['images'], excludeHidden: true }),
      maxEntries: 100
    })
    expect(selection.files).toBe(3)

    const manifest = await manifestPathFor('it-1')
    await writeManifest(
      selection.entries.map((entry) => entry.path),
      manifest
    )

    const set: BackupSet = {
      id: 'it',
      name: 'IT',
      roots: [data],
      rules: rules({ mode: 'categories', categories: ['images'], excludeHidden: true }),
      tags: [setTag('it')],
      groupBy: 'host,tags',
      compression: '',
      retention: { ...DEFAULT_RETENTION },
      createdAt: new Date().toISOString(),
      lastRunAt: null,
      lastSnapshotId: null
    }

    const { stdout } = await restic(
      backupArgs({ location: repo, set, manifestFile: manifest, host: 'it-host' })
    )
    const summary = JSON.parse(stdout.trim().split('\n').pop() ?? '{}')
    expect(summary.message_type).toBe('summary')
    expect(summary.total_files_processed).toBe(3)

    const listing = await restic(lsArgs(repo, 'latest'))
    const names = listing.stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { name?: string; type?: string })
      .filter((node) => node.type === 'file')
      .map((node) => node.name)
      .sort()
    expect(names).toEqual(['a.jpg', 'b.JPG', 'c.png'])
  }, 60_000)

  it('reports the byte totals the progress bar needs', async () => {
    // The fast selection path matches on names without a syscall per skipped file, so a
    // backup run asks for the sizes of the matched files only. Those totals are what the
    // progress card shows, and they must not be zero.
    const big = join(work, 'big')
    await mkdir(big, { recursive: true })
    for (let index = 0; index < 40; index++) {
      await writeFile(join(big, `f${index}.jpg`), Buffer.alloc(150_000, index % 251))
    }

    const withoutSizes = await runSelection({
      jobId: 'it-sizes-off',
      roots: [big],
      rules: rules({ mode: 'categories', categories: ['images'], excludeHidden: true })
    })
    expect(withoutSizes.preview.files).toBe(40)
    expect(withoutSizes.preview.bytes).toBe(0)
    await withoutSizes.cleanup()

    const selection = await runSelection({
      jobId: 'it-sizes-on',
      roots: [big],
      rules: rules({ mode: 'categories', categories: ['images'], excludeHidden: true }),
      collectSizes: true
    })
    expect(selection.preview.files).toBe(40)
    expect(selection.preview.bytes).toBe(6_000_000)

    // One NUL after every path: the manifest holds exactly the matched files.
    const manifest = await readFile(selection.manifestFile)
    expect(manifest.filter((byte) => byte === 0).length).toBe(40)

    const raw = await runRestic({
      jobId: 'it-sizes-on',
      label: 'sizes',
      args: [
        '-r',
        repo,
        '--json',
        'backup',
        '--files-from-raw',
        selection.manifestFile,
        '--host',
        'it-host',
        '--tag',
        setTag('sizes')
      ],
      binary: BINARY,
      env: resticEnv(),
      logDir: join(work, 'logs')
    })
    await selection.cleanup()

    expect(raw.exitCode).toBe(0)
    expect(raw.summary).not.toBeNull()
  }, 120_000)

  it('reports scan progress while selecting files', async () => {
    const many = join(work, 'many')
    await mkdir(many, { recursive: true })
    const writes: Promise<void>[] = []
    for (let index = 0; index < 4000; index++) {
      writes.push(
        writeFile(
          join(many, index % 2 === 0 ? `img${index}.jpg` : `note${index}.txt`),
          Buffer.alloc(512, index % 251)
        )
      )
    }
    await Promise.all(writes)

    const reports: Array<{ scanned: number; matched: number }> = []
    const selection = await runSelection({
      jobId: 'it-scan-progress',
      roots: [many],
      rules: rules({ mode: 'categories', categories: ['images'], excludeHidden: true }),
      collectSizes: true,
      onProgress: (scanned, matched) => reports.push({ scanned, matched })
    })

    expect(selection.preview.files).toBe(2000)
    expect(selection.preview.bytes).toBe(2000 * 512)
    // The scan reports at least once, and the counters only move forward.
    expect(reports.length).toBeGreaterThan(0)
    for (const report of reports) {
      expect(report.scanned).toBeGreaterThan(0)
      expect(report.matched).toBeLessThanOrEqual(report.scanned)
    }
    await selection.cleanup()
  }, 120_000)

  it('deduplicates an unchanged file on the next run', async () => {
    const selection = await walkRoots([data], {
      rules: rules({ mode: 'categories', categories: ['images'], excludeHidden: true }),
      maxEntries: 100
    })
    const manifest = await manifestPathFor('it-2')
    await writeManifest(
      selection.entries.map((entry) => entry.path),
      manifest
    )
    const set: BackupSet = {
      id: 'it',
      name: 'IT',
      roots: [data],
      rules: rules({ mode: 'categories', categories: ['images'], excludeHidden: true }),
      tags: [setTag('it')],
      groupBy: 'host,tags',
      compression: '',
      retention: { ...DEFAULT_RETENTION },
      createdAt: new Date().toISOString(),
      lastRunAt: null,
      lastSnapshotId: null
    }
    const { stdout } = await restic(
      backupArgs({ location: repo, set, manifestFile: manifest, host: 'it-host' })
    )
    const summary = JSON.parse(stdout.trim().split('\n').pop() ?? '{}')
    expect(summary.files_unmodified).toBe(3)
    // Only snapshot/tree metadata is written; the 120 KB of file data is fully deduplicated.
    expect(summary.data_added).toBeLessThan(20_000)
  }, 60_000)

  it('runs a scheduled repository check, restore drill, and retention', async () => {
    const id = 'it-maintenance'
    const repository: RepositoryConfig = {
      id,
      name: 'Integration maintenance',
      kind: 'local',
      location: repo,
      initialized: true,
      hasPassword: true
    }
    await saveRepositories([repository])
    await savePasswordFile(PASSWORD, id)
    const maintenanceSet: BackupSet = {
      id: 'it',
      name: 'IT',
      repoId: id,
      roots: [data],
      rules: rules({ mode: 'categories', categories: ['images'], excludeHidden: true }),
      tags: [setTag('it')],
      groupBy: 'host,tags',
      compression: '',
      retention: { ...DEFAULT_RETENTION, keepLast: 1, keepDaily: 0, keepWeekly: 0, keepMonthly: 0 },
      schedule: { kind: 'off' },
      createdAt: new Date().toISOString(),
      lastRunAt: null,
      lastSnapshotId: null
    }
    await saveSets([maintenanceSet])
    await saveMaintenanceConfig(id, {
      schedule: { kind: 'off' },
      check: true,
      drill: true,
      retention: true,
      readDataSubset: null
    })

    const run = await runScheduledMaintenance(id)
    expect(run.ok).toBe(true)
    expect(run.scheduled).toBe(true)
    expect(run.check?.ok).toBe(true)
    expect(run.drill?.ok).toBe(true)
    expect(run.drill?.filesChecked).toBeGreaterThan(0)
    expect(run.drill?.snapshotShortId).toBeTruthy()
    expect(run.retention?.ok).toBe(true)
    expect(run.retention?.sets).toBe(1)
    expect(run.retention?.removed).toBeGreaterThan(0)

    const stored = await loadMaintenance(id)
    expect(stored.lastRun?.id).toBe(run.id)
    expect(stored.lastCheck?.ok).toBe(true)
    expect(stored.lastDrill?.ok).toBe(true)
  }, 120_000)
})
