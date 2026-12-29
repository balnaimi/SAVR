import { mkdtemp, readFile, rm, writeFile, access } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  appendHistory,
  loadActiveRepository,
  loadHistory,
  loadRepositories,
  loadRepository,
  loadSettings,
  loadSets,
  saveActiveRepositoryId,
  saveRepositories,
  saveRepository,
  saveSettings,
  saveSets
} from '../src/main/store'
import { setDataDir } from '../src/main/paths'
import { DEFAULT_RETENTION, DEFAULT_RULES, DEFAULT_SCHEDULE } from '../src/shared/types'
import type { BackupSet, HistoryEntry, RepositoryConfig } from '../src/shared/types'

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'savr-store-'))
  setDataDir(dir)
})

afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
})

async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

describe('default language', () => {
  it('defaults to English when no settings file exists', async () => {
    const settings = await loadSettings()
    expect(settings.language).toBe('en')
    expect(settings.interfaceMode).toBe('simple')
  })

  it('stores an explicit language choice', async () => {
    const settings = await loadSettings()
    await saveSettings({ ...settings, language: 'ar' })
    const raw = JSON.parse(await readFile(join(dir, 'settings.json'), 'utf8'))
    expect(raw.language).toBe('ar')

    const loaded = await loadSettings()
    expect(loaded.language).toBe('ar')
  })

  it('keeps other settings when the language changes', async () => {
    const before = await loadSettings()
    await saveSettings({ ...before, language: 'ar' })
    const after = await loadSettings()
    expect(after.language).toBe('ar')
    expect(after.general.historyLimit).toBeGreaterThan(0)
  })

  it('keeps existing installations with a repository in Advanced mode', async () => {
    await saveRepository({
      id: 'default',
      name: 'Existing backup',
      kind: 'local',
      location: '/mnt/existing-repo',
      initialized: true,
      hasPassword: false
    })
    expect((await loadSettings()).interfaceMode).toBe('advanced')
  })

  it('lets an existing repository be switched to Simple explicitly', async () => {
    await saveRepository({
      id: 'default',
      name: 'Existing backup',
      kind: 'local',
      location: '/mnt/existing-repo',
      initialized: true,
      hasPassword: false
    })
    const settings = await loadSettings()
    expect(settings.interfaceMode).toBe('advanced')
    await saveSettings({ ...settings, interfaceMode: 'simple' })
    expect((await loadSettings()).interfaceMode).toBe('simple')
  })
})

describe('repository and sets persistence', () => {
  it('round-trips the repository configuration', async () => {
    expect(await loadRepository()).toBeNull()
    const repository: RepositoryConfig = {
      id: 'default',
      name: 'savr',
      kind: 'local',
      location: '/mnt/disk2/savr',
      initialized: true,
      hasPassword: true
    }
    await saveRepository(repository)
    expect(await loadRepository()).toEqual(repository)
  })

  it('ignores a repository file without a location', async () => {
    await writeFile(join(dir, 'repository.json'), JSON.stringify({ kind: 'local' }), 'utf8')
    expect(await loadRepository()).toBeNull()
  })

  it('reads an older single-repository file as a one-element list', async () => {
    // Installations made before multiple repositories existed must keep working.
    await writeFile(
      join(dir, 'repository.json'),
      JSON.stringify({ kind: 'local', location: '/mnt/old/repo', initialized: true }),
      'utf8'
    )
    const repositories = await loadRepositories()
    expect(repositories).toHaveLength(1)
    expect(repositories[0]).toMatchObject({
      id: 'default',
      location: '/mnt/old/repo',
      initialized: true,
      name: 'repo'
    })
    expect((await loadActiveRepository())?.location).toBe('/mnt/old/repo')
  })

  it('keeps several repositories and remembers which one is active', async () => {
    const make = (id: string, name: string, location: string): RepositoryConfig => ({
      id,
      name,
      kind: 'local',
      location,
      initialized: true,
      hasPassword: false
    })
    await saveRepositories([make('a', 'Photos', '/mnt/photos'), make('b', 'Videos', '/mnt/videos')])
    expect((await loadRepositories()).map((item) => item.id)).toEqual(['a', 'b'])

    // The first one is active until something else is chosen.
    expect((await loadActiveRepository())?.id).toBe('a')

    await saveActiveRepositoryId('b')
    expect((await loadActiveRepository())?.id).toBe('b')

    // An unknown id falls back to the first repository instead of returning nothing.
    await saveActiveRepositoryId('missing')
    expect((await loadActiveRepository())?.id).toBe('a')
  })

  it('saving one repository keeps the others', async () => {
    const make = (id: string, location: string): RepositoryConfig => ({
      id,
      name: id,
      kind: 'local',
      location,
      initialized: true,
      hasPassword: false
    })
    await saveRepositories([make('a', '/mnt/a'), make('b', '/mnt/b')])
    await saveRepository({ ...make('b', '/mnt/b2'), name: 'Renamed' })

    const repositories = await loadRepositories()
    expect(repositories.map((item) => item.location)).toEqual(['/mnt/a', '/mnt/b2'])
    expect(repositories.find((item) => item.id === 'b')?.name).toBe('Renamed')
    // Saving a repository also makes it the active one.
    expect(await loadActiveRepository()).toMatchObject({ id: 'b' })
  })

  it('adds a new repository when the id is unknown', async () => {
    await saveRepositories([
      {
        id: 'a',
        name: 'a',
        kind: 'local',
        location: '/mnt/a',
        initialized: true,
        hasPassword: false
      }
    ])
    await saveRepository({
      id: 'c',
      name: 'c',
      kind: 'local',
      location: '/mnt/c',
      initialized: false,
      hasPassword: false
    })
    expect((await loadRepositories()).map((item) => item.id)).toEqual(['a', 'c'])
  })

  it('round-trips backup sets and drops malformed entries', async () => {
    const set: BackupSet = {
      id: 'set-1',
      name: 'Photos',
      repoId: 'default',
      roots: ['/home/u/Pictures'],
      rules: { ...DEFAULT_RULES },
      tags: ['set:set-1'],
      groupBy: 'host,tags',
      compression: '',
      retention: { ...DEFAULT_RETENTION },
      schedule: { ...DEFAULT_SCHEDULE },
      createdAt: '2026-01-01T00:00:00.000Z',
      lastRunAt: null,
      lastSnapshotId: null
    }
    await saveSets([set])
    expect(await loadSets()).toEqual([set])

    await writeFile(join(dir, 'sets.json'), JSON.stringify([set, { name: 'broken' }]), 'utf8')
    expect((await loadSets()).map((item) => item.id)).toEqual(['set-1'])
  })
})

describe('history', () => {
  it('prepends new entries and keeps the configured limit', async () => {
    const entry = (id: string): HistoryEntry => ({
      id,
      kind: 'backup',
      setId: 'set-1',
      setName: 'Photos',
      status: 'done',
      startedAt: '2026-01-01T00:00:00.000Z',
      finishedAt: '2026-01-01T00:01:00.000Z',
      filesProcessed: 10,
      bytesProcessed: 1000,
      dataAdded: 100,
      message: 'ok',
      errorCount: 0,
      errors: []
    })
    await appendHistory(entry('a'), 3)
    await appendHistory(entry('b'), 3)
    await appendHistory(entry('c'), 3)
    const history = await appendHistory(entry('d'), 3)
    expect(history.map((item) => item.id)).toEqual(['d', 'c', 'b'])
    expect((await loadHistory())[0].id).toBe('d')
  })

  it('treats a missing history file as empty', async () => {
    expect(await loadHistory()).toEqual([])
    expect(await exists(join(dir, 'history.json'))).toBe(false)
  })
})
