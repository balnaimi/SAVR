import { statSync } from 'fs'
import { opendir, readdir, stat } from 'fs/promises'
import { join } from 'path'
import type { FileCategory, FileEntry, FilterRules } from '../../shared/types'
import { detectFileCategory } from './contentTypes'
import type { CachedFile, ScanCache } from './scanCache'
import {
  allowedExtensions,
  CATEGORY_LOOKUP,
  categoryOf,
  extensionOf,
  isMetadataFree,
  normalizeExtensions
} from './fileTypes'

export interface WalkOptions {
  rules: FilterRules
  signal?: AbortSignal
  /** called roughly every 250 ms with scanned/matched counters */
  onProgress?: (scanned: number, matched: number, bytes: number, currentPath: string) => void
  /** how many selected entries to keep in memory (totals always count everything) */
  maxEntries?: number
  /** hard stop after this many selected files */
  stopAfter?: number
  /** called for every selected file, in walk order (used to stream a restic manifest) */
  onSelect?: (entry: FileEntry) => void
  /** stat only the matched files so byte totals are real (used by backup runs) */
  collectSizes?: boolean
  /** reuse captures from a previous scan of unchanged directories */
  cache?: ScanCache
  /** count of directories served from the cache */
  onCacheHit?: () => void
}

export interface Exclusions {
  byExtension: number
  byDirectory: number
  bySize: number
  byAge: number
  byHidden: number
  bySymlink: number
  unreadable: number
}

export interface CategoryBucket {
  files: number
  bytes: number
}

export interface WalkResult {
  entries: FileEntry[]
  scanned: number
  directories: number
  bytes: number
  files: number
  byCategory: Record<FileCategory, CategoryBucket>
  extensions: Map<string, CategoryBucket>
  excluded: Exclusions
  /** files that matched only because their content signature was recognised */
  detectedByContent: number
  partial: boolean
}

export function emptyCategories(): Record<FileCategory, CategoryBucket> {
  return {
    images: { files: 0, bytes: 0 },
    videos: { files: 0, bytes: 0 },
    audio: { files: 0, bytes: 0 },
    documents: { files: 0, bytes: 0 },
    archives: { files: 0, bytes: 0 },
    code: { files: 0, bytes: 0 },
    other: { files: 0, bytes: 0 }
  }
}

function emptyExclusions(): Exclusions {
  return {
    byExtension: 0,
    byDirectory: 0,
    bySize: 0,
    byAge: 0,
    byHidden: 0,
    bySymlink: 0,
    unreadable: 0
  }
}

/**
 * Walk one or more roots and select the files matching the rule set.
 *
 * Names and extensions are filtered while streaming directory entries, so `stat` is only
 * issued when a rule depends on size or age. The common "only these file types" scan
 * therefore costs one directory read per folder and no per-file syscall.
 */
export async function walkRoots(roots: string[], options: WalkOptions): Promise<WalkResult> {
  const { rules } = options
  const allowed = allowedExtensions(rules)
  const excludedExtensions = new Set(normalizeExtensions(rules.excludedExtensions))
  const excludeDirs = new Set(rules.excludeDirs.map((name) => name.trim()).filter(Boolean))
  const needStat = !isMetadataFree(rules) || rules.excludeSymlinks || options.cache !== undefined
  /**
   * When no rule needs metadata the walk matches purely on names, which is the fast path.
   * The caller can still ask for the size of the files that were selected, so byte totals
   * and the progress bar have real numbers without paying a syscall per skipped file.
   *
   * A cache capture needs size and mtime for every file, so caching forces the stat path:
   * one stat per file on a cold scan, none at all while the cache stays warm.
   */
  const wantSizes = !needStat && options.collectSizes === true
  /**
   * Content identification is only consulted for files the extension rules did not accept,
   * and only when a category is actually being selected (mode "all" already takes them).
   */
  const detectByContent =
    rules.detectByContent && rules.mode === 'categories' && rules.categories.length > 0
  const contentAllowed = (category: FileCategory): boolean => rules.categories.includes(category)
  const keepLimit = options.maxEntries ?? Number.POSITIVE_INFINITY
  const stopAfter = options.stopAfter ?? Number.POSITIVE_INFINITY
  const keepEntries = !!(options.onProgress || options.maxEntries !== undefined)
  const cutoff = ageCutoff(rules)
  const otherAllowed = rules.mode === 'categories' && rules.categories.includes('other')
  const extensionAllowed = (extension: string): boolean => {
    if (excludedExtensions.has(extension)) return false
    if (allowed === null) return true
    if (extension === '') return otherAllowed
    if (allowed.has(extension)) return true
    // "Other files" means anything no named category claims.
    return otherAllowed && !CATEGORY_LOOKUP.has(extension)
  }

  const result: WalkResult = {
    entries: [],
    scanned: 0,
    directories: 0,
    bytes: 0,
    files: 0,
    byCategory: emptyCategories(),
    extensions: new Map(),
    excluded: emptyExclusions(),
    detectedByContent: 0,
    partial: false
  }

  let lastProgress = 0
  let lastPath = ''

  const done = (): boolean => options.signal?.aborted === true || result.partial

  const reportProgress = (): void => {
    if (!options.onProgress) return
    const now = Date.now()
    if (now - lastProgress < 250) return
    lastProgress = now
    options.onProgress(result.scanned, result.files, result.bytes, lastPath)
  }

  const record = (entry: FileEntry): FileEntry => {
    result.files++
    result.byCategory[entry.category].files++
    result.byCategory[entry.category].bytes += entry.size
    result.bytes += entry.size
    const extension = extensionOf(entry.path)
    const bucket = result.extensions.get(extension) ?? { files: 0, bytes: 0 }
    bucket.files++
    bucket.bytes += entry.size
    result.extensions.set(extension, bucket)
    if (keepEntries && result.entries.length < keepLimit) result.entries.push(entry)
    return entry
  }

  /**
   * Re-apply every rule to a cached file. The cached capture was taken with a possibly
   * different rule set, so nothing is trusted blindly.
   */
  const replayCachedFile = (file: CachedFile, directory: string): void => {
    const path = join(directory, file.n)
    if (!extensionAllowed(extensionOf(file.n))) return
    if (file.symlink && rules.excludeSymlinks) return
    result.scanned++
    if (result.files >= stopAfter) {
      result.partial = true
      return
    }
    if (!passesMetadataRules(file.size, file.mtimeMs)) return
    const entry: FileEntry = {
      path,
      size: file.size,
      mtimeMs: file.mtimeMs,
      category: file.category,
      isSymlink: file.symlink === true
    }
    const stored = record(entry)
    options.onSelect?.(stored)
  }

  /** Applies the metadata-only rules; extension rules run earlier, on the bare name. */
  const passesMetadataRules = (size: number, mtimeMs: number): boolean => {
    if (rules.maxFileSize !== null && size > rules.maxFileSize) {
      result.excluded.bySize++
      return false
    }
    if (rules.minFileSize !== null && size < rules.minFileSize) {
      result.excluded.bySize++
      return false
    }
    if (cutoff !== null && mtimeMs > 0 && mtimeMs < cutoff) {
      result.excluded.byAge++
      return false
    }
    return true
  }

  const addFile = (
    path: string,
    name: string,
    size: number,
    mtimeMs: number,
    isSymlink: boolean,
    /** category resolved from the file header, when the extension was not conclusive */
    detected: FileCategory | null
  ): FileEntry | null => {
    result.scanned++
    if (result.files >= stopAfter) {
      result.partial = true
      return null
    }

    let finalSize = size
    let finalMtime = mtimeMs
    if (wantSizes || (detected !== null && !needStat)) {
      try {
        const info = statSync(path)
        finalSize = info.size
        finalMtime = info.mtimeMs
      } catch {
        result.excluded.unreadable++
        return null
      }
    }

    if (!passesMetadataRules(finalSize, finalMtime)) return null
    if (detected !== null) result.detectedByContent++
    const entry = record({
      path,
      size: finalSize,
      mtimeMs: finalMtime,
      category: detected ?? categoryOf(name),
      isSymlink
    })
    options.onSelect?.(entry)
    return entry
  }

  /**
   * A capture stores every file the directory held, whatever the current rules selected, so
   * a later run with different rules can replay it. Hidden entries are captured separately.
   */
  const captureEntry = (capture: CachedFile[] | null, entry: FileEntry | null): void => {
    if (!capture || !entry) return
    capture.push({
      n: entry.path.slice(entry.path.lastIndexOf('/') + 1),
      size: entry.size,
      mtimeMs: entry.mtimeMs,
      category: entry.category,
      ...(entry.isSymlink ? { symlink: true } : {})
    })
  }

  /**
   * Files whose extension is unknown get one bounded header read so a photo saved without an
   * extension is still recognised. Unreadable files are simply not selected.
   */
  const detectCategoryFor = async (path: string): Promise<FileCategory | null> => {
    const category = await detectFileCategory(path)
    return category !== null && contentAllowed(category) ? category : null
  }

  /**
   * Header reads are the only extra I/O this walk performs, so their concurrency is capped
   * independently of the directory traversal.
   */
  const readSlots = createSemaphore(32)
  const handleUnmatchedFile = (
    path: string,
    name: string,
    isSymlink: boolean,
    statInfo: { size: number; mtimeMs: number } | undefined,
    capture: CachedFile[] | null
  ): Promise<void> =>
    readSlots(async () => {
      let size = statInfo?.size ?? 0
      let mtimeMs = statInfo?.mtimeMs ?? 0
      if (!statInfo) {
        try {
          const info = await stat(path)
          size = info.size
          mtimeMs = info.mtimeMs
        } catch {
          result.scanned++
          result.excluded.unreadable++
          return
        }
      }
      if (!passesMetadataRules(size, mtimeMs)) {
        result.scanned++
        return
      }
      const detected = await detectCategoryFor(path)
      if (detected === null) {
        result.excluded.byExtension++
        result.scanned++
        return
      }
      captureEntry(capture, addFile(path, name, size, mtimeMs, isSymlink, detected))
    })

  const visit = async (directory: string): Promise<void> => {
    if (done()) return
    result.directories++

    let dirInfo
    try {
      dirInfo = await stat(directory)
    } catch {
      result.excluded.unreadable++
      return
    }
    const dirMtimeMs = dirInfo.mtimeMs

    if (options.cache) {
      const cached = options.cache.get(directory, dirMtimeMs)
      if (cached) {
        options.onCacheHit?.()
        // Only this directory's own listing is skipped: sub-directories are still walked, so
        // a change deeper in the tree is always noticed even if a parent looked unchanged.
        for (const file of cached.files) replayCachedFile(file, directory)
        const children = await listSubdirectories(directory)
        reportProgress()
        for (let index = 0; index < children.length; index += 8) {
          if (done()) return
          await Promise.all(children.slice(index, index + 8).map((child) => visit(child)))
        }
        return
      }
    }
    let dir
    try {
      dir = await opendir(directory)
    } catch {
      result.excluded.unreadable++
      return
    }

    // Per-visit capture slot: directory visits run concurrently, so this must not be shared.
    const capture: CachedFile[] | null = options.cache ? [] : null
    const subdirectories: string[] = []
    const pending: Promise<void>[] = []

    try {
      for await (const dirent of dir) {
        if (done()) break
        const name = dirent.name
        const full = join(directory, name)

        if (dirent.isDirectory()) {
          // An explicit folder exclusion is reported first: it explains the skip better
          // than the generic "hidden" counter when both would apply.
          if (excludeDirs.has(name)) {
            result.excluded.byDirectory++
            continue
          }
          // A leading dot marks both hidden files and hidden folders; the caller decides
          // whether they take part in the selection.
          if (rules.excludeHidden && name.startsWith('.')) {
            result.excluded.byHidden++
            continue
          }
          subdirectories.push(full)
          continue
        }

        if (dirent.isSymbolicLink()) {
          if (rules.excludeSymlinks) {
            result.excluded.bySymlink++
            continue
          }
          if (rules.excludeHidden && name.startsWith('.')) {
            result.excluded.byHidden++
            result.scanned++
            continue
          }
          if (!extensionAllowed(extensionOf(name))) {
            if (detectByContent) {
              lastPath = full
              pending.push(handleUnmatchedFile(full, name, true, undefined, capture))
            } else {
              result.excluded.byExtension++
              result.scanned++
            }
            continue
          }
          lastPath = full
          pending.push(
            stat(full)
              .then((info) => {
                captureEntry(capture, addFile(full, name, info.size, info.mtimeMs, true, null))
              })
              .catch(() => {
                result.scanned++
                result.excluded.unreadable++
              })
          )
          continue
        }

        if (!dirent.isFile()) continue

        if (rules.excludeHidden && name.startsWith('.')) {
          if (capture) {
            try {
              const info = statSync(full)
              capture.push({
                n: name,
                size: info.size,
                mtimeMs: info.mtimeMs,
                category: categoryOf(name)
              })
            } catch {
              // An unreadable hidden file cannot be replayed later either.
            }
          }
          result.excluded.byHidden++
          result.scanned++
          continue
        }

        if (!extensionAllowed(extensionOf(name))) {
          if (detectByContent) {
            lastPath = full
            pending.push(handleUnmatchedFile(full, name, false, undefined, capture))
          } else {
            result.excluded.byExtension++
            result.scanned++
          }
          reportProgress()
          continue
        }

        lastPath = full

        if (needStat) {
          pending.push(
            stat(full)
              .then((info) => {
                captureEntry(capture, addFile(full, name, info.size, info.mtimeMs, false, null))
              })
              .catch(() => {
                result.scanned++
                result.excluded.unreadable++
              })
          )
        } else if (capture) {
          try {
            const info = statSync(full)
            captureEntry(capture, addFile(full, name, info.size, info.mtimeMs, false, null))
          } catch {
            result.scanned++
            result.excluded.unreadable++
          }
        } else {
          addFile(full, name, 0, 0, false, null)
        }
        reportProgress()
      }
    } finally {
      await Promise.all(pending)
    }

    // Store what this directory held. Only a completed, non-partial listing is trustworthy.
    if (options.cache && !result.partial && capture) {
      options.cache.put(directory, { mtimeMs: dirMtimeMs, files: capture })
    }

    if (done()) return

    // Bounded breadth: at most 8 directories traversed concurrently.
    for (let index = 0; index < subdirectories.length; index += 8) {
      if (done()) return
      await Promise.all(subdirectories.slice(index, index + 8).map((child) => visit(child)))
    }
  }

  for (const root of roots) {
    if (done()) break
    let info
    try {
      info = await stat(root)
    } catch {
      result.excluded.unreadable++
      continue
    }
    if (info.isDirectory()) {
      await visit(root)
      continue
    }
    if (info.isFile()) {
      lastPath = root
      if (!extensionAllowed(extensionOf(root))) {
        if (detectByContent) {
          await handleUnmatchedFile(
            root,
            root,
            false,
            { size: info.size, mtimeMs: info.mtimeMs },
            null
          )
        } else {
          result.excluded.byExtension++
          result.scanned++
        }
      } else {
        addFile(root, root, info.size, info.mtimeMs, false, null)
      }
      continue
    }
    result.excluded.unreadable++
  }

  if (options.signal?.aborted) result.partial = true
  return result
}

/**
 * Direct sub-directories of a directory whose own listing came from the cache.
 * Only names are read here; each child is then walked and checked against its own capture.
 */
async function listSubdirectories(directory: string): Promise<string[]> {
  const children: string[] = []
  try {
    const entries = await readdir(directory, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isDirectory()) children.push(join(directory, entry.name))
    }
  } catch {
    // An unreadable directory yields no children; the walk reports it on its own visit.
  }
  return children
}

/** Minimal counting semaphore so a burst of header reads cannot exhaust file handles. */
function createSemaphore(limit: number): <T>(task: () => Promise<T>) => Promise<T> {
  let active = 0
  const waiting: Array<() => void> = []

  const release = (): void => {
    active--
    const next = waiting.shift()
    if (next) next()
  }

  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= limit) {
      await new Promise<void>((resolve) => waiting.push(resolve))
    }
    active++
    try {
      return await task()
    } finally {
      release()
    }
  }
}

function ageCutoff(rules: FilterRules): number | null {
  if (rules.modifiedWithinDays === null || rules.modifiedWithinDays <= 0) return null
  return Date.now() - rules.modifiedWithinDays * 24 * 60 * 60 * 1000
}

/** Top extensions by file count, used by the preview panel. */
export function topExtensions(
  extensions: Map<string, CategoryBucket>,
  limit = 10
): Array<{ extension: string; files: number; bytes: number }> {
  return [...extensions.entries()]
    .map(([extension, bucket]) => ({ extension, ...bucket }))
    .sort((a, b) => b.files - a.files || b.bytes - a.bytes)
    .slice(0, limit)
}
