import { concatBytes } from './encoding'
import { SavrError, throwIfAborted } from './errors'
import { CHUNK_AVG_BYTES, CHUNK_MAX_BYTES, CHUNK_MIN_BYTES, type Bytes } from './types'

export interface ChunkOptions {
  minSize: number
  avgSize: number
  maxSize: number
}

export interface ByteSource {
  size: number
  read: (start: number, end: number) => Promise<Bytes>
}

export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = {
  minSize: CHUNK_MIN_BYTES,
  avgSize: CHUNK_AVG_BYTES,
  maxSize: CHUNK_MAX_BYTES
}

const READ_BLOCK_BYTES = 1024 * 1024

/**
 * Deterministic gear table. Changing it would change chunk boundaries, so it must stay fixed
 * for the lifetime of this format.
 */
const GEAR = (() => {
  const table = new Uint32Array(256)
  let state = 0x5a17c0de
  for (let index = 0; index < table.length; index += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    table[index] = state
  }
  return table
})()

function isPowerOfTwo(value: number): boolean {
  return value > 0 && (value & (value - 1)) === 0
}

export function validateChunkOptions(options: ChunkOptions): void {
  if (
    !Number.isInteger(options.minSize) ||
    !Number.isInteger(options.avgSize) ||
    !Number.isInteger(options.maxSize) ||
    options.minSize < 1024 ||
    options.avgSize < options.minSize ||
    options.maxSize < options.avgSize ||
    !isPowerOfTwo(options.avgSize) ||
    options.maxSize > 8 * 1024 * 1024
  ) {
    throw new RangeError('Invalid chunker configuration.')
  }
}

function findBoundary(data: Bytes, options: ChunkOptions): number {
  if (data.length <= options.minSize) return data.length
  const bits = Math.log2(options.avgSize)
  const maskSmall = (1 << Math.min(bits + 2, 30)) - 1
  const maskLarge = (1 << Math.max(bits - 2, 8)) - 1
  const normalSize = Math.min(options.avgSize, data.length)
  const maximum = Math.min(options.maxSize, data.length)
  let hash = 0
  let offset = options.minSize

  for (; offset < normalSize; offset += 1) {
    hash = ((hash << 1) + GEAR[data[offset]!]!) >>> 0
    if ((hash & maskSmall) === 0) return offset + 1
  }
  for (; offset < maximum; offset += 1) {
    hash = ((hash << 1) + GEAR[data[offset]!]!) >>> 0
    if ((hash & maskLarge) === 0) return offset + 1
  }
  return maximum
}

/**
 * Split a byte source into content-defined chunks. The boundary of every chunk depends only on
 * nearby content, so insertions and edits do not shift every following boundary.
 */
export async function* chunkSource(
  source: ByteSource,
  options: ChunkOptions = DEFAULT_CHUNK_OPTIONS,
  signal?: AbortSignal
): AsyncGenerator<Bytes> {
  validateChunkOptions(options)
  if (!Number.isInteger(source.size) || source.size < 0) {
    throw new RangeError('The byte source reported an invalid size.')
  }

  let buffer = new Uint8Array(0)
  let position = 0

  while (buffer.length > 0 || position < source.size) {
    while (buffer.length < options.maxSize && position < source.size) {
      throwIfAborted(signal)
      const end = Math.min(source.size, position + READ_BLOCK_BYTES)
      const part = await source.read(position, end)
      if (part.length === 0) {
        throw new SavrError('file_changed', 'The source returned fewer bytes than expected.')
      }
      buffer = concatBytes([buffer, part])
      position += part.length
    }
    if (buffer.length === 0) break
    throwIfAborted(signal)

    const endOfFile = position >= source.size
    const window = buffer.subarray(0, Math.min(buffer.length, options.maxSize))
    let boundary: number
    if (window.length <= options.minSize) {
      if (!endOfFile) continue
      boundary = window.length
    } else {
      boundary = findBoundary(window, options)
      if (boundary === window.length && window.length < options.maxSize && !endOfFile) {
        // A short read should not be mistaken for the last chunk.
        continue
      }
    }
    yield buffer.slice(0, boundary)
    buffer = buffer.slice(boundary)
  }
}

export async function readAllChunks(
  source: ByteSource,
  options: ChunkOptions = DEFAULT_CHUNK_OPTIONS,
  signal?: AbortSignal
): Promise<Bytes[]> {
  const chunks: Bytes[] = []
  for await (const chunk of chunkSource(source, options, signal)) chunks.push(chunk)
  return chunks
}

export function bytesSource(data: Bytes): ByteSource {
  return {
    size: data.length,
    read: async (start, end) => data.slice(start, end)
  }
}
