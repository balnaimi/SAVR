import { randomUUID } from 'crypto'

export function newId(): string {
  return randomUUID()
}

export function nowIso(): string {
  return new Date().toISOString()
}

/** Reduce an absolute path to something readable in a narrow table cell. */
export function shortenPath(path: string, maxSegments = 3): string {
  const parts = path.split('/').filter(Boolean)
  if (parts.length <= maxSegments) return path
  return `…/${parts.slice(-maxSegments).join('/')}`
}

export function hostName(): string {
  return process.env.HOSTNAME?.trim() || 'localhost'
}
