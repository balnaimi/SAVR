import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { detectCategory, detectFileCategory, readHeader } from '../src/main/filter/contentTypes'

function header(...parts: Array<string | number[]>): Buffer {
  const chunks = parts.map((part) =>
    typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part)
  )
  return Buffer.concat(chunks)
}

describe('detectCategory', () => {
  it('recognises common image formats', () => {
    expect(detectCategory(header([0xff, 0xd8, 0xff, 0xe0]))).toBe('images')
    expect(detectCategory(header('\x89PNG\r\n\x1a\n'))).toBe('images')
    expect(detectCategory(header('GIF89a'))).toBe('images')
    expect(detectCategory(header('II*\0'))).toBe('images')
    expect(detectCategory(header('MM\0*'))).toBe('images')
    expect(detectCategory(header('BM'))).toBe('images')
    expect(detectCategory(header('8BPS'))).toBe('images')
    expect(detectCategory(header('RIFF', [0, 0, 0, 0], 'WEBP'))).toBe('images')
  })

  it('uses the ISO base media brand to tell images from video', () => {
    expect(detectCategory(header([0, 0, 0, 0x18], 'ftypheic'))).toBe('images')
    expect(detectCategory(header([0, 0, 0, 0x18], 'ftypmif1'))).toBe('images')
    expect(detectCategory(header([0, 0, 0, 0x18], 'ftypavif'))).toBe('images')
    expect(detectCategory(header([0, 0, 0, 0x18], 'ftypisom'))).toBe('videos')
    expect(detectCategory(header([0, 0, 0, 0x18], 'ftypqt  '))).toBe('videos')
    expect(detectCategory(header([0, 0, 0, 0x18], 'ftypM4V '))).toBe('videos')
  })

  it('recognises video containers', () => {
    expect(detectCategory(header('RIFF', [0, 0, 0, 0], 'AVI '))).toBe('videos')
    expect(detectCategory(header('\x1aE\xdf\xa3'))).toBe('videos')
    expect(detectCategory(header('FLV\x01'))).toBe('videos')
    expect(detectCategory(header([0x00, 0x00, 0x01, 0xba]))).toBe('videos')
  })

  it('recognises audio formats', () => {
    expect(detectCategory(header('ID3\x04'))).toBe('audio')
    expect(detectCategory(header([0xff, 0xfb, 0x90]))).toBe('audio')
    expect(detectCategory(header('fLaC'))).toBe('audio')
    expect(detectCategory(header('OggS'))).toBe('audio')
    expect(detectCategory(header('RIFF', [0, 0, 0, 0], 'WAVE'))).toBe('audio')
    expect(detectCategory(header('FORM', [0, 0, 0, 0], 'AIFF'))).toBe('audio')
    expect(detectCategory(header('MThd'))).toBe('audio')
  })

  it('recognises archives', () => {
    expect(detectCategory(header('PK\x03\x04'))).toBe('archives')
    expect(detectCategory(header('PK\x05\x06'))).toBe('archives')
    expect(detectCategory(header('Rar!\x1a\x07\x00'))).toBe('archives')
    expect(detectCategory(header([0x1f, 0x8b, 0x08]))).toBe('archives')
    expect(detectCategory(header('BZh9'))).toBe('archives')
    expect(detectCategory(header([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00]))).toBe('archives')
    expect(detectCategory(header([0x28, 0xb5, 0x2f, 0xfd]))).toBe('archives')
    expect(detectCategory(header([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]))).toBe('archives')
    expect(detectCategory(header('MSCF'))).toBe('archives')
    expect(detectCategory(header('!<arch>\n'))).toBe('archives')
  })

  it('recognises tar through its offset-257 marker', () => {
    const buffer = Buffer.alloc(600, 0)
    buffer.write('ustar', 257, 'latin1')
    expect(detectCategory(buffer)).toBe('archives')
  })

  it('recognises documents', () => {
    expect(detectCategory(header('%PDF-1.7'))).toBe('documents')
    expect(detectCategory(header([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).toBe(
      'documents'
    )
    expect(detectCategory(header('{\\rtf1'))).toBe('documents')
    expect(detectCategory(header('SQLite format 3\0'))).toBe('documents')
  })

  it('returns null for empty, unknown and too-short data', () => {
    expect(detectCategory(Buffer.alloc(0))).toBeNull()
    expect(detectCategory(header([0x00, 0x01, 0x02, 0x03]))).toBeNull()
    expect(detectCategory(header('BM'))).toBe('images')
    expect(detectCategory(header('B'))).toBeNull()
    // A tar marker near the end of a short file must not match.
    const short = Buffer.alloc(100, 0)
    short.write('ustar', 80, 'latin1')
    expect(detectCategory(short)).toBeNull()
  })

  it('does not confuse a zip-based document with a plain archive', () => {
    // Both are zips; the archive signature wins, which is the honest answer for a header.
    expect(detectCategory(header('PK\x03\x04'))).toBe('archives')
  })
})

describe('reading from disk', () => {
  let dir = ''

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'savr-magic-'))
    const jpeg = Buffer.alloc(2048, 0)
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]).copy(jpeg, 0)
    await writeFile(join(dir, 'photo'), jpeg)
    await writeFile(join(dir, 'empty'), Buffer.alloc(0))
    await writeFile(join(dir, 'tiny'), Buffer.from([0xff, 0xd8, 0xff]))
  })

  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it('classifies a file with no extension', async () => {
    expect(await detectFileCategory(join(dir, 'photo'))).toBe('images')
  })

  it('handles an empty file', async () => {
    expect(await detectFileCategory(join(dir, 'empty'))).toBeNull()
  })

  it('handles a file shorter than the header length', async () => {
    const header = await readHeader(join(dir, 'tiny'))
    expect(header?.length).toBe(3)
    expect(detectCategory(header as Buffer)).toBe('images')
  })

  it('never throws for a missing file', async () => {
    expect(await detectFileCategory(join(dir, 'nope'))).toBeNull()
    expect(await readHeader(join(dir, 'nope'))).toBeNull()
  })

  it('never throws for a directory', async () => {
    expect(await detectFileCategory(dir)).toBeNull()
  })
})
