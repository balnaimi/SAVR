import { stat, statfs } from 'fs/promises'
import { dirname } from 'path'
import { isLocalRepository } from '../backup/overlap'

export interface SpaceCheck {
  /** false when the destination clearly cannot hold the expected data */
  ok: boolean
  /** null when the check does not apply (remote repository, unknown size, statfs failure) */
  availableBytes: number | null
  requiredBytes: number
  totalBytes: number | null
  location: string
}

/** Leave room for restic's index and pack overhead plus the filesystem's own needs. */
export const SPACE_HEADROOM = 1.15

/**
 * Refuse to start a backup that obviously cannot fit.
 *
 * restic assumes the repository has room; when a disk fills up mid-run the snapshot is never
 * written and the packs that were already uploaded linger until the next prune. A cheap
 * statfs beforehand turns that into a clear message.
 */
export async function checkSpace(location: string, expectedBytes: number): Promise<SpaceCheck> {
  const base: SpaceCheck = {
    ok: true,
    availableBytes: null,
    requiredBytes: expectedBytes,
    totalBytes: null,
    location
  }
  if (!isLocalRepository(location)) return base

  try {
    const stats = await statfs(await nearestExistingPath(location))
    const available = Number(stats.bavail) * Number(stats.bsize)
    const total = Number(stats.blocks) * Number(stats.bsize)
    // Deduplication means the real requirement is usually far below the raw size, so only
    // an impossible expectation is rejected.
    const required = Math.round(expectedBytes * SPACE_HEADROOM)
    return {
      ok: available >= required,
      availableBytes: available,
      requiredBytes: required,
      totalBytes: total,
      location
    }
  } catch {
    return base
  }
}

/**
 * statfs needs a path that exists. The deepest existing ancestor of the repository is the
 * right thing to measure: it is the filesystem the repository will actually live on.
 */
async function nearestExistingPath(path: string): Promise<string> {
  let current = path
  for (let depth = 0; depth < 64; depth++) {
    try {
      await stat(current)
      return current
    } catch {
      const parent = dirname(current)
      if (parent === current) return current
      current = parent
    }
  }
  return current
}
