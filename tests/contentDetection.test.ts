import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { walkRoots } from '../src/main/filter/walk'
import { DEFAULT_RULES } from '../src/shared/types'
import type { FilterRules } from '../src/shared/types'

/**
 * Content identification opens files the extension rules did not accept. These cases pin
 * down that it only ever does that for those files, so enabling it stays cheap.
 */
describe('content identification stays bounded', () => {
  let root = ''

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'savr-detect-'))
    const writes: Promise<void>[] = []
    // 400 files whose extension already matches: none of these may be opened.
    for (let index = 0; index < 400; index++) {
      writes.push(writeFile(join(root, `named${index}.jpg`), Buffer.alloc(2048, index % 251)))
    }
    // 40 files with no extension but a real image header.
    for (let index = 0; index < 40; index++) {
      const buffer = Buffer.alloc(2048, 0)
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]).copy(buffer, 0)
      writes.push(writeFile(join(root, `raw${index}`), buffer))
    }
    // 20 files with no extension and no recognisable header.
    for (let index = 0; index < 20; index++) {
      writes.push(writeFile(join(root, `junk${index}`), Buffer.alloc(64, 0x11)))
    }
    await Promise.all(writes)
  })

  afterAll(async () => {
    if (root) await rm(root, { recursive: true, force: true })
  })

  const base: FilterRules = {
    ...DEFAULT_RULES,
    mode: 'categories',
    categories: ['images'],
    excludeHidden: true,
    excludeDirs: []
  }

  it('selects nothing extra when the option is off', async () => {
    const result = await walkRoots([root], {
      rules: { ...base, detectByContent: false },
      maxEntries: 1000
    })
    expect(result.files).toBe(400)
    expect(result.detectedByContent).toBe(0)
  })

  it('adds only the files whose header matches, and counts them', async () => {
    const result = await walkRoots([root], {
      rules: { ...base, detectByContent: true },
      maxEntries: 1000
    })
    expect(result.files).toBe(440)
    expect(result.detectedByContent).toBe(40)
    expect(result.byCategory.images.files).toBe(440)
    const names = result.entries.map((entry) => entry.path.replace(`${root}/`, ''))
    expect(names).toContain('raw0')
    expect(names).not.toContain('junk0')
    expect(result.excluded.byExtension).toBe(20)
  })

  it('does not slow the scan down noticeably', async () => {
    const started = Date.now()
    await walkRoots([root], { rules: { ...base, detectByContent: true }, maxEntries: 1000 })
    const elapsed = Date.now() - started
    // Header reads are one open per unmatched file with bounded concurrency; if this ever
    // regresses into reading matched files the scan of 460 files would blow past this.
    expect(elapsed).toBeLessThan(3000)
  }, 30_000)

  it('respects the selected categories when identifying content', async () => {
    const pdfDir = join(root, 'pdf')
    await mkdir(pdfDir, { recursive: true })
    const pdf = Buffer.alloc(1024, 0)
    pdf.write('%PDF-1.7', 0, 'latin1')
    await writeFile(join(pdfDir, 'statement'), pdf)

    const images = await walkRoots([pdfDir], {
      rules: { ...base, detectByContent: true },
      maxEntries: 100
    })
    expect(images.files).toBe(0)

    const documents = await walkRoots([pdfDir], {
      rules: { ...base, categories: ['documents'], detectByContent: true },
      maxEntries: 100
    })
    expect(documents.files).toBe(1)
    expect(documents.detectedByContent).toBe(1)
  })
})
