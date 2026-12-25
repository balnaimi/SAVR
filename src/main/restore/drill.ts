import type { SnapshotNode } from '../../shared/types'
import { dirname } from 'path'

export interface DrillSelectionOptions {
  /** Any stable value; the same seed and snapshot always select the same files. */
  seed: string
  maxFiles?: number
  maxFileBytes?: number
  maxTotalBytes?: number
}

export interface DrillSelection {
  files: Array<{ path: string; size: number }>
  bytes: number
}

export interface DrillSample extends DrillSelection {
  /** snapshot directory restored as the root of the temporary drill target */
  base: string
}

const DEFAULT_MAX_FILES = 3
const DEFAULT_MAX_FILE_BYTES = 64 * 1024 * 1024
const DEFAULT_MAX_TOTAL_BYTES = 192 * 1024 * 1024

function hash(value: string): number {
  let result = 0x811c9dc5
  for (let index = 0; index < value.length; index++) {
    result ^= value.charCodeAt(index)
    result = Math.imul(result, 0x01000193)
  }
  return result >>> 0
}

/**
 * Pick a small, deterministic sample of regular files from a snapshot.
 *
 * A restore drill should not depend on directory order, and it must stay cheap even in a
 * repository with huge media files. Files are ranked by a stable hash of the seed and path,
 * then accepted while they fit the per-file and total limits.
 */
export function selectDrillFiles(
  nodes: SnapshotNode[],
  options: DrillSelectionOptions
): DrillSelection {
  const maxFiles = Math.max(1, options.maxFiles ?? DEFAULT_MAX_FILES)
  const maxFileBytes = Math.max(0, options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES)
  const maxTotalBytes = Math.max(0, options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES)
  const regular = nodes.filter(
    (node) =>
      node.type === 'file' &&
      node.path.startsWith('/') &&
      !node.path.includes('\0') &&
      !node.path.split('/').includes('..') &&
      Number.isFinite(node.size) &&
      node.size >= 0
  )
  const nonEmpty = regular.filter((node) => node.size > 0)
  const candidates = (nonEmpty.length > 0 ? nonEmpty : regular).filter(
    (node) => node.size <= maxFileBytes && node.size <= maxTotalBytes
  )

  candidates.sort((left, right) => {
    const difference = hash(`${options.seed}:${left.path}`) - hash(`${options.seed}:${right.path}`)
    return difference !== 0 ? difference : left.path.localeCompare(right.path)
  })

  const files: DrillSelection['files'] = []
  let bytes = 0
  for (const node of candidates) {
    if (files.length >= maxFiles) break
    if (bytes + node.size > maxTotalBytes) continue
    files.push({ path: node.path, size: node.size })
    bytes += node.size
  }
  return { files, bytes }
}

/**
 * Choose one backed-up root that contains usable files and a base directory for the restore.
 *
 * Restoring `snapshotId:<base>` instead of the whole snapshot tree is important: recreating
 * ancestor directories from the snapshot can fail on their ownership (for example /var or /home
 * owned by root), even though the files under the user's backup root restore perfectly.
 */
export function selectDrillSample(
  nodes: SnapshotNode[],
  roots: string[],
  options: DrillSelectionOptions
): DrillSample | null {
  const uniqueRoots = [...new Set(roots.map((root) => root.replace(/\/+$/, '') || '/'))]
  for (const root of uniqueRoots) {
    const rootNode = nodes.find((node) => node.path === root)
    let base: string | null = null
    if (rootNode?.type === 'dir') base = root
    else if (rootNode?.type === 'file') base = dirname(root)
    if (!base) continue

    const baseNode = nodes.find((node) => node.path === base)
    if (baseNode && baseNode.type !== 'dir') continue
    if (!baseNode && base !== '/') continue

    const prefix = base === '/' ? '/' : `${base}/`
    const selection = selectDrillFiles(
      nodes.filter((node) => node.path.startsWith(prefix)),
      options
    )
    if (selection.files.length > 0) return { base, ...selection }
  }
  return null
}
