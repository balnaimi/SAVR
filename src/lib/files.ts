import { compileExcluder } from './exclusions'
import { SavrError, throwIfAborted } from './errors'
import { ancestorDirectories, joinVaultPath, normalizeRelativePath } from './paths'
import type { BackupFilePlan, BackupPlan, Bytes } from './types'

export interface DirectoryBackupSource {
  id: string
  kind: 'directory'
  name: string
  handle: FileSystemDirectoryHandle
}

export interface FileSourceEntry {
  relativePath: string
  file: File
}

export interface FilesBackupSource {
  id: string
  kind: 'files'
  name: string
  files: FileSourceEntry[]
}

export type BackupSource = DirectoryBackupSource | FilesBackupSource

export interface ScanProgress {
  entries: number
  files: number
  bytes: number
  excluded: number
  currentPath: string
}

export interface ScanOptions {
  excludePatterns: string[]
  excludeHidden: boolean
  signal?: AbortSignal
  onProgress?: (progress: ScanProgress) => void
}

export interface ScanResult {
  plan: BackupPlan
  excludedPattern: number
  excludedHidden: number
  unreadable: number
  unsafeNames: number
  scannedEntries: number
}

const MAX_DIRECTORY_DEPTH = 64

type FileWithRelativePath = File & { webkitRelativePath?: string }

function newId(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `source-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function sourcesFromFileList(fileList: Iterable<File>): FilesBackupSource[] {
  const groups = new Map<string, FileSourceEntry[]>()
  for (const input of fileList) {
    const file = input as FileWithRelativePath
    const relative = (file.webkitRelativePath || file.name).replace(/\\/g, '/')
    const segments = relative.split('/').filter(Boolean)
    if (segments.length === 0) continue
    const root = segments.length > 1 ? segments[0]! : 'Files'
    const relativePath = segments.length > 1 ? segments.slice(1).join('/') : segments[0]!
    const entries = groups.get(root) ?? []
    entries.push({ relativePath, file: input })
    groups.set(root, entries)
  }
  return [...groups.entries()].map(([name, files]) => ({
    id: newId(),
    kind: 'files',
    name,
    files
  }))
}

function sanitizeRootLabel(name: string): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/\u0000-\u001f]/g, '_')
    .trim()
    .replace(/[. ]+$/g, '')
  if (!cleaned || cleaned === '.' || cleaned === '..' || /^[A-Za-z]:$/.test(cleaned)) {
    return 'Folder'
  }
  return cleaned
}

function assignRootLabels(sources: BackupSource[]): Map<string, string> {
  const used = new Set<string>()
  const labels = new Map<string, string>()
  for (const source of sources) {
    const base = sanitizeRootLabel(source.name)
    let label = base
    let suffix = 2
    while (used.has(label)) {
      label = `${base} (${suffix})`
      suffix += 1
    }
    used.add(label)
    labels.set(source.id, label)
  }
  return labels
}

function readFromFile(file: File): (start: number, end: number) => Promise<Bytes> {
  return async (start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer())
}

function filePlan(
  path: string,
  file: File,
  checkUnchanged?: () => Promise<boolean>
): BackupFilePlan {
  return {
    path,
    size: file.size,
    mtimeMs: file.lastModified,
    read: readFromFile(file),
    ...(checkUnchanged ? { checkUnchanged } : {})
  }
}

export async function scanSources(
  sources: BackupSource[],
  options: ScanOptions
): Promise<ScanResult> {
  if (sources.length === 0) throw new SavrError('no_sources', 'No source folders were selected.')
  const excluder = compileExcluder(options.excludePatterns)
  const labels = assignRootLabels(sources)
  const files: BackupFilePlan[] = []
  const directories = new Set<string>()
  let excludedPattern = 0
  let excludedHidden = 0
  let unreadable = 0
  let unsafeNames = 0
  let scannedEntries = 0
  let totalBytes = 0

  const report = (currentPath: string): void => {
    options.onProgress?.({
      entries: scannedEntries,
      files: files.length,
      bytes: totalBytes,
      excluded: excludedPattern + excludedHidden,
      currentPath
    })
  }
  report('')

  const scanDirectory = async (
    handle: FileSystemDirectoryHandle,
    prefix: string,
    depth: number
  ): Promise<void> => {
    throwIfAborted(options.signal)
    let entries: [string, FileSystemDirectoryHandle | FileSystemFileHandle][]
    try {
      entries = []
      for await (const entry of handle.entries()) entries.push(entry)
    } catch {
      unreadable += 1
      report(prefix)
      return
    }
    entries.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))

    for (const [name, child] of entries) {
      throwIfAborted(options.signal)
      scannedEntries += 1
      const naivePath = joinVaultPath(prefix, name)
      if (options.excludeHidden && name.startsWith('.')) {
        excludedHidden += 1
        report(naivePath)
        continue
      }
      let path: string
      try {
        path = normalizeRelativePath(naivePath)
      } catch {
        unsafeNames += 1
        report(naivePath)
        continue
      }
      if (excluder(path, name)) {
        excludedPattern += 1
        report(path)
        continue
      }
      if (child.kind === 'directory') {
        directories.add(path)
        if (depth >= MAX_DIRECTORY_DEPTH) {
          unreadable += 1
        } else {
          await scanDirectory(child, path, depth + 1)
        }
      } else {
        try {
          const file = await child.getFile()
          files.push(
            filePlan(path, file, async () => {
              try {
                const current = await child.getFile()
                return current.size === file.size && current.lastModified === file.lastModified
              } catch {
                return false
              }
            })
          )
          totalBytes += file.size
        } catch {
          unreadable += 1
        }
      }
      report(path)
    }
  }

  const scanFileSource = (source: FilesBackupSource, rootLabel: string): void => {
    for (const entry of source.files) {
      throwIfAborted(options.signal)
      scannedEntries += 1
      const segments = entry.relativePath.split('/').filter(Boolean)
      if (segments.length === 0) {
        unsafeNames += 1
        continue
      }
      let prefix = rootLabel
      let skip: 'hidden' | 'excluded' | 'unsafe' | null = null
      for (const segment of segments.slice(0, -1)) {
        prefix = joinVaultPath(prefix, segment)
        if (options.excludeHidden && segment.startsWith('.')) {
          skip = 'hidden'
          break
        }
        let path: string
        try {
          path = normalizeRelativePath(prefix)
        } catch {
          skip = 'unsafe'
          break
        }
        if (excluder(path, segment)) {
          skip = 'excluded'
          break
        }
      }
      if (skip === 'hidden') {
        excludedHidden += 1
        report(prefix)
        continue
      }
      if (skip === 'excluded') {
        excludedPattern += 1
        report(prefix)
        continue
      }
      if (skip === 'unsafe') {
        unsafeNames += 1
        report(prefix)
        continue
      }
      const fileName = segments[segments.length - 1]!
      const fullPath = joinVaultPath(prefix, fileName)
      if (options.excludeHidden && fileName.startsWith('.')) {
        excludedHidden += 1
        report(fullPath)
        continue
      }
      let path: string
      try {
        path = normalizeRelativePath(fullPath)
      } catch {
        unsafeNames += 1
        report(fullPath)
        continue
      }
      if (excluder(path, fileName)) {
        excludedPattern += 1
        report(path)
        continue
      }
      files.push(filePlan(path, entry.file))
      totalBytes += entry.file.size
      report(path)
    }
  }

  for (const source of sources) {
    const rootLabel = labels.get(source.id)
    if (!rootLabel) continue
    directories.add(rootLabel)
    if (source.kind === 'directory') {
      await scanDirectory(source.handle, rootLabel, 0)
    } else {
      scanFileSource(source, rootLabel)
    }
  }
  report('')

  for (const file of files) {
    for (const ancestor of ancestorDirectories(file.path)) directories.add(ancestor)
  }
  const plan: BackupPlan = {
    roots: [...labels.values()],
    files,
    directories: [...directories].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
  }
  return {
    plan,
    excludedPattern,
    excludedHidden,
    unreadable,
    unsafeNames,
    scannedEntries
  }
}
