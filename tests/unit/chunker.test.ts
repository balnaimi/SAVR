import { describe, expect, it } from 'vitest'
import { bytesSource, chunkSource, readAllChunks, validateChunkOptions } from '@/lib/chunker'
import { concatBytes } from '@/lib/encoding'
import { SavrError } from '@/lib/errors'
import { CHUNK_AVG_BYTES, CHUNK_MAX_BYTES, CHUNK_MIN_BYTES } from '@/lib/types'
import { randomBytes } from './helpers'

describe('content-defined chunker', () => {
  it('splits a source deterministically and reassembles it exactly', async () => {
    const data = randomBytes(3 * 1024 * 1024 + 1234, 7)
    const first = await readAllChunks(bytesSource(data))
    const second = await readAllChunks(bytesSource(data))

    expect(first.length).toBeGreaterThan(4)
    expect(first.map((chunk) => chunk.length)).toEqual(second.map((chunk) => chunk.length))
    expect(concatBytes(first)).toEqual(data)
    for (const [index, chunk] of first.entries()) {
      if (index === first.length - 1) {
        expect(chunk.length).toBeGreaterThan(0)
        expect(chunk.length).toBeLessThanOrEqual(CHUNK_MAX_BYTES)
      } else {
        expect(chunk.length).toBeGreaterThanOrEqual(CHUNK_MIN_BYTES)
        expect(chunk.length).toBeLessThanOrEqual(CHUNK_MAX_BYTES)
      }
    }
  })

  it('returns a single chunk for files smaller than the minimum size', async () => {
    const data = randomBytes(100)
    const chunks = await readAllChunks(bytesSource(data))
    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toEqual(data)
  })

  it('returns no chunks for an empty source', async () => {
    const chunks = await readAllChunks(bytesSource(new Uint8Array(0)))
    expect(chunks).toEqual([])
  })

  it('keeps many unchanged chunks after a small insertion', async () => {
    const original = randomBytes(3 * 1024 * 1024, 19)
    const shifted = concatBytes([randomBytes(9000, 91), original])
    const originalChunks = await readAllChunks(bytesSource(original))
    const shiftedChunks = await readAllChunks(bytesSource(shifted))
    const originalLookup = new Set(
      originalChunks.map((chunk) => Buffer.from(chunk).toString('hex'))
    )
    const matching = shiftedChunks.filter((chunk) =>
      originalLookup.has(Buffer.from(chunk).toString('hex'))
    )
    expect(matching.length).toBeGreaterThan(2)
  })

  it('rejects alternate blocking from callers when the option is invalid', () => {
    expect(() => validateChunkOptions({ minSize: 1, avgSize: 100, maxSize: 200 })).toThrow(
      RangeError
    )
    expect(() => validateChunkOptions({ minSize: 2048, avgSize: 3000, maxSize: 4096 })).toThrow(
      RangeError
    )
    expect(() =>
      validateChunkOptions({
        minSize: CHUNK_MIN_BYTES,
        avgSize: CHUNK_AVG_BYTES,
        maxSize: CHUNK_MAX_BYTES
      })
    ).not.toThrow()
  })

  it('stops when the signal is aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const iterator = chunkSource(bytesSource(randomBytes(1024)), undefined, controller.signal)[
      Symbol.asyncIterator
    ]()
    await expect(iterator.next()).rejects.toBeInstanceOf(SavrError)
  })
})
