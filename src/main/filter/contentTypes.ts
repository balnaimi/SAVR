import { open } from 'fs/promises'
import type { FileCategory } from '../../shared/types'

/**
 * Identify a file's category from its content instead of its name.
 *
 * A photo copied off a camera or a phone can land on disk without any extension, and the
 * desktop environment still shows it as an image because it reads the file signature. This
 * module does the same for the selection rules: when "identify by content" is enabled, a
 * file whose extension is unknown is classified by the magic bytes at the start of the file.
 *
 * Only a small header is read, and files whose extension is already known are never opened.
 */

/** How many bytes are needed by the deepest signature below. */
export const HEADER_BYTES = 592

type OffsetMatch = { at: number; bytes: number[] }

interface Signature {
  category: FileCategory
  /** every group must match (groups are OR-ed against each other) */
  anyOf: OffsetMatch[][]
}

const ascii = (text: string, at = 0): OffsetMatch => ({
  at,
  bytes: [...text].map((character) => character.charCodeAt(0))
})

const SIGNATURES: Signature[] = [
  // ---- images -------------------------------------------------------------
  { category: 'images', anyOf: [[{ at: 0, bytes: [0xff, 0xd8, 0xff] }]] }, // jpeg
  { category: 'images', anyOf: [[ascii('\x89PNG\r\n\x1a\n')]] },
  { category: 'images', anyOf: [[ascii('GIF87a')], [ascii('GIF89a')]] },
  // ISO base media: the brand tells images, video and audio apart.
  {
    category: 'images',
    anyOf: [
      [ascii('ftyp', 4), ascii('heic', 8)],
      [ascii('ftyp', 4), ascii('heix', 8)],
      [ascii('ftyp', 4), ascii('hevc', 8)],
      [ascii('ftyp', 4), ascii('hevx', 8)],
      [ascii('ftyp', 4), ascii('mif1', 8)],
      [ascii('ftyp', 4), ascii('msf1', 8)],
      [ascii('ftyp', 4), ascii('avif', 8)],
      [ascii('ftyp', 4), ascii('avis', 8)]
    ]
  },
  { category: 'images', anyOf: [[ascii('II*\0')], [ascii('MM\0*')]] }, // tiff, including most raw
  { category: 'images', anyOf: [[ascii('BM')]] }, // bmp
  { category: 'images', anyOf: [[ascii('8BPS')]] }, // photoshop
  {
    category: 'images',
    anyOf: [
      [ascii('RIFF'), ascii('WEBP', 8)],
      [ascii('II\x1a\0\0\0HEAPCCDR')],
      [ascii('FUJIFILMCCD-RAW')],
      [ascii('ARRI'), ascii('ARRI', 8)]
    ]
  },

  // ---- videos -------------------------------------------------------------
  {
    category: 'videos',
    anyOf: [
      [ascii('RIFF'), ascii('AVI ', 8)],
      [ascii('ftyp', 4), ascii('isom', 8)],
      [ascii('ftyp', 4), ascii('iso2', 8)],
      [ascii('ftyp', 4), ascii('mp41', 8)],
      [ascii('ftyp', 4), ascii('mp42', 8)],
      [ascii('ftyp', 4), ascii('avc1', 8)],
      [ascii('ftyp', 4), ascii('dash', 8)],
      [ascii('ftyp', 4), ascii('M4V ', 8)],
      [ascii('ftyp', 4), ascii('qt  ', 8)],
      [ascii('ftyp', 4), ascii('3gp', 8)],
      [ascii('ftyp', 4), ascii('3g2', 8)],
      [ascii('ftyp', 4), ascii('mmp4', 8)],
      [ascii('\x1aE\xdf\xa3')], // matroska / webm
      [ascii('FLV\x01')],
      [{ at: 0, bytes: [0x00, 0x00, 0x01, 0xba] }], // mpeg program stream
      [{ at: 0, bytes: [0x00, 0x00, 0x01, 0xb3] }] // mpeg video elementary stream
    ]
  },

  // ---- audio --------------------------------------------------------------
  {
    category: 'audio',
    anyOf: [
      [ascii('ID3')],
      [{ at: 0, bytes: [0xff, 0xfb] }], // mp3 frame
      [ascii('fLaC')],
      [ascii('OggS')],
      [ascii('RIFF'), ascii('WAVE', 8)],
      [ascii('FORM'), ascii('AIFF', 8)],
      [ascii('MThd')],
      [ascii('MAC ')],
      [ascii('wvpk')],
      [ascii('.snd')]
    ]
  },

  // ---- archives -----------------------------------------------------------
  {
    category: 'archives',
    anyOf: [
      [ascii('PK\x03\x04')],
      [ascii('PK\x05\x06')],
      [ascii('PK\x07\x08')],
      [ascii('Rar!\x1a\x07')],
      [{ at: 257, bytes: ascii('ustar').bytes }],
      [{ at: 0, bytes: [0x1f, 0x8b, 0x08] }], // gzip
      [ascii('BZh')],
      [{ at: 0, bytes: [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00] }], // xz
      [{ at: 0, bytes: [0x28, 0xb5, 0x2f, 0xfd] }], // zstd
      [{ at: 0, bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c] }], // 7z
      [ascii('MSCF')], // cab
      [ascii('!<arch>\n')], // ar / deb
      [ascii('LZIP')],
      [ascii('KDM')] // vmdk
    ]
  },

  // ---- documents ----------------------------------------------------------
  {
    category: 'documents',
    anyOf: [
      [ascii('%PDF-')],
      [{ at: 0, bytes: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] }], // legacy office
      [ascii('{\\rtf')],
      [ascii('SQLite format 3\0')],
      [ascii('BookFM')],
      [ascii('ITSF')], // chm
      [ascii('PalmDOC')],
      [ascii('AT&TFORM'), ascii('DJVU', 12)]
    ]
  }
]

/** True when the buffer starts with the given bytes at the given offset. */
function matchesAt(header: Buffer, match: OffsetMatch): boolean {
  if (header.length < match.at + match.bytes.length) return false
  for (let index = 0; index < match.bytes.length; index++) {
    if (header[match.at + index] !== match.bytes[index]) return false
  }
  return true
}

/** Classify a header buffer, or return null when nothing matches. */
export function detectCategory(header: Buffer): FileCategory | null {
  if (header.length === 0) return null
  for (const signature of SIGNATURES) {
    for (const group of signature.anyOf) {
      if (group.every((match) => matchesAt(header, match))) return signature.category
    }
  }
  return null
}

/** Read just enough of a file to classify it. Returns null when it cannot be read. */
export async function readHeader(path: string, length = HEADER_BYTES): Promise<Buffer | null> {
  let handle
  try {
    handle = await open(path, 'r')
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await handle.read(buffer, 0, length, 0)
    return buffer.subarray(0, bytesRead)
  } catch {
    return null
  } finally {
    await handle?.close().catch(() => undefined)
  }
}

/** Classify a file by reading its header. Never throws. */
export async function detectFileCategory(path: string): Promise<FileCategory | null> {
  const header = await readHeader(path)
  return header ? detectCategory(header) : null
}
