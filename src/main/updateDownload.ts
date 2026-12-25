import { createHash } from 'crypto'
import { createReadStream, createWriteStream, promises as fs } from 'fs'
import { basename, join } from 'path'
import { Readable, Transform } from 'stream'
import { pipeline } from 'stream/promises'
import type { UpdateDownloadProgress } from '../shared/types'

export interface VerifiedDownloadResult {
  path: string
  fileName: string
  sha256: string
  verified: true
}

export interface VerifiedDownloadInput {
  url: string
  checksumUrl: string
  fileName: string
  directory: string
  totalBytes?: number | null
  signal?: AbortSignal
  onProgress?: (progress: UpdateDownloadProgress) => void
  /** Unit tests use a local HTTP server; production callers must use HTTPS. */
  allowInsecureHttp?: boolean
}

/** Read the checksum for one exact file name from a sha256sum-style text file. */
export function parseChecksum(text: string, fileName: string): string | null {
  for (const line of text.split(/\r?\n/)) {
    const match = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/)
    if (!match) continue
    if (basename(match[2].trim()) === fileName) return match[1].toLowerCase()
  }
  return null
}

/** Compute the SHA-256 of a file without loading it into memory. */
export async function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}

function assertSafeFileName(fileName: string): void {
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(fileName) ||
    !fileName.toLowerCase().endsWith('.appimage')
  ) {
    throw new Error('updateDownloadFailed')
  }
}

function assertDownloadUrl(value: string, allowInsecureHttp: boolean): void {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' || (allowInsecureHttp && url.protocol === 'http:')) return
  } catch {
    // fall through to the shared failure below
  }
  throw new Error('updateDownloadFailed')
}

function errorCode(error: unknown): string | null {
  return error instanceof Error && error.message.startsWith('update') ? error.message : null
}

/**
 * Download one release AppImage, verify its published SHA-256 and make it executable.
 * A verified copy already in the updates folder is reused instead of downloading it again.
 */
export async function downloadVerifiedUpdate(
  input: VerifiedDownloadInput
): Promise<VerifiedDownloadResult> {
  assertSafeFileName(input.fileName)
  assertDownloadUrl(input.url, input.allowInsecureHttp === true)
  assertDownloadUrl(input.checksumUrl, input.allowInsecureHttp === true)
  if (input.signal?.aborted) throw new Error('updateDownloadCancelled')

  const directory = input.directory
  const finalPath = join(directory, input.fileName)
  const partPath = `${finalPath}.part`
  await fs.mkdir(directory, { recursive: true, mode: 0o700 })

  let checksumText: string
  try {
    const response = await fetch(input.checksumUrl, {
      signal: input.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'SAVR', Accept: 'text/plain' }
    })
    if (!response.ok) throw new Error('updateDownloadFailed')
    checksumText = await response.text()
  } catch (error) {
    if (input.signal?.aborted) throw new Error('updateDownloadCancelled', { cause: error })
    throw new Error(errorCode(error) ?? 'updateDownloadFailed', { cause: error })
  }

  const expected = parseChecksum(checksumText, input.fileName)
  if (!expected) throw new Error('updateChecksumInvalid')

  try {
    const existing = await fs.stat(finalPath)
    if (existing.isFile()) {
      const digest = await sha256File(finalPath)
      if (digest === expected) {
        input.onProgress?.({
          phase: 'verify',
          receivedBytes: existing.size,
          totalBytes: existing.size,
          percent: 100
        })
        return { path: finalPath, fileName: input.fileName, sha256: digest, verified: true }
      }
      await fs.rm(finalPath, { force: true })
    }
  } catch {
    // Missing or unreadable existing files are simply replaced by the new download.
  }

  await fs.rm(partPath, { force: true })
  if (input.signal?.aborted) throw new Error('updateDownloadCancelled')

  let response: Response
  try {
    response = await fetch(input.url, {
      signal: input.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'SAVR', Accept: 'application/octet-stream' }
    })
  } catch (error) {
    if (input.signal?.aborted) throw new Error('updateDownloadCancelled', { cause: error })
    throw new Error(errorCode(error) ?? 'updateDownloadFailed', { cause: error })
  }
  if (!response.ok || !response.body) throw new Error('updateDownloadFailed')

  const headerValue = response.headers.get('content-length')
  const headerLength = headerValue ? Number(headerValue) : Number.NaN
  const totalBytes =
    Number.isFinite(headerLength) && headerLength > 0 ? headerLength : (input.totalBytes ?? null)
  const hash = createHash('sha256')
  let received = 0
  let lastReport = 0

  const report = (force = false): void => {
    const percent =
      totalBytes && totalBytes > 0 ? Math.min(100, Math.round((received / totalBytes) * 100)) : null
    const now = Date.now()
    if (!force && now - lastReport < 120) return
    lastReport = now
    input.onProgress?.({ phase: 'download', receivedBytes: received, totalBytes, percent })
  }

  const monitor = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      hash.update(chunk)
      received += chunk.length
      report()
      callback(null, chunk)
    }
  })
  report(true)

  try {
    await pipeline(
      Readable.fromWeb(response.body as unknown as Parameters<typeof Readable.fromWeb>[0]),
      monitor,
      createWriteStream(partPath, { mode: 0o600 }),
      { signal: input.signal }
    )
  } catch (error) {
    await fs.rm(partPath, { force: true }).catch(() => undefined)
    if (input.signal?.aborted) throw new Error('updateDownloadCancelled', { cause: error })
    throw new Error(errorCode(error) ?? 'updateDownloadFailed', { cause: error })
  }

  const digest = hash.digest('hex')
  input.onProgress?.({
    phase: 'verify',
    receivedBytes: received,
    totalBytes,
    percent: totalBytes && totalBytes > 0 ? 100 : null
  })
  if (digest !== expected) {
    await fs.rm(partPath, { force: true }).catch(() => undefined)
    throw new Error('updateChecksumMismatch')
  }

  await fs.rm(finalPath, { force: true }).catch(() => undefined)
  await fs.rename(partPath, finalPath)
  await fs.chmod(finalPath, 0o755)
  return { path: finalPath, fileName: input.fileName, sha256: digest, verified: true }
}
