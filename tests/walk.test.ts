import { mkdtemp, mkdir, rm, symlink, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { walkRoots } from '../src/main/filter/walk'
import { DEFAULT_RULES } from '../src/shared/types'
import type { FilterRules } from '../src/shared/types'

let root = ''

function rules(patch: Partial<FilterRules> = {}): FilterRules {
  return { ...DEFAULT_RULES, ...patch }
}

async function makeFile(relative: string, bytes: number, mtime?: Date): Promise<string> {
  const target = join(root, relative)
  await mkdir(join(target, '..'), { recursive: true })
  await writeFile(target, Buffer.alloc(bytes, 7))
  if (mtime) {
    const { utimes } = await import('fs/promises')
    await utimes(target, mtime, mtime)
  }
  return target
}

/** Writes a file whose first bytes are a real file signature. */
async function makeMagicFile(relative: string, header: number[], bytes = 4096): Promise<string> {
  const target = join(root, relative)
  await mkdir(join(target, '..'), { recursive: true })
  const buffer = Buffer.alloc(bytes, 9)
  Buffer.from(header).copy(buffer, 0)
  await writeFile(target, buffer)
  return target
}

const JPEG = [0xff, 0xd8, 0xff, 0xe0]
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const PDF = [...'%PDF-1.7'].map((character) => character.charCodeAt(0))

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'savr-walk-'))
  await makeFile('photos/a.jpg', 1000)
  await makeFile('photos/2024/b.JPG', 2000)
  await makeFile('photos/c.png', 3000)
  await makeFile('photos/d.heic', 4000)
  await makeFile('photos/notes.txt', 500)
  await makeFile('videos/v.mp4', 5000)
  await makeFile('docs/deep/report.pdf', 600)
  await makeFile('docs/deep/raw.bin', 700)
  await makeFile('mixed/clip.mov', 800)
  await makeFile('mixed/noext', 900)
  await makeFile('mixed/.hidden.jpg', 100)
  await makeFile('.hidden-dir/.hidden.jpg', 100)
  await makeFile('.hidden-dir/visible.jpg', 100)
  await makeFile('node_modules/pkg/index.jpg', 100)
  await makeFile('.git/objects/x.jpg', 100)
  await makeFile('old/ancient.jpg', 100, new Date('2001-01-01T00:00:00Z'))
  await makeFile('big/huge.jpg', 5_000_000)
  // Files with no extension at all: the desktop reads their header, so should the app.
  await makeMagicFile('noext/photo', JPEG)
  await makeMagicFile('noext/image', PNG)
  await makeMagicFile('noext/report', PDF)
  await makeMagicFile('noext/mystery', [0x00, 0x01, 0x02, 0x03])
  // A wrong extension on real image data.
  await makeMagicFile('noext/mislabelled.dat', JPEG)
  try {
    await symlink(join(root, 'photos/a.jpg'), join(root, 'link.jpg'))
  } catch {
    // symlinks may be unavailable; the test tolerates that
  }
})

afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true })
})

describe('walkRoots', () => {
  it('selects only the requested file types anywhere under the root', async () => {
    const result = await walkRoots([root], {
      rules: rules({
        mode: 'categories',
        categories: ['images'],
        excludeHidden: true,
        excludeDirs: []
      }),
      maxEntries: 1000
    })
    const names = result.entries.map((entry) => entry.path.replace(`${root}/`, '')).sort()
    expect(names).toEqual(
      [
        'big/huge.jpg',
        'link.jpg',
        'node_modules/pkg/index.jpg',
        'old/ancient.jpg',
        'photos/2024/b.JPG',
        'photos/a.jpg',
        'photos/c.png',
        'photos/d.heic'
      ].sort()
    )
    expect(result.files).toBe(names.length)
    expect(result.byCategory.images.files).toBe(names.length)
    expect(result.byCategory.videos.files).toBe(0)
    expect(result.extensions.get('jpg')?.files).toBeGreaterThanOrEqual(3)
  })

  it('can include hidden files and hidden folders', async () => {
    const withoutHidden = await walkRoots([root], {
      rules: rules({ mode: 'all', excludeHidden: true, excludeDirs: [] }),
      maxEntries: 1000
    })
    const hiddenNames = withoutHidden.entries.map((entry) => entry.path.replace(`${root}/`, ''))
    expect(hiddenNames).not.toContain('mixed/.hidden.jpg')
    expect(hiddenNames.some((name) => name.startsWith('.hidden-dir/'))).toBe(false)
    expect(withoutHidden.excluded.byHidden).toBeGreaterThan(0)

    const withHidden = await walkRoots([root], {
      rules: rules({ mode: 'all', excludeHidden: false, excludeDirs: [] }),
      maxEntries: 1000
    })
    const allNames = withHidden.entries.map((entry) => entry.path.replace(`${root}/`, ''))
    // Dot-prefixed files and folders are both selected once the rule is off.
    expect(allNames).toContain('mixed/.hidden.jpg')
    expect(allNames).toContain('.hidden-dir/.hidden.jpg')
    expect(allNames).toContain('.hidden-dir/visible.jpg')
    expect(withHidden.files).toBeGreaterThan(withoutHidden.files)
    expect(withHidden.excluded.byHidden).toBe(0)
  })

  it('recognises images by content when the extension is missing', async () => {
    const extensionsOnly = await walkRoots([join(root, 'noext')], {
      rules: rules({ mode: 'categories', categories: ['images'], excludeHidden: true }),
      maxEntries: 1000
    })
    expect(extensionsOnly.files).toBe(0)
    expect(extensionsOnly.detectedByContent).toBe(0)

    const byContent = await walkRoots([join(root, 'noext')], {
      rules: rules({
        mode: 'categories',
        categories: ['images'],
        excludeHidden: true,
        detectByContent: true
      }),
      maxEntries: 1000
    })
    const names = byContent.entries.map((entry) => entry.path.replace(`${root}/noext/`, '')).sort()
    // photo (jpeg header), image (png header) and the mislabelled .dat all count as images.
    expect(names).toEqual(['image', 'mislabelled.dat', 'photo'])
    expect(byContent.detectedByContent).toBe(3)
    expect(byContent.byCategory.images.files).toBe(3)
    expect(byContent.bytes).toBeGreaterThan(0)
  })

  it('detects documents and videos by content too', async () => {
    const documents = await walkRoots([join(root, 'noext')], {
      rules: rules({
        mode: 'categories',
        categories: ['documents'],
        excludeHidden: true,
        detectByContent: true
      }),
      maxEntries: 1000
    })
    expect(documents.entries.map((entry) => entry.path.replace(`${root}/noext/`, ''))).toEqual([
      'report'
    ])

    const videos = await walkRoots([join(root, 'noext')], {
      rules: rules({
        mode: 'categories',
        categories: ['videos'],
        excludeHidden: true,
        detectByContent: true
      }),
      maxEntries: 1000
    })
    expect(videos.files).toBe(0)
  })

  it('keeps unmatched files out when content detection is on', async () => {
    const result = await walkRoots([join(root, 'noext')], {
      rules: rules({
        mode: 'categories',
        categories: ['images'],
        excludeHidden: true,
        detectByContent: true
      }),
      maxEntries: 1000
    })
    const names = result.entries.map((entry) => entry.path.replace(`${root}/noext/`, ''))
    // "mystery" has no recognisable header, so it is still skipped.
    expect(names).not.toContain('mystery')
    expect(result.excluded.byExtension).toBeGreaterThanOrEqual(1)
  })

  it('counts every match even when only a sample is retained', async () => {
    const all = await walkRoots([root], {
      rules: rules({ mode: 'categories', categories: ['images'] }),
      maxEntries: 1000
    })
    const sampled = await walkRoots([root], {
      rules: rules({ mode: 'categories', categories: ['images'] }),
      maxEntries: 2
    })
    // Totals stay exact; only the retained sample list is capped.
    expect(sampled.files).toBe(all.files)
    expect(sampled.entries.length).toBe(2)
    expect(sampled.partial).toBe(false)
    expect(all.files).toBeGreaterThan(2)
  })

  it('stops early when stopAfter is reached', async () => {
    const result = await walkRoots([root], {
      rules: rules({ mode: 'categories', categories: ['images'] }),
      stopAfter: 2
    })
    expect(result.files).toBe(2)
    expect(result.partial).toBe(true)
  })

  it('includes unknown extensions when "other" is selected', async () => {
    const result = await walkRoots([root], {
      rules: rules({ mode: 'categories', categories: ['other'], excludeHidden: true }),
      maxEntries: 1000
    })
    const names = result.entries.map((entry) => entry.path.replace(`${root}/`, ''))
    expect(names).toContain('mixed/noext')
    expect(names).toContain('docs/deep/raw.bin')
    expect(names).not.toContain('photos/a.jpg')
  })

  it('backs up everything in mode "all"', async () => {
    const result = await walkRoots([join(root, 'mixed')], {
      rules: rules({ mode: 'all', excludeHidden: false }),
      maxEntries: 1000
    })
    const names = result.entries.map((entry) => entry.path.replace(`${root}/mixed/`, '')).sort()
    expect(names).toEqual(['.hidden.jpg', 'clip.mov', 'noext'])
  })

  it('skips the excluded directory names', async () => {
    const result = await walkRoots([root], {
      rules: rules({
        mode: 'categories',
        categories: ['images'],
        excludeDirs: ['node_modules', '.git'],
        excludeHidden: true
      }),
      maxEntries: 1000
    })
    const names = result.entries.map((entry) => entry.path.replace(`${root}/`, ''))
    expect(names.some((name) => name.startsWith('node_modules'))).toBe(false)
    expect(names.some((name) => name.startsWith('.git'))).toBe(false)
    expect(result.excluded.byDirectory).toBeGreaterThanOrEqual(2)
  })

  it('applies the size limits', async () => {
    const result = await walkRoots([join(root, 'big'), join(root, 'photos')], {
      rules: rules({
        mode: 'categories',
        categories: ['images'],
        maxFileSize: 10_000,
        excludeHidden: true
      }),
      maxEntries: 1000
    })
    const names = result.entries.map((entry) => entry.path.replace(`${root}/`, ''))
    expect(names).not.toContain('big/huge.jpg')
    expect(names).toContain('photos/a.jpg')
    expect(result.excluded.bySize).toBeGreaterThanOrEqual(1)
  })

  it('applies the age filter', async () => {
    const result = await walkRoots([join(root, 'old'), join(root, 'photos')], {
      rules: rules({
        mode: 'categories',
        categories: ['images'],
        modifiedWithinDays: 30,
        excludeHidden: true
      }),
      maxEntries: 1000
    })
    const names = result.entries.map((entry) => entry.path.replace(`${root}/`, ''))
    expect(names).not.toContain('old/ancient.jpg')
    expect(names).toContain('photos/a.jpg')
    expect(result.excluded.byAge).toBeGreaterThanOrEqual(1)
  })

  it('honours the extension deny-list', async () => {
    const result = await walkRoots([join(root, 'photos')], {
      rules: rules({
        mode: 'categories',
        categories: ['images'],
        excludedExtensions: ['png'],
        excludeHidden: true
      }),
      maxEntries: 1000
    })
    const names = result.entries.map((entry) => entry.path.replace(`${root}/`, ''))
    expect(names).toContain('photos/a.jpg')
    expect(names).not.toContain('photos/c.png')
  })

  it('reports unreadable roots instead of throwing', async () => {
    const result = await walkRoots([join(root, 'does-not-exist')], { rules: rules() })
    expect(result.files).toBe(0)
    expect(result.excluded.unreadable).toBe(1)
  })

  it('stops when the signal is aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const result = await walkRoots([root], { rules: rules(), signal: controller.signal })
    expect(result.files).toBe(0)
    expect(result.partial).toBe(true)
  })

  it('records entries even when the caller passes no callback', async () => {
    // Regression: recording used to sit behind `options.onSelect?.()`, so a caller that only
    // asked for maxEntries got zero entries back.
    const result = await walkRoots([join(root, 'photos')], {
      rules: rules({ mode: 'categories', categories: ['images'], excludeHidden: true }),
      maxEntries: 100
    })
    expect(result.files).toBe(4)
    expect(result.entries).toHaveLength(4)
  })

  it('streams every selected path through onSelect', async () => {
    const seen: string[] = []
    const result = await walkRoots([join(root, 'photos')], {
      rules: rules({ mode: 'categories', categories: ['images'], excludeHidden: true }),
      onSelect: (entry) => seen.push(entry.path)
    })
    expect(seen.length).toBe(result.files)
    expect(seen.length).toBe(4)
  })
})
