import picomatch from 'picomatch'
import { SavrError } from './errors'

interface CompiledPattern {
  raw: string
  basenameOnly: boolean
  matches: (value: string) => boolean
}

export type Excluder = (path: string, name: string) => boolean

export function parsePatterns(text: string): string[] {
  const seen = new Set<string>()
  const patterns: string[] = []
  for (const line of text.split(/[\n,]+/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const normalized = trimmed
      .replace(/\\/g, '/')
      .replace(/^\.\/+/, '')
      .replace(/^\/+/, '')
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    patterns.push(normalized)
  }
  return patterns
}

export function compileExcluder(patterns: readonly string[]): Excluder {
  const compiled: CompiledPattern[] = []
  for (const raw of patterns) {
    const normalized = raw.replace(/\/+$/g, '')
    if (!normalized) continue
    const basenameOnly = !normalized.includes('/')
    try {
      const matches = picomatch(normalized, { dot: true })
      compiled.push({ raw, basenameOnly, matches: (value) => matches(value) })
    } catch {
      throw new SavrError('invalid_pattern', `The exclusion pattern "${raw}" is not valid.`)
    }
  }
  if (compiled.length === 0) return () => false
  return (path, name) =>
    compiled.some((pattern) => pattern.matches(pattern.basenameOnly ? name : path))
}
