import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'fs/promises'
import { existsSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setDataDir } from '../src/main/paths'
import {
  KEEP_DIRECTORY,
  keepReplacedFiles,
  measureReplacedFiles,
  restoreDestination
} from '../src/main/restore/keep'
import { checkSpace, SPACE_HEADROOM } from '../src/main/system/disk'

describe('restoreDestination', () => {
  it('maps a snapshot path under the target', () => {
    expect(restoreDestination('/out', '/home/u/a.jpg')).toBe('/out/home/u/a.jpg')
    expect(restoreDestination('/out/', 'home/u/a.jpg')).toBe('/out/home/u/a.jpg')
  })
})

describe('keepReplacedFiles', () => {
  let work = ''
  let target = ''

  beforeEach(async () => {
    work = await mkdtemp(join(tmpdir(), 'savr-keep-'))
    target = join(work, 'restore')
    await mkdir(join(target, 'home', 'u'), { recursive: true })
    await writeFile(join(target, 'home', 'u', 'a.jpg'), 'original-a')
    await writeFile(join(target, 'home', 'u', 'b.jpg'), 'original-b')
    // A file that the snapshot does not contain must be left alone.
    await writeFile(join(target, 'home', 'u', 'keep-me.jpg'), 'untouched')
  })

  afterEach(async () => {
    if (work) await rm(work, { recursive: true, force: true })
  })

  it('moves the existing files aside and leaves everything else alone', async () => {
    const result = await keepReplacedFiles(
      target,
      ['/home/u/a.jpg', '/home/u/missing.jpg', '/home/u/dir'],
      { timestamp: '20260101-000000' }
    )

    expect(result.kept).toBe(1)
    expect(result.bytes).toBe('original-a'.length)
    expect(result.failures).toEqual([])
    expect(result.keepDir).toBe(join(target, KEEP_DIRECTORY, '20260101-000000'))

    // The original files are gone, their copies are intact, and untouched files survive.
    expect(existsSync(join(target, 'home', 'u', 'a.jpg'))).toBe(false)
    expect(await readFile(join(result.keepDir as string, 'home', 'u', 'a.jpg'), 'utf8')).toBe(
      'original-a'
    )
    expect(await readFile(join(target, 'home', 'u', 'keep-me.jpg'), 'utf8')).toBe('untouched')
    expect(existsSync(join(target, 'home', 'u', 'b.jpg'))).toBe(true)
  })

  it('does nothing when the target has no matching files', async () => {
    const result = await keepReplacedFiles(target, ['/nope/x.jpg'])
    expect(result.kept).toBe(0)
    expect(result.keepDir).toBeNull()
  })

  it('ignores snapshot paths that are not absolute', async () => {
    const result = await keepReplacedFiles(target, ['home/u/a.jpg'])
    expect(result.kept).toBe(0)
  })

  it('skips directories', async () => {
    await mkdir(join(target, 'home', 'u', 'folder'), { recursive: true })
    const result = await keepReplacedFiles(target, ['/home/u/folder'])
    expect(result.kept).toBe(0)
  })

  it('uses a timestamped folder by default', async () => {
    const result = await keepReplacedFiles(target, ['/home/u/a.jpg'])
    expect(result.keepDir).toMatch(new RegExp(`${KEEP_DIRECTORY}/\\d{8}-\\d{6}$`))
  })

  it('measures what a restore would move aside', async () => {
    const measured = await measureReplacedFiles(target, [
      '/home/u/a.jpg',
      '/home/u/b.jpg',
      '/home/u/none.jpg'
    ])
    expect(measured.files).toBe(2)
    expect(measured.bytes).toBe('original-a'.length + 'original-b'.length)
  })
})

describe('checkSpace', () => {
  let work = ''

  beforeEach(async () => {
    work = await mkdtemp(join(tmpdir(), 'savr-space-'))
  })

  afterEach(async () => {
    if (work) await rm(work, { recursive: true, force: true })
  })

  it('reports the free space for a local destination', async () => {
    const result = await checkSpace(work, 1024)
    expect(result.availableBytes).not.toBeNull()
    expect(result.availableBytes as number).toBeGreaterThan(0)
    expect(result.requiredBytes).toBe(Math.round(1024 * SPACE_HEADROOM))
    expect(result.ok).toBe(true)
    expect(result.totalBytes as number).toBeGreaterThan(0)
  })

  it('refuses when the expectation already exceeds the free space', async () => {
    const free = (await checkSpace(work, 1)).availableBytes as number
    const result = await checkSpace(work, free)
    // The headroom is added on top, so asking for everything that is free must be refused.
    expect(result.requiredBytes).toBeGreaterThan(free)
    expect(result.ok).toBe(false)
  })

  it('accepts a plausible expectation below the free space', async () => {
    const free = (await checkSpace(work, 1)).availableBytes as number
    const result = await checkSpace(work, Math.floor(free / 100))
    expect(result.ok).toBe(true)
  })

  it('skips the check for a remote repository', async () => {
    const result = await checkSpace('sftp:user@host:/srv/repo', 10 ** 12)
    expect(result.ok).toBe(true)
    expect(result.availableBytes).toBeNull()
  })

  it('walks up to an existing parent for a not-yet-created repository', async () => {
    const result = await checkSpace(join(work, 'deep', 'not', 'created'), 1024)
    expect(result.availableBytes).not.toBeNull()
  })
})

describe('scan cache storage', () => {
  it('is not created until something is saved', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'savr-cache-'))
    setDataDir(dir)
    expect(existsSync(join(dir, 'scan-cache.json'))).toBe(false)
    const info = await stat(dir)
    expect(info.isDirectory()).toBe(true)
    await rm(dir, { recursive: true, force: true })
  })
})
