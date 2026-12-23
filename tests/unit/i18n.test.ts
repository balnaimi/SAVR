import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import en, { type Messages } from '@/i18n/en'
import ar from '@/i18n/ar'
import { catalogs, translate } from '@/i18n'
import { SAVR_ERROR_CODES } from '@/lib/errors'

function flatten(value: unknown, prefix = ''): Map<string, string> {
  const output = new Map<string, string>()
  if (typeof value !== 'object' || value === null) return output
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof child === 'string') output.set(path, child)
    else for (const [nested, text] of flatten(child, path)) output.set(nested, text)
  }
  return output
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]!).sort()
}

function walk(directory: string, output: string[]): void {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    const stats = statSync(path)
    if (stats.isDirectory()) walk(path, output)
    else output.push(path)
  }
}

const enKeys = flatten(en)
const arKeys = flatten(ar)

describe('locale catalog', () => {
  it('keeps English and Arabic keys and placeholders in sync', () => {
    expect([...arKeys.keys()].sort()).toEqual([...enKeys.keys()].sort())
    for (const [key, value] of enKeys) {
      expect(value.trim(), key).not.toBe('')
      expect(arKeys.get(key)?.trim(), key).toBeTruthy()
      expect(placeholders(arKeys.get(key) ?? ''), key).toEqual(placeholders(value))
    }
  })

  it('translates every engine error code', () => {
    for (const code of SAVR_ERROR_CODES) {
      expect(enKeys.has(`errors.${code}`), code).toBe(true)
      expect(arKeys.has(`errors.${code}`), code).toBe(true)
    }
  })

  it('falls back to English for a missing key and interpolates values', () => {
    expect(translate('en', 'footer.version', { version: '9.9.9' })).toContain('9.9.9')
    expect(translate('ar', 'missing.key')).toBe('missing.key')
    expect(catalogs.en.brand.name).toBe('SAVR')
  })

  it('keeps Arabic text out of every file except the Arabic locale', () => {
    const root = resolve(process.cwd())
    const files: string[] = []
    walk(root, files)
    const allowedExtensions = new Set([
      '.ts',
      '.tsx',
      '.js',
      '.jsx',
      '.mjs',
      '.cjs',
      '.json',
      '.md',
      '.html',
      '.css',
      '.yml',
      '.yaml',
      '.txt',
      '.svg'
    ])
    const ignoredDirectories = new Set([
      'node_modules',
      'dist',
      'coverage',
      'test-results',
      'playwright-report',
      '.git',
      '.cache',
      '.reference',
      '.scratch'
    ])
    const arabic = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/
    const violations: string[] = []

    for (const file of files) {
      const relativePath = relative(root, file)
      if (relativePath.split('/').some((part) => ignoredDirectories.has(part))) continue
      if (!allowedExtensions.has(file.slice(file.lastIndexOf('.')))) continue
      if (file.endsWith('package-lock.json')) continue
      if (relativePath === 'src/i18n/ar.ts') continue
      if (arabic.test(readFileSync(file, 'utf8'))) violations.push(relativePath)
    }

    expect(violations).toEqual([])
  })
})

export type { Messages }
