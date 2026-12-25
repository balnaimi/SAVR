import { readFileSync, readdirSync, statSync } from 'fs'
import { join, relative } from 'path'
import { describe, expect, it } from 'vitest'
import ar from '../src/renderer/src/locales/ar'
import en from '../src/renderer/src/locales/en'
import { FILE_CATEGORIES } from '../src/shared/types'

type Tree = { [key: string]: string | Tree }

function flattenTree(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out[path] = value
    else Object.assign(out, flattenTree(value, path))
  }
  return out
}

function sourceFiles(directory: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path))
    else if (/\.tsx?$/.test(path)) out.push(path)
  }
  return out
}

/** Literal `t('a.b')` lookups, with the file they appear in for a useful failure message. */
function literalKeys(): Map<string, string> {
  const keys = new Map<string, string>()
  for (const file of sourceFiles(join(process.cwd(), 'src', 'renderer', 'src'))) {
    const source = readFileSync(file, 'utf8')
    const where = relative(process.cwd(), file)
    for (const match of source.matchAll(/\bt\(\s*'([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)'/g)) {
      keys.set(match[1], where)
    }
  }
  return keys
}

/**
 * Keys built at runtime from a fixed set of values.
 *
 * These cannot be found by reading string literals, so the variants are spelled out. Adding a
 * new category, status or modifier without translating it fails this test, which is the point:
 * a missing key shows up in the UI as the raw key text.
 */
const DYNAMIC_KEYS: Record<string, { prefix: string; variants: string[] }> = {
  navPages: {
    prefix: 'nav',
    variants: [
      'home',
      'sets',
      'snapshots',
      'browse',
      'restore',
      'history',
      'health',
      'guide',
      'settings'
    ]
  },
  categories: { prefix: 'categories', variants: [...FILE_CATEGORIES] },
  jobStatus: { prefix: 'job', variants: ['done', 'failed', 'cancelled'] },
  setStatus: {
    prefix: 'sets',
    variants: ['status_ok', 'status_stale', 'status_failed', 'status_never']
  },
  diffModifier: {
    prefix: 'history.modifier',
    variants: ['added', 'removed', 'changed', 'typeChanged', 'metadata']
  },
  fuseReason: {
    prefix: 'browse',
    variants: [
      'fuse_unsupportedPlatform',
      'fuse_missingDevFuse',
      'fuse_missingFusermount',
      'fuse_unavailable',
      'fuse_mountFailed',
      'fuse_mountTimeout'
    ]
  }
}

const arKeys = flattenTree(ar as unknown as Tree)
const enKeys = flattenTree(en as unknown as Tree)

describe('locale files', () => {
  it('define exactly the same keys in both languages', () => {
    const arOnly = Object.keys(arKeys).filter((key) => !(key in enKeys))
    const enOnly = Object.keys(enKeys).filter((key) => !(key in arKeys))
    expect({ arOnly, enOnly }).toEqual({ arOnly: [], enOnly: [] })
  })

  it('have no empty or untranslated values', () => {
    const problems: string[] = []
    for (const [locale, keys] of [
      ['ar', arKeys],
      ['en', enKeys]
    ] as const) {
      for (const [key, value] of Object.entries(keys)) {
        if (value.trim() === '') problems.push(`${locale}:${key} is empty`)
        // A value identical to its key would render as the raw key in the UI.
        if (value === key) problems.push(`${locale}:${key} is untranslated`)
      }
    }
    expect(problems).toEqual([])
  })

  it('use the same interpolation placeholders in both languages', () => {
    const problems: string[] = []
    const placeholders = (value: string): string[] =>
      [...value.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((match) => match[1]).sort()

    for (const key of Object.keys(arKeys)) {
      const inAr = placeholders(arKeys[key])
      const inEn = placeholders(enKeys[key] ?? '')
      if (inAr.join(',') !== inEn.join(',')) {
        problems.push(`${key}: ar has [${inAr}] but en has [${inEn}]`)
      }
    }
    expect(problems).toEqual([])
  })
})

describe('keys the renderer asks for', () => {
  it('all exist in both locales', () => {
    const missing: string[] = []
    for (const [key, where] of literalKeys()) {
      if (!(key in arKeys)) missing.push(`${key} (ar) used in ${where}`)
      if (!(key in enKeys)) missing.push(`${key} (en) used in ${where}`)
    }
    expect(missing).toEqual([])
  })

  it('cover every runtime-built key', () => {
    const missing: string[] = []
    for (const [group, { prefix, variants }] of Object.entries(DYNAMIC_KEYS)) {
      for (const variant of variants) {
        const key = `${prefix}.${variant}`
        if (!(key in arKeys)) missing.push(`${group}: ${key} (ar)`)
        if (!(key in enKeys)) missing.push(`${group}: ${key} (en)`)
      }
    }
    expect(missing).toEqual([])
  })
})
