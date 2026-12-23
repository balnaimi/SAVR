import { SavrError } from './errors'

export function normalizeRelativePath(input: string): string {
  if (typeof input !== 'string') throw new SavrError('path_unsafe', 'Path is not a string.')
  if (input.includes('\0')) throw new SavrError('path_unsafe', 'Path contains a NUL byte.')
  if (input.includes('\\')) {
    throw new SavrError('path_unsafe', 'Path contains a backslash separator.')
  }
  const trimmed = input.replace(/\/+/g, '/').replace(/^\/+|\/+$/g, '')
  if (!trimmed) throw new SavrError('path_unsafe', 'Path is empty.')
  const segments = trimmed.split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new SavrError('path_unsafe', 'Path contains an unsafe segment.')
  }
  if (/^[A-Za-z]:$/.test(segments[0] ?? '')) {
    throw new SavrError('path_unsafe', 'Path contains a drive letter.')
  }
  return segments.join('/')
}

export function isSafeRelativePath(input: string): boolean {
  try {
    return normalizeRelativePath(input) === input
  } catch {
    return false
  }
}

export function joinVaultPath(...parts: string[]): string {
  return parts
    .filter((part) => part.length > 0)
    .join('/')
    .replace(/\/+/g, '/')
}

export function parentPath(path: string): string {
  const normalized = normalizeRelativePath(path)
  const index = normalized.lastIndexOf('/')
  return index === -1 ? '' : normalized.slice(0, index)
}

export function baseName(path: string): string {
  const normalized = normalizeRelativePath(path)
  const index = normalized.lastIndexOf('/')
  return index === -1 ? normalized : normalized.slice(index + 1)
}

export function ancestorDirectories(path: string): string[] {
  const normalized = normalizeRelativePath(path)
  const segments = normalized.split('/')
  const result: string[] = []
  for (let index = 1; index < segments.length; index += 1) {
    result.push(segments.slice(0, index).join('/'))
  }
  return result
}

export function isPathInside(path: string, directory: string): boolean {
  if (path === directory) return true
  return path.startsWith(`${directory}/`)
}

export function assertUniquePaths(paths: readonly string[], label: string): void {
  const seen = new Set<string>()
  for (const path of paths) {
    if (seen.has(path)) {
      throw new SavrError('invalid_manifest', `Duplicate ${label} path: ${path}`)
    }
    seen.add(path)
  }
}

export function sortPaths(paths: readonly string[]): string[] {
  return [...paths].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
}

export function sanitizeFileName(value: string, fallback: string): string {
  const cleaned = value
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
  return cleaned.length > 0 ? cleaned.slice(0, 80) : fallback
}
