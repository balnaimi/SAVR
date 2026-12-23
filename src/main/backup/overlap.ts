import { realpath } from 'fs/promises'
import { isAbsolute, relative, resolve, sep } from 'path'

/** The repository must never live inside a folder that is being backed up. */
export interface OverlapResult {
  ok: boolean
  /** backup root that contains the repository (or is contained by it) */
  root?: string
  reason?: 'repositoryInsideRoot' | 'rootInsideRepository' | 'samePath'
}

/**
 * Decide whether a backup root and a repository path overlap.
 *
 * Pure string/path logic so it can be unit tested; callers pass already-resolved paths.
 */
export function pathsOverlap(root: string, repository: string): OverlapResult {
  const normalizedRoot = resolve(root)
  const normalizedRepository = resolve(repository)

  if (normalizedRoot === normalizedRepository) {
    return { ok: false, root: normalizedRoot, reason: 'samePath' }
  }

  const repositoryRelative = relative(normalizedRoot, normalizedRepository)
  if (
    repositoryRelative &&
    !repositoryRelative.startsWith('..') &&
    !isAbsolute(repositoryRelative)
  ) {
    return { ok: false, root: normalizedRoot, reason: 'repositoryInsideRoot' }
  }

  const rootRelative = relative(normalizedRepository, normalizedRoot)
  if (rootRelative && !rootRelative.startsWith('..') && !isAbsolute(rootRelative)) {
    return { ok: false, root: normalizedRoot, reason: 'rootInsideRepository' }
  }

  return { ok: true }
}

/**
 * Same check with symlinks resolved, because a path can look unrelated and still point
 * into the repository (for example a symlinked home directory).
 *
 * Only a local repository has a filesystem path; remote locations are always fine.
 */
export async function checkLocalOverlap(
  roots: string[],
  repositoryLocation: string
): Promise<OverlapResult & { checked: boolean }> {
  if (!isLocalRepository(repositoryLocation)) return { ok: true, checked: false }

  const repositoryPath = await resolveExisting(repositoryLocation)
  for (const root of roots) {
    const rootPath = await resolveExisting(root)
    const result = pathsOverlap(rootPath, repositoryPath)
    if (!result.ok) return { ...result, checked: true }
  }
  return { ok: true, checked: true }
}

/** restic treats a location with a backend scheme as remote. */
export function isLocalRepository(location: string): boolean {
  return !/^[a-z][a-z0-9+.-]*:/i.test(location) || location.startsWith('/')
}

/**
 * Resolve symlinks for the deepest existing ancestor and re-append the rest, so a path
 * inside a not-yet-created repository folder still resolves consistently.
 */
async function resolveExisting(path: string): Promise<string> {
  let current = resolve(path)
  const tail: string[] = []

  for (;;) {
    try {
      const real = await realpath(current)
      return tail.length > 0 ? [real, ...tail].join(sep) : real
    } catch {
      const parent = resolve(current, '..')
      if (parent === current) return resolve(path)
      tail.unshift(current.slice(parent.length).replace(/^[/\\]/, ''))
      current = parent
    }
  }
}
