import { cp, mkdir, rename, rm, stat } from 'fs/promises'
import { dirname, join, relative, resolve } from 'path'

export const KEEP_DIRECTORY = '.savr-replaced'

export interface KeepResult {
  /** how many existing files were moved out of the way */
  kept: number
  bytes: number
  /** destination directory for this run, when anything was kept */
  keepDir: string | null
  failures: Array<{ path: string; reason: string }>
}

/**
 * Move files that a restore is about to overwrite into a timestamped folder.
 *
 * Restoring over live files destroys them; this keeps a copy first so a mistaken restore is
 * recoverable. Files are moved (not copied) when possible, and the directory layout under the
 * restore target is preserved so the user can put things back by hand.
 */
export async function keepReplacedFiles(
  target: string,
  snapshotPaths: string[],
  options: { timestamp?: string } = {}
): Promise<KeepResult> {
  const timestamp = options.timestamp ?? formatStamp(new Date())
  const keepDir = join(target, KEEP_DIRECTORY, timestamp)
  const result: KeepResult = { kept: 0, bytes: 0, keepDir: null, failures: [] }

  for (const snapshotPath of snapshotPaths) {
    if (!snapshotPath.startsWith('/')) continue
    const destination = join(target, snapshotPath.slice(1).split('/').join('/'))
    let info
    try {
      info = await stat(destination)
    } catch {
      continue
    }
    if (!info.isFile()) continue

    const keepPath = join(keepDir, relative(target, destination))
    try {
      await mkdir(dirname(keepPath), { recursive: true })
      try {
        await rename(destination, keepPath)
      } catch {
        // A cross-device rename fails; fall back to a copy so the safety net still exists.
        await cp(destination, keepPath, { preserveTimestamps: true })
        await rm(destination, { force: true })
      }
      result.kept++
      result.bytes += info.size
      result.keepDir = keepDir
    } catch (error) {
      result.failures.push({
        path: destination,
        reason: error instanceof Error ? error.message : String(error)
      })
    }
  }

  return result
}

/** How much data a restore would move aside, used to warn before it happens. */
export async function measureReplacedFiles(
  target: string,
  snapshotPaths: string[]
): Promise<{ files: number; bytes: number }> {
  let files = 0
  let bytes = 0
  for (const snapshotPath of snapshotPaths) {
    if (!snapshotPath.startsWith('/')) continue
    const destination = join(target, snapshotPath.slice(1).split('/').join('/'))
    try {
      const info = await stat(destination)
      if (info.isFile()) {
        files++
        bytes += info.size
      }
    } catch {
      continue
    }
  }
  return { files, bytes }
}

/** Turn a snapshot path into the absolute path it maps to under a restore target. */
export function restoreDestination(target: string, snapshotPath: string): string {
  const root = resolve(target)
  if (!snapshotPath.startsWith('/')) return join(root, snapshotPath)
  return join(root, snapshotPath.slice(1).split('/').join('/'))
}

function formatStamp(date: Date): string {
  const pad = (value: number, size = 2): string => String(value).padStart(size, '0')
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  )
}
