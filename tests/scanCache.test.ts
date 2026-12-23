import { mkdir, mkdtemp, rm, utimes, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setDataDir } from '../src/main/paths'
import { rulesFingerprint, ScanCache } from '../src/main/filter/scanCache'
import { walkRoots } from '../src/main/filter/walk'
import { DEFAULT_RULES } from '../src/shared/types'
import type { FilterRules } from '../src/shared/types'

const rules: FilterRules = {
  ...DEFAULT_RULES,
  mode: 'categories',
  categories: ['images'],
  excludeHidden: true,
  excludeDirs: []
}

let dataDir = ''
let root = ''
let cache: ScanCache | null = null

/**
 * Directory mtimes have one-second granularity on some filesystems, so a test that needs a
 * changed directory has to move the timestamp explicitly instead of relying on timing.
 */
async function bumpMtime(path: string): Promise<void> {
  const now = new Date()
  await utimes(path, now, new Date(now.getTime() + 2000))
}

async function scan(withCache: boolean) {
  let hits = 0
  const result = await walkRoots([root], {
    rules,
    collectSizes: true,
    // maxEntries makes the walk retain the entry list; totals are counted regardless.
    maxEntries: 1000,
    cache: withCache && cache ? cache : undefined,
    onCacheHit: () => {
      hits++
    }
  })
  return { result, hits }
}

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'savr-cache-data-'))
  setDataDir(dataDir)
  root = await mkdtemp(join(tmpdir(), 'savr-cache-tree-'))
  await mkdir(join(root, 'a', 'b'), { recursive: true })
  await mkdir(join(root, 'c'), { recursive: true })
  await writeFile(join(root, 'a', 'one.jpg'), Buffer.alloc(1000, 1))
  await writeFile(join(root, 'a', 'b', 'two.jpg'), Buffer.alloc(2000, 2))
  await writeFile(join(root, 'c', 'notes.txt'), Buffer.alloc(300, 3))
  cache = await ScanCache.load('set-1', rulesFingerprint(rules))
})

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true }).catch(() => undefined)
  await rm(root, { recursive: true, force: true }).catch(() => undefined)
})

describe('scan cache', () => {
  it('returns the same result on a cached scan as on a cold one', async () => {
    const cold = await scan(false)
    expect(cold.hits).toBe(0)
    expect(cold.result.files).toBe(2)

    const warm = await scan(true)
    // The first cached pass has nothing stored yet, so it fills the cache instead.
    expect(warm.result.files).toBe(2)
    expect(cache?.size).toBeGreaterThan(0)
  })

  it('serves the second cached scan from the captures', async () => {
    await scan(true)
    await cache?.save()

    const stored = await ScanCache.load('set-1', rulesFingerprint(rules))
    expect(stored.size).toBeGreaterThan(0)

    cache = stored
    const warm = await scan(true)
    expect(warm.hits).toBeGreaterThan(0)
    expect(warm.result.files).toBe(2)
    expect(warm.result.entries.map((entry) => entry.path).sort()).toEqual(
      [join(root, 'a', 'b', 'two.jpg'), join(root, 'a', 'one.jpg')].sort()
    )
    // Byte totals survive the cache round trip.
    expect(warm.result.bytes).toBe(3000)
  })

  it('sees a file added to a cached directory', async () => {
    await scan(true)
    await cache?.save()

    await writeFile(join(root, 'a', 'three.jpg'), Buffer.alloc(500, 4))
    await bumpMtime(join(root, 'a'))

    cache = await ScanCache.load('set-1', rulesFingerprint(rules))
    const warm = await scan(true)
    expect(warm.result.files).toBe(3)
    expect(warm.result.bytes).toBe(3500)
  })

  it('sees a file removed from a cached directory', async () => {
    await scan(true)
    await cache?.save()

    await rm(join(root, 'a', 'one.jpg'))
    await bumpMtime(join(root, 'a'))

    cache = await ScanCache.load('set-1', rulesFingerprint(rules))
    const warm = await scan(true)
    expect(warm.result.files).toBe(1)
    expect(warm.result.bytes).toBe(2000)
  })

  it('discards captures taken under different rules', async () => {
    await scan(true)
    await cache?.save()

    const documentsRules: FilterRules = { ...rules, categories: ['documents'] }
    // Loading with a different fingerprint must not hand back the image captures.
    const discarded = await ScanCache.load('set-1', rulesFingerprint(documentsRules))
    expect(discarded.size).toBe(0)

    const documents = await walkRoots([root], {
      rules: documentsRules,
      collectSizes: true,
      maxEntries: 1000,
      cache: discarded
    })
    expect(documents.files).toBe(1)
    expect(documents.entries[0]?.path).toBe(join(root, 'c', 'notes.txt'))

    // ...and loading with the original rules still finds them.
    const original = await ScanCache.load('set-1', rulesFingerprint(rules))
    expect(original.size).toBeGreaterThan(0)
  })

  it('captures hidden files so a scan that includes them finds them', async () => {
    await writeFile(join(root, 'a', '.hidden.jpg'), Buffer.alloc(700, 5))
    const hiddenRules: FilterRules = { ...rules, excludeHidden: false }
    const hiddenCache = await ScanCache.load('set-hidden', rulesFingerprint(hiddenRules))
    const first = await walkRoots([root], {
      rules: hiddenRules,
      collectSizes: true,
      maxEntries: 1000,
      cache: hiddenCache
    })
    expect(first.files).toBe(3)
    await hiddenCache.save()

    const warm = await walkRoots([root], {
      rules: hiddenRules,
      collectSizes: true,
      maxEntries: 1000,
      cache: await ScanCache.load('set-hidden', rulesFingerprint(hiddenRules))
    })
    expect(warm.files).toBe(3)
    expect(warm.entries.map((entry) => entry.path)).toContain(join(root, 'a', '.hidden.jpg'))
    expect(warm.bytes).toBe(3700)
  })

  it('drops captures for directories that are gone', async () => {
    await scan(true)
    const before = cache?.size ?? 0
    expect(before).toBeGreaterThan(0)

    await rm(join(root, 'c'), { recursive: true, force: true })
    cache = await ScanCache.load('set-1', rulesFingerprint(rules))
    await scan(true)
    const pruned = cache?.prune() ?? 0
    expect(pruned).toBeGreaterThan(0)
    expect(cache?.size).toBeLessThan(before)
  })

  it('falls back to a full read when the directory changed', async () => {
    await scan(true)
    await cache?.save()

    // A brand new file inside an untouched directory: the capture is stale and must not win.
    await writeFile(join(root, 'c', 'extra.txt'), Buffer.alloc(10, 9))
    await bumpMtime(join(root, 'c'))

    cache = await ScanCache.load('set-1', rulesFingerprint(rules))
    const warm = await scan(true)
    expect(warm.result.files).toBe(2)
  })

  it('does not cache a partial scan', async () => {
    await walkRoots([root], {
      rules,
      collectSizes: true,
      stopAfter: 1,
      cache
    })
    // Only a completed listing may be trusted, so the root capture must not be usable.
    const second = await scan(true)
    expect(second.result.files).toBe(2)
  })

  it('starts empty for an unknown set', async () => {
    const other = await ScanCache.load('set-does-not-exist', rulesFingerprint(rules))
    expect(other.size).toBe(0)
    expect(other.prune()).toBe(0)
  })

  it('round-trips through disk', async () => {
    await scan(true)
    await cache?.save()
    const reloaded = await ScanCache.load('set-1', rulesFingerprint(rules))
    expect(reloaded.size).toBe(cache?.size)
    await ScanCache.clearAll()
    const cleared = await ScanCache.load('set-1', rulesFingerprint(rules))
    expect(cleared.size).toBe(0)
  })
})
