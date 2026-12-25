import { createHash } from 'crypto'
import { createServer, type Server } from 'http'
import { mkdtemp, readFile, readdir, rm, stat } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { downloadVerifiedUpdate, parseChecksum, sha256File } from '../src/main/updateDownload'
import type { UpdateDownloadProgress } from '../src/shared/types'

const directories: string[] = []
const servers: Server[] = []
const fileName = 'savr-9.9.9-linux-x86_64.AppImage'

function checksumFor(content: Buffer): string {
  return `${createHash('sha256').update(content).digest('hex')}  ${fileName}\n`
}

async function startServer(
  content: Buffer,
  checksumText: string
): Promise<{
  url: string
  checksumUrl: string
  requests: () => { asset: number; checksum: number }
}> {
  let asset = 0
  let checksum = 0
  const server = createServer((request, response) => {
    response.setHeader('Connection', 'close')
    if (request.url === '/update.AppImage.sha256') {
      checksum++
      response.writeHead(200, { 'Content-Type': 'text/plain' })
      response.end(checksumText)
      return
    }
    if (request.url === '/update.AppImage') {
      asset++
      response.writeHead(200, { 'Content-Type': 'application/octet-stream' })
      response.end(content)
      return
    }
    response.writeHead(404)
    response.end()
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('server has no port')
  const base = `http://127.0.0.1:${address.port}`
  return {
    url: `${base}/update.AppImage`,
    checksumUrl: `${base}/update.AppImage.sha256`,
    requests: () => ({ asset, checksum })
  }
}

async function workDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'savr-update-'))
  directories.push(directory)
  return directory
}

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true })
  }
})

describe('parseChecksum', () => {
  it('reads the digest for exactly the requested file', () => {
    const a = 'a'.repeat(64)
    const b = 'B'.repeat(64)
    const text = [
      `${a}  other.AppImage`,
      `${b} *${fileName}`,
      `${'c'.repeat(64)}  ${fileName}`
    ].join('\n')
    expect(parseChecksum(text, fileName)).toBe(b.toLowerCase())
  })

  it('rejects malformed checksum files and files for another asset', () => {
    expect(parseChecksum('not a hash', fileName)).toBeNull()
    expect(parseChecksum(`${'a'.repeat(64)}  other.AppImage\n`, fileName)).toBeNull()
    expect(parseChecksum(`${'a'.repeat(63)}  ${fileName}\n`, fileName)).toBeNull()
  })
})

describe('downloadVerifiedUpdate', () => {
  it('downloads, checks the SHA-256 and makes the AppImage executable', async () => {
    const content = Buffer.alloc(256 * 1024, 0xab)
    const hash = createHash('sha256').update(content).digest('hex')
    const directory = await workDirectory()
    const server = await startServer(content, checksumFor(content))
    const progress: UpdateDownloadProgress[] = []

    const result = await downloadVerifiedUpdate({
      url: server.url,
      checksumUrl: server.checksumUrl,
      fileName,
      directory,
      totalBytes: content.length,
      allowInsecureHttp: true,
      onProgress: (value) => progress.push(value)
    })

    expect(result).toMatchObject({
      path: join(directory, fileName),
      fileName,
      sha256: hash,
      verified: true
    })
    expect(await readFile(result.path)).toEqual(content)
    expect((await stat(result.path)).mode & 0o777).toBe(0o755)
    expect(await sha256File(result.path)).toBe(hash)
    expect(progress.some((value) => value.phase === 'download')).toBe(true)
    expect(progress.some((value) => value.phase === 'verify')).toBe(true)
    expect(progress.at(-1)?.percent).toBe(100)
  })

  it('reuses an already verified file without downloading the AppImage again', async () => {
    const content = Buffer.from('already-verified-update')
    const directory = await workDirectory()
    const server = await startServer(content, checksumFor(content))
    const input = {
      url: server.url,
      checksumUrl: server.checksumUrl,
      fileName,
      directory,
      allowInsecureHttp: true
    }

    await downloadVerifiedUpdate(input)
    const first = server.requests()
    await downloadVerifiedUpdate(input)
    expect(server.requests().checksum).toBe(first.checksum + 1)
    expect(server.requests().asset).toBe(first.asset)
  })

  it('refuses insecure URLs unless the caller explicitly opts in for tests', async () => {
    const directory = await workDirectory()
    const content = Buffer.from('content')
    const server = await startServer(content, checksumFor(content))
    await expect(
      downloadVerifiedUpdate({
        url: server.url,
        checksumUrl: server.checksumUrl,
        fileName,
        directory
      })
    ).rejects.toThrow('updateDownloadFailed')
  })

  it('deletes a file whose digest does not match', async () => {
    const content = Buffer.from('downloaded-content')
    const wrong = checksumFor(Buffer.from('different-content'))
    const directory = await workDirectory()
    const server = await startServer(content, wrong)
    await expect(
      downloadVerifiedUpdate({
        url: server.url,
        checksumUrl: server.checksumUrl,
        fileName,
        directory,
        allowInsecureHttp: true
      })
    ).rejects.toThrow('updateChecksumMismatch')
    expect(await readdir(directory)).toEqual([])
  })

  it('does not start a download when the checksum file is invalid', async () => {
    const content = Buffer.from('content')
    const directory = await workDirectory()
    const server = await startServer(content, 'not a checksum file')
    await expect(
      downloadVerifiedUpdate({
        url: server.url,
        checksumUrl: server.checksumUrl,
        fileName,
        directory,
        allowInsecureHttp: true
      })
    ).rejects.toThrow('updateChecksumInvalid')
    expect(server.requests().asset).toBe(0)
  })

  it('cancels an in-progress download and removes the partial file', async () => {
    const content = Buffer.alloc(256 * 1024, 0x11)
    const hash = createHash('sha256').update(content).digest('hex')
    const checksumText = `${hash}  ${fileName}\n`
    const directory = await workDirectory()
    let assetStarted!: () => void
    const started = new Promise<void>((resolve) => {
      assetStarted = resolve
    })
    const server = createServer((request, response) => {
      if (request.url === '/update.AppImage.sha256') {
        response.writeHead(200, { 'Content-Type': 'text/plain' })
        response.end(checksumText)
        return
      }
      if (request.url === '/update.AppImage') {
        assetStarted()
        response.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(content.length)
        })
        response.write(content.subarray(0, 4096))
        return
      }
      response.writeHead(404)
      response.end()
    })
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('server has no port')
    const base = `http://127.0.0.1:${address.port}`
    const controller = new AbortController()

    const outcome = downloadVerifiedUpdate({
      url: `${base}/update.AppImage`,
      checksumUrl: `${base}/update.AppImage.sha256`,
      fileName,
      directory,
      allowInsecureHttp: true,
      signal: controller.signal
    }).then(
      () => null,
      (error: unknown) => error
    )
    await started
    controller.abort()

    const error = await outcome
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('updateDownloadCancelled')
    expect(await readdir(directory)).toEqual([])
  })
})
