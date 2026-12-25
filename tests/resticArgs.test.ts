import { describe, expect, it } from 'vitest'
import {
  backupArgs,
  checkArgs,
  LOCK_RETRY,
  dumpArgs,
  forgetArgs,
  initArgs,
  lsArgs,
  parseHealth,
  parseLsNodes,
  parseSnapshots,
  parseStats,
  parseSummary,
  restoreArgs,
  setTag,
  snapshotsArgs,
  statsArgs,
  unlockArgs
} from '../src/main/restic/commands'
import { describeExit, ResticError, toJobResult } from '../src/main/restic/runner'
import type { ResticRawResult } from '../src/main/restic/runner'
import { DEFAULT_RETENTION, DEFAULT_RULES } from '../src/shared/types'
import type { BackupSet } from '../src/shared/types'

function makeSet(patch: Partial<BackupSet> = {}): BackupSet {
  return {
    id: 'abc-123',
    name: 'Photos',
    roots: ['/home/u/Pictures'],
    rules: { ...DEFAULT_RULES },
    tags: ['set:abc-123'],
    groupBy: 'host,tags',
    compression: '',
    retention: { ...DEFAULT_RETENTION },
    createdAt: '2026-01-01T00:00:00.000Z',
    lastRunAt: null,
    lastSnapshotId: null,
    ...patch
  }
}

describe('backupArgs', () => {
  it('selects files from the manifest and never from the command line', () => {
    const args = backupArgs({
      location: '/mnt/backup/savr',
      set: makeSet(),
      manifestFile: '/tmp/manifest.raw',
      host: 'bazzite'
    })
    expect(args).toEqual([
      '-r',
      '/mnt/backup/savr',
      '--json',
      'backup',
      '--files-from-raw',
      '/tmp/manifest.raw',
      '--host',
      'bazzite',
      '--group-by',
      'host,tags',
      '--tag',
      'set:abc-123',
      '--one-file-system',
      '--exclude-caches'
    ])
  })

  it('passes every path as its own argument (no shell string is ever built)', () => {
    const args = backupArgs({
      location: '/tmp/repo with spaces',
      set: makeSet({ tags: ['a', 'b'] }),
      manifestFile: '/tmp/m.raw',
      host: 'h'
    })
    for (const value of args) expect(typeof value).toBe('string')
    expect(args.filter((value) => value === '--tag')).toHaveLength(2)
    expect(args).not.toContain('set:abc-123 --group-by host,tags')
  })

  it('omits the optional flags when the set does not request them', () => {
    const args = backupArgs({
      location: '/repo',
      set: makeSet({
        rules: { ...DEFAULT_RULES, oneFileSystem: false, excludeCaches: false },
        groupBy: '',
        compression: ''
      }),
      manifestFile: '/m.raw',
      host: 'h'
    })
    expect(args).not.toContain('--one-file-system')
    expect(args).not.toContain('--exclude-caches')
    expect(args).not.toContain('--group-by')
    expect(args).not.toContain('--compression')
  })

  it('adds the compression mode when set', () => {
    const args = backupArgs({
      location: '/repo',
      set: makeSet({ compression: 'max' }),
      manifestFile: '/m.raw',
      host: 'h'
    })
    expect(args).toContain('--compression')
    expect(args[args.indexOf('--compression') + 1]).toBe('max')
  })
})

describe('setTag', () => {
  it('namespaces the tag per backup set', () => {
    expect(setTag('abc')).toBe('set:abc')
  })
})

describe('restoreArgs', () => {
  it('writes into the chosen target with the requested overwrite policy', () => {
    const args = restoreArgs({
      location: '/repo',
      snapshotId: 'deadbeef',
      target: '/home/u/restore',
      includes: ['/home/u/Pictures/a.jpg'],
      excludes: ['/home/u/Pictures/tmp'],
      overwrite: 'if-newer',
      dryRun: true
    })
    expect(args).toEqual([
      '-r',
      '/repo',
      '--json',
      '--retry-lock',
      LOCK_RETRY,
      'restore',
      'deadbeef',
      '--target',
      '/home/u/restore',
      '--overwrite',
      'if-newer',
      '--include',
      '/home/u/Pictures/a.jpg',
      '--exclude',
      '/home/u/Pictures/tmp',
      '--dry-run'
    ])
  })

  it('restores the whole snapshot when nothing is selected', () => {
    const args = restoreArgs({
      location: '/repo',
      snapshotId: 'x',
      target: '/t',
      includes: [],
      excludes: [],
      overwrite: 'always',
      dryRun: false
    })
    expect(args).not.toContain('--include')
    expect(args).not.toContain('--dry-run')
  })
})

describe('other command arguments', () => {
  it('builds the read-only commands', () => {
    expect(initArgs('/repo')).toEqual(['-r', '/repo', '--json', 'init'])
    expect(unlockArgs('/repo')).toEqual(['-r', '/repo', '--json', 'unlock'])
    expect(statsArgs('/repo')).toEqual(['-r', '/repo', '--json', 'stats', '--mode', 'raw-data'])
    expect(snapshotsArgs('/repo')).toEqual(['-r', '/repo', '--json', 'snapshots'])
    expect(snapshotsArgs('/repo', ['set:1'])).toEqual([
      '-r',
      '/repo',
      '--json',
      'snapshots',
      '--tag',
      'set:1'
    ])
    expect(lsArgs('/repo', 'snap', '/home')).toEqual([
      '-r',
      '/repo',
      '--json',
      'ls',
      'snap',
      '/home'
    ])
    expect(checkArgs('/repo', '5%')).toEqual([
      '-r',
      '/repo',
      '--json',
      '--retry-lock',
      LOCK_RETRY,
      'check',
      '--read-data-subset',
      '5%'
    ])
    expect(dumpArgs('/repo', 'snap', '/home/a.jpg')).toEqual([
      '-r',
      '/repo',
      'dump',
      'snap',
      '/home/a.jpg'
    ])
  })
})

describe('forgetArgs', () => {
  it('applies the retention policy with prune', () => {
    const args = forgetArgs('/repo', [], DEFAULT_RETENTION, ['set:abc'])
    expect(args).toContain('--keep-last')
    expect(args).toContain('5')
    expect(args).toContain('--keep-daily')
    expect(args).toContain('--keep-monthly')
    expect(args).toContain('--prune')
    expect(args).toContain('--retry-lock')
    expect(args.filter((value) => value === '--tag')).toHaveLength(1)
  })

  it('targets explicit snapshots when ids are given', () => {
    const args = forgetArgs('/repo', ['aaa', 'bbb'])
    expect(args.slice(-2)).toEqual(['aaa', 'bbb'])
    expect(args).not.toContain('--keep-last')
    expect(args).toContain('--prune')
  })

  it('skips retention options set to zero', () => {
    const args = forgetArgs('/repo', [], {
      keepLast: 0,
      keepDaily: 3,
      keepWeekly: 0,
      keepMonthly: 0
    })
    expect(args).not.toContain('--keep-last')
    expect(args).toContain('--keep-daily')
    expect(args).not.toContain('--keep-weekly')
  })
})

describe('parseSnapshots', () => {
  it('normalises snapshot JSON and sorts newest first', () => {
    const snapshots = parseSnapshots([
      {
        id: 'aaaaaaaaaaaaaaaa',
        short_id: 'aaaaaaaa',
        time: '2026-01-01T10:00:00Z',
        hostname: 'h',
        paths: ['/home/u'],
        tags: ['set:1'],
        summary: { total_files_processed: 3, data_added: 100 }
      },
      { id: 'bbbbbbbbbbbbbbbb', time: '2026-02-01T10:00:00Z', tags: null }
    ])
    expect(snapshots).toHaveLength(2)
    expect(snapshots[0].id).toBe('bbbbbbbbbbbbbbbb')
    expect(snapshots[0].tags).toEqual([])
    expect(snapshots[1].shortId).toBe('aaaaaaaa')
    expect(snapshots[1].totalFilesProcessed).toBe(3)
    expect(snapshots[1].dataAdded).toBe(100)
  })

  it('ignores malformed input', () => {
    expect(parseSnapshots(null)).toEqual([])
    expect(parseSnapshots([{ time: 'x' }])).toEqual([])
    expect(parseSnapshots('nope')).toEqual([])
  })
})

describe('parseStats', () => {
  it('reads the raw-data totals', () => {
    expect(parseStats({ total_size: 1234, total_file_count: 9, snapshots_count: 2 })).toEqual({
      totalSize: 1234,
      snapshotsCount: 2
    })
    expect(parseStats(null)).toEqual({ totalSize: 0, snapshotsCount: 0 })
  })
})

describe('parseLsNodes', () => {
  it('keeps directories, files and links with a normalised type', () => {
    const nodes = parseLsNodes([
      { name: 'b', path: '/b', type: 'dir' },
      { name: 'a.jpg', path: '/a.jpg', type: 'file', size: 10 },
      { name: 'l', path: '/l', type: 'symlink' },
      { name: 'w', path: '/w', type: 'socket' },
      { path: '/no-name' }
    ])
    expect(nodes.map((node) => node.name)).toEqual(['a.jpg', 'b', 'l', 'w'])
    expect(nodes.map((node) => node.type)).toEqual(['file', 'dir', 'symlink', 'other'])
  })
})

describe('parseSummary', () => {
  it('maps the restic summary to the app shape', () => {
    expect(
      parseSummary({
        files_new: 1,
        files_changed: 2,
        files_unmodified: 3,
        dirs_new: 4,
        total_files_processed: 6,
        total_bytes_processed: 700,
        data_added: 800,
        data_added_packed: 900
      })
    ).toEqual({
      filesNew: 1,
      filesChanged: 2,
      filesUnmodified: 3,
      dirsNew: 4,
      totalFilesProcessed: 6,
      totalBytesProcessed: 700,
      dataAdded: 800,
      dataAddedPacked: 900
    })
    expect(parseSummary(null)).toBeUndefined()
  })
})

describe('parseHealth', () => {
  it('is healthy on a clean exit', () => {
    const report = parseHealth({ exitCode: 0, stderrLines: [], stdout: '' }, null)
    expect(report.ok).toBe(true)
    expect(report.errors).toEqual([])
  })

  it('collects errors and repair suggestions', () => {
    const report = parseHealth(
      {
        exitCode: 1,
        stderrLines: ['Fatal: unable to open repository'],
        stdout: '{"message_type":"error","message":"pack 12ab is broken"}'
      },
      '5%'
    )
    expect(report.ok).toBe(false)
    expect(report.readDataSubset).toBe('5%')
    expect(report.errors.join(' ')).toContain('pack 12ab is broken')
    expect(report.errors.join(' ')).toContain('unable to open repository')
  })
})

describe('exit codes', () => {
  it('maps the documented codes', () => {
    expect(describeExit(0)).toBe('ok')
    expect(describeExit(1)).toBe('fatal')
    expect(describeExit(3)).toBe('incomplete')
    expect(describeExit(10)).toBe('repositoryMissing')
    expect(describeExit(11)).toBe('repositoryLocked')
    expect(describeExit(12)).toBe('wrongPassword')
    expect(describeExit(99)).toBe('exit99')
    expect(describeExit(null)).toBe('spawnFailed')
  })
})

describe('toJobResult', () => {
  const raw: ResticRawResult = {
    status: 'done',
    exitCode: 0,
    stdout: '',
    stderrLines: [],
    summary: { files_new: 2, total_files_processed: 2, data_added: 10 },
    snapshotId: 'abc123',
    errorLines: [],
    logFile: '/tmp/log'
  }

  it('carries the snapshot id and summary for a successful backup', () => {
    const result = toJobResult('job-1', 'backup', raw, '2026-01-01T00:00:00.000Z')
    expect(result.status).toBe('done')
    expect(result.message).toBe('ok')
    expect(result.snapshotId).toBe('abc123')
    expect(result.summary?.filesNew).toBe(2)
  })

  it('reports the restic reason when the job failed', () => {
    const result = toJobResult(
      'job-2',
      'backup',
      { ...raw, status: 'failed', exitCode: 12, snapshotId: null, summary: null },
      '2026-01-01T00:00:00.000Z'
    )
    expect(result.message).toBe('wrongPassword')
    expect(result.summary).toBeUndefined()
  })
})

describe('ResticError', () => {
  it('carries the code and detail for the UI', () => {
    const error = new ResticError('wrongPassword', 12, 'invalid password')
    expect(error.code).toBe('wrongPassword')
    expect(error.exitCode).toBe(12)
    expect(error.detail).toBe('invalid password')
    expect(error.message).toContain('wrongPassword')
  })
})
