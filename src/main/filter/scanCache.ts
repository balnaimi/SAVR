import { createHash } from 'crypto'
import { promises as fs } from 'fs'
import path from 'path'
import type { FileCategory, FilterRules } from '../../shared/types'
import { normalizeExtensions } from './fileTypes'
import { getDataDir } from '../paths'

const VERSION = 1
const FILE_NAME = 'scan-cache.json'
/** Keep the on-disk cache around this size; the oldest captures are dropped first. */
const MAX_FILES = 400_000

export interface CachedFile {
  /** file name, not the full path */
  n: string
  size: number
  mtimeMs: number
  category: FileCategory
  symlink?: boolean
}

export interface CachedDirectory {
  /** directory mtime when the capture was taken */
  mtimeMs: number
  files: CachedFile[]
}

type DirectoryCaptures = Record<string, CachedDirectory>

interface SetCache {
  /** fingerprint of the rules that produced these captures */
  rulesKey: string
  directories: DirectoryCaptures
}

interface CacheFile {
  version: number
  /** backup set id -> captures for one rule set */
  sets: Record<string, SetCache>
}

/**
 * Fingerprint the rules that change what a directory capture contains.
 *
 * A capture only holds the files that were selected at the time, so changing the rules must
 * discard it: otherwise a scan would replay a listing that was filtered differently.
 */
export function rulesFingerprint(rules: FilterRules): string {
  const material = JSON.stringify({
    mode: rules.mode,
    categories: [...rules.categories].sort(),
    extensions: normalizeExtensions(rules.extensions).sort(),
    excluded: normalizeExtensions(rules.excludedExtensions).sort(),
    dirs: [...rules.excludeDirs].sort(),
    hidden: rules.excludeHidden,
    symlinks: rules.excludeSymlinks,
    max: rules.maxFileSize,
    min: rules.minFileSize,
    days: rules.modifiedWithinDays,
    content: rules.detectByContent
  })
  return createHash('sha256').update(material).digest('hex').slice(0, 16)
}

/**
 * Cache of what a directory contained the last time it was walked.
 *
 * A directory's mtime only moves when an entry is added, removed or renamed inside it, so a
 * matching mtime plus a file count is enough to know the capture is still accurate. That lets
 * a rescan of an unchanged tree skip almost all directory reads, while restic's own change
 * detection still decides what actually gets re-read.
 */
export class ScanCache {
  private data: CacheFile = { version: VERSION, sets: {} }
  private used = new Set<string>()
  private dirty = false

  private constructor(
    private readonly setId: string,
    private readonly rulesKey: string
  ) {}

  static async load(setId: string, rulesKey = ''): Promise<ScanCache> {
    const cache = new ScanCache(setId, rulesKey)
    try {
      const raw = await fs.readFile(filePath(), 'utf8')
      const parsed = JSON.parse(raw) as CacheFile
      if (parsed?.version === VERSION && parsed.sets) cache.data = parsed
    } catch {
      // A missing or unreadable cache simply means the next scan is a full one.
    }
    // Captures taken under different rules describe a different file set; drop them.
    const current = cache.data.sets[setId]
    if (current && current.rulesKey !== rulesKey) delete cache.data.sets[setId]
    return cache
  }

  static async clearAll(): Promise<void> {
    await fs.rm(filePath(), { force: true }).catch(() => undefined)
  }

  private captures(): DirectoryCaptures {
    return (this.data.sets[this.setId] ??= { rulesKey: this.rulesKey, directories: {} }).directories
  }

  /** The stored captures for this set, if their rules still match. */
  private stored(): DirectoryCaptures | null {
    const entry = this.data.sets[this.setId]
    if (!entry || entry.rulesKey !== this.rulesKey) return null
    return entry.directories
  }

  get(directory: string, mtimeMs: number): CachedDirectory | null {
    const capture = this.stored()?.[directory]
    if (!capture) return null
    if (Math.abs(capture.mtimeMs - mtimeMs) > 0.5) return null
    this.used.add(directory)
    return capture
  }

  put(directory: string, capture: CachedDirectory): void {
    this.captures()[directory] = capture
    this.dirty = true
  }

  /** Drop captures that this scan did not touch; they no longer exist or were skipped. */
  prune(): number {
    const captures = this.stored()
    if (!captures) return 0
    let removed = 0
    for (const directory of Object.keys(captures)) {
      if (this.used.has(directory)) continue
      delete captures[directory]
      removed++
    }
    if (removed > 0) this.dirty = true
    return removed
  }

  /** Total number of cached directories for this set. */
  get size(): number {
    return Object.keys(this.stored() ?? {}).length
  }

  /** Rough memory/disk footprint in bytes. */
  get approximateBytes(): number {
    let total = 0
    for (const directory of Object.values(this.stored() ?? {})) {
      for (const file of directory.files) total += 24 + file.n.length
    }
    return total
  }

  async save(): Promise<void> {
    if (!this.dirty) return
    this.trim()
    const target = filePath()
    await fs.mkdir(path.dirname(target), { recursive: true })
    const tmp = `${target}.tmp`
    await fs.writeFile(tmp, JSON.stringify(this.data), 'utf8')
    await fs.rename(tmp, target)
    this.dirty = false
  }

  /** Keep the cache under the file budget by dropping the least recently captured folders. */
  private trim(): void {
    const directories = this.stored()
    if (!directories) return

    let total = 0
    const captures: Array<{ directory: string; mtimeMs: number; files: number }> = []
    for (const [directory, capture] of Object.entries(directories)) {
      total += capture.files.length
      captures.push({ directory, mtimeMs: capture.mtimeMs, files: capture.files.length })
    }
    if (total <= MAX_FILES) return

    captures.sort((a, b) => a.mtimeMs - b.mtimeMs)
    let excess = total - MAX_FILES
    for (const capture of captures) {
      if (excess <= 0) break
      excess -= capture.files
      delete directories[capture.directory]
    }
    this.dirty = true
  }
}

function filePath(): string {
  return path.join(getDataDir(), FILE_NAME)
}
