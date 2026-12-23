import { createWriteStream } from 'fs'
import { mkdir, rm, stat } from 'fs/promises'
import { join } from 'path'
import type {
  BackupSet,
  FileCategory,
  FileEntry,
  FilterRules,
  SelectionPreview
} from '../../shared/types'
import { getTempDir } from '../paths'
import { ScanCache } from './scanCache'
import { topExtensions, walkRoots } from './walk'

/**
 * Write a NUL-separated manifest for `restic backup --files-from-raw`.
 *
 * A path list is used instead of restic exclude globs on purpose: restic cannot re-include
 * files inside an excluded directory, so "only these file types" is impossible to express
 * with patterns. The manifest also makes the backup match the preview exactly.
 */
export async function writeManifest(paths: Iterable<string>, file: string): Promise<string> {
  const stream = createWriteStream(file, { flags: 'w' })
  await new Promise<void>((resolve, reject) => {
    stream.once('open', () => resolve())
    stream.once('error', reject)
  })

  let chunk = ''
  for (const path of paths) {
    chunk += `${path}\0`
    if (chunk.length >= 64 * 1024) {
      const payload = chunk
      chunk = ''
      if (!stream.write(payload)) {
        await new Promise<void>((resolve) => stream.once('drain', () => resolve()))
      }
    }
  }
  if (chunk.length > 0) stream.write(chunk)

  await new Promise<void>((resolve) => stream.end(() => resolve()))
  return file
}

/** Manifest path for one job; the caller removes it when the run is over. */
export async function manifestPathFor(jobId: string): Promise<string> {
  const directory = getTempDir()
  await mkdir(directory, { recursive: true })
  return join(directory, `manifest-${jobId}.raw`)
}

class ManifestWriter {
  private stream
  private file: string

  constructor(file: string) {
    this.file = file
    this.stream = createWriteStream(file, { flags: 'w' })
  }

  private async ready(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.stream.once('open', () => resolve())
      this.stream.once('error', reject)
    })
  }

  async writeRaw(chunk: string): Promise<void> {
    if (!this.stream.write(chunk)) {
      await new Promise<void>((resolve) => this.stream.once('drain', () => resolve()))
    }
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve) => this.stream.end(() => resolve()))
  }

  get path(): string {
    return this.file
  }

  static async create(jobId: string): Promise<ManifestWriter> {
    const writer = new ManifestWriter(await manifestPathFor(jobId))
    await writer.ready()
    return writer
  }
}

export interface RunSelectionInput {
  jobId: string
  roots: string[]
  rules: FilterRules
  signal?: AbortSignal
  onProgress?: (scanned: number, matched: number, bytes: number, currentPath: string) => void
  /** retain the selected entries in the result (off by default: the manifest is the output) */
  collectEntries?: boolean
  /** stat only the matched files so the preview byte total is real */
  collectSizes?: boolean
  /** reuse captures from the previous scan of unchanged directories */
  cache?: ScanCache
  /** called for every directory whose listing came from the cache */
  onCacheHit?: () => void
}

export interface SelectionRun {
  preview: SelectionPreview
  entries: FileEntry[]
  /** NUL-separated manifest of every selected path, ready for restic */
  manifestFile: string
  cleanup: () => Promise<void>
}

/**
 * Walk the roots once, produce the preview numbers, and stream the selected paths into a
 * manifest. Backup and preview therefore observe exactly the same file set.
 */
export async function runSelection(input: RunSelectionInput): Promise<SelectionRun> {
  const started = Date.now()
  const manifest = await ManifestWriter.create(input.jobId)

  // Manifest writes are queued on one promise chain: producers never await disk I/O, and
  // the final file is guaranteed complete before it is handed to restic.
  let queue: Promise<void> = Promise.resolve()
  let pending: string[] = []
  const flush = (): void => {
    if (pending.length === 0) return
    const chunk = pending.join('')
    pending = []
    queue = queue.then(() => manifest.writeRaw(chunk)).catch(() => undefined)
  }

  try {
    const result = await walkRoots(input.roots, {
      rules: input.rules,
      signal: input.signal,
      onProgress: input.onProgress,
      collectSizes: input.collectSizes,
      cache: input.cache,
      onCacheHit: input.onCacheHit,
      // The caller may want the entry list (tests, samples); retention is cheap next to I/O.
      maxEntries: input.collectEntries ? Number.MAX_SAFE_INTEGER : undefined,
      onSelect: (entry) => {
        pending.push(`${entry.path}\0`)
        if (pending.length >= 512) flush()
      }
    })
    flush()
    await queue
    await manifest.close()

    const preview: SelectionPreview = {
      files: result.files,
      bytes: result.bytes,
      directories: result.directories,
      byCategory: result.byCategory as Record<FileCategory, { files: number; bytes: number }>,
      topExtensions: topExtensions(result.extensions),
      excluded: result.excluded,
      detectedByContent: result.detectedByContent,
      partial: result.partial,
      durationMs: Date.now() - started
    }

    return {
      preview,
      entries: result.entries,
      manifestFile: manifest.path,
      cleanup: async () => {
        await rm(manifest.path, { force: true }).catch(() => undefined)
      }
    }
  } catch (error) {
    await manifest.close().catch(() => undefined)
    await rm(manifest.path, { force: true }).catch(() => undefined)
    throw error
  }
}

export interface PreviewInput {
  roots: string[]
  rules: FilterRules
  signal?: AbortSignal
  /** hard cap on collected entries; totals stay exact because the walk keeps counting */
  entryLimit?: number
  onProgress?: (scanned: number, matched: number, bytes: number, currentPath: string) => void
  cache?: ScanCache
  onCacheHit?: () => void
}

/**
 * Preview a rule set without writing a manifest: totals are counted over the whole tree
 * while only the first `entryLimit` matched files are retained for the sample list.
 */
export async function previewSelection(input: PreviewInput): Promise<{
  preview: SelectionPreview
  sample: FileEntry[]
}> {
  const started = Date.now()
  const limit = input.entryLimit ?? 2000
  const result = await walkRoots(input.roots, {
    rules: input.rules,
    signal: input.signal,
    onProgress: input.onProgress,
    maxEntries: limit,
    cache: input.cache,
    onCacheHit: input.onCacheHit
  })

  return {
    preview: {
      files: result.files,
      bytes: result.bytes,
      directories: result.directories,
      byCategory: result.byCategory,
      topExtensions: topExtensions(result.extensions),
      excluded: result.excluded,
      detectedByContent: result.detectedByContent,
      partial: result.partial,
      durationMs: Date.now() - started
    },
    sample: result.entries
  }
}

/** Roots must exist before a walk; report the ones that do not. */
export async function validateRoots(
  roots: string[]
): Promise<{ valid: string[]; missing: string[] }> {
  const valid: string[] = []
  const missing: string[] = []
  for (const root of roots) {
    try {
      const info = await stat(root)
      if (info.isDirectory() || info.isFile()) valid.push(root)
      else missing.push(root)
    } catch {
      missing.push(root)
    }
  }
  return { valid, missing }
}

export function rootsOf(set: BackupSet): string[] {
  return set.roots.filter((root) => root.trim().length > 0)
}
