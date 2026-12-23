import { zipSync } from 'fflate'
import { decodeObject } from './crypto'
import { concatBytes } from './encoding'
import { SavrError, throwIfAborted } from './errors'
import { isPathInside, normalizeRelativePath, sanitizeFileName, sortPaths } from './paths'
import type { VaultSession } from './vault'
import {
  MAX_ZIP_BYTES,
  type Bytes,
  type ManifestFile,
  type RestoreDestination,
  type RestoreProgress,
  type RestoreResult,
  type RestoreSelection,
  type VaultManifest,
  type WritableFile
} from './types'

export interface RestoreOptions {
  skipExisting?: boolean
  signal?: AbortSignal
  onProgress?: (progress: RestoreProgress) => void
}

function assertSafe(path: string): string {
  const normalized = normalizeRelativePath(path)
  if (normalized !== path) throw new SavrError('path_unsafe', 'A restore path is not safe.')
  return path
}

export function buildRestoreSelection(
  manifest: VaultManifest,
  selectedPaths: readonly string[] | 'all'
): RestoreSelection {
  if (selectedPaths === 'all') {
    return {
      files: [...manifest.files],
      directories: sortPaths(manifest.directories),
      totalBytes: manifest.files.reduce((sum, file) => sum + file.size, 0)
    }
  }
  const selections = [...new Set(selectedPaths.map((path) => normalizeRelativePath(path)))]
  const filePaths = new Set(manifest.files.map((file) => file.path))
  const folderRoots = selections.filter((selection) => {
    if (filePaths.has(selection)) return false
    return (
      manifest.directories.includes(selection) ||
      manifest.files.some((file) => isPathInside(file.path, selection)) ||
      manifest.directories.some((directory) => isPathInside(directory, selection))
    )
  })
  const selectedFiles = new Set(selections)
  const files = manifest.files.filter(
    (file) =>
      selectedFiles.has(file.path) || folderRoots.some((root) => isPathInside(file.path, root))
  )
  const directories = manifest.directories.filter((directory) =>
    folderRoots.some((root) => isPathInside(directory, root))
  )
  return {
    files,
    directories: sortPaths(directories),
    totalBytes: files.reduce((sum, file) => sum + file.size, 0)
  }
}

async function readChunk(
  session: Pick<VaultSession, 'store' | 'keys'>,
  id: string,
  expectedSize: number
): Promise<Bytes> {
  const bytes = await session.store.readObject(id)
  if (!bytes) throw new SavrError('missing_object', `Chunk ${id.slice(0, 12)} is missing.`)
  const raw = await decodeObject(id, bytes, session.keys)
  if (raw.length !== expectedSize) {
    throw new SavrError('corrupt_object', `Chunk ${id.slice(0, 12)} has an unexpected size.`)
  }
  return raw
}

export async function restoreToDirectory(
  session: Pick<VaultSession, 'store' | 'keys'>,
  selection: RestoreSelection,
  destination: RestoreDestination,
  options: RestoreOptions = {}
): Promise<RestoreResult> {
  const files = [...selection.files].sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0
  )
  const directories = sortPaths(selection.directories.map(assertSafe))
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0)
  const totalFiles = files.length
  let filesDone = 0
  let filesRestored = 0
  let filesSkipped = 0
  let bytesDone = 0
  let bytesRestored = 0

  const report = (currentPath: string): void => {
    options.onProgress?.({
      filesDone,
      filesTotal: totalFiles,
      bytesDone,
      bytesTotal: totalBytes,
      currentPath,
      skipped: filesSkipped
    })
  }
  report('')

  for (const directory of directories) {
    throwIfAborted(options.signal)
    await destination.ensureDirectory(directory)
  }

  for (const file of files) {
    throwIfAborted(options.signal)
    assertSafe(file.path)
    report(file.path)
    const parent = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : ''
    if (parent) await destination.ensureDirectory(parent)

    if (options.skipExisting && (await destination.fileExists(file.path))) {
      filesSkipped += 1
      filesDone += 1
      bytesDone += file.size
      report(file.path)
      continue
    }

    let writer: WritableFile | null = null
    let fileBytes = 0
    try {
      writer = await destination.createFile(file.path)
      for (const chunk of file.chunks) {
        throwIfAborted(options.signal)
        const raw = await readChunk(session, chunk.id, chunk.size)
        await writer.write(raw)
        fileBytes += raw.length
        bytesDone += raw.length
        bytesRestored += raw.length
        report(file.path)
      }
      if (fileBytes !== file.size) {
        throw new SavrError('invalid_manifest', `File ${file.path} has an inconsistent size.`)
      }
      await writer.close()
      writer = null
      filesRestored += 1
      filesDone += 1
      report(file.path)
    } catch (error) {
      if (writer) {
        try {
          await writer.abort()
        } catch {
          // Preserve the original failure.
        }
      }
      if (error instanceof SavrError) throw error
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new SavrError('aborted', 'The operation was cancelled.')
      }
      throw error
    }
  }

  report('')
  return { filesRestored, filesSkipped, bytesRestored }
}

export async function readManifestFile(
  session: Pick<VaultSession, 'store' | 'keys'>,
  file: ManifestFile,
  signal?: AbortSignal
): Promise<Bytes> {
  const chunks: Bytes[] = []
  let total = 0
  for (const chunk of file.chunks) {
    throwIfAborted(signal)
    const raw = await readChunk(session, chunk.id, chunk.size)
    chunks.push(raw)
    total += raw.length
  }
  if (total !== file.size) {
    throw new SavrError('invalid_manifest', `File ${file.path} has an inconsistent size.`)
  }
  return concatBytes(chunks)
}

export async function createZipFromSelection(
  session: Pick<VaultSession, 'store' | 'keys'>,
  selection: RestoreSelection,
  options: RestoreOptions & { label?: string } = {}
): Promise<{ filename: string; bytes: Bytes; fileCount: number; totalBytes: number }> {
  const files = [...selection.files].sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0
  )
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0)
  if (totalBytes > MAX_ZIP_BYTES) {
    throw new SavrError(
      'zip_too_large',
      'The selection is too large to build in memory as a ZIP archive.'
    )
  }
  const archive: Record<string, Bytes> = {}
  for (const directory of sortPaths(selection.directories.map(assertSafe))) {
    archive[`${directory}/`] = new Uint8Array(0)
  }
  let filesDone = 0
  let bytesDone = 0
  let bytesRead = 0
  const report = (currentPath: string): void => {
    options.onProgress?.({
      filesDone,
      filesTotal: files.length,
      bytesDone,
      bytesTotal: totalBytes,
      currentPath,
      skipped: 0
    })
  }
  report('')
  for (const file of files) {
    throwIfAborted(options.signal)
    assertSafe(file.path)
    report(file.path)
    const content = await readManifestFile(session, file, options.signal)
    archive[file.path] = content
    filesDone += 1
    bytesDone += file.size
    bytesRead += content.length
    report(file.path)
  }
  throwIfAborted(options.signal)
  const zipped = zipSync(archive, { level: 0 })
  const label = sanitizeFileName(options.label ?? 'snapshot', 'snapshot')
  const date = new Date().toISOString().slice(0, 10)
  report('')
  return {
    filename: `savr-${label}-${date}.zip`,
    bytes: new Uint8Array(zipped),
    fileCount: files.length,
    totalBytes: bytesRead
  }
}
