import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(process.cwd())
const ignoredDirectories = new Set([
  '.git',
  '.cache',
  '.reference',
  '.scratch',
  'node_modules',
  'out',
  'dist',
  'release',
  'coverage',
  'playwright-report',
  'test-results',
  'vendor',
  'build'
])
const allowed = new Set(['src/renderer/src/locales/ar.ts', 'site/src/i18n/ar.ts'])
const textExtensions = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.js',
  '.mjs',
  '.css',
  '.html',
  '.md',
  '.json',
  '.yml',
  '.yaml',
  '.txt',
  '.svg'
])

function filesIn(directory: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) {
      if (!ignoredDirectories.has(entry) && !path.endsWith('/site/dist')) {
        out.push(...filesIn(path))
      }
    } else if (textExtensions.has(extname(entry))) {
      out.push(path)
    }
  }
  return out
}

describe('localization boundary', () => {
  it('keeps Arabic text only in the two Arabic locale files', () => {
    const offenders = filesIn(root)
      .filter((file) => !allowed.has(relative(root, file).replaceAll('\\', '/')))
      .filter((file) => /[\u0600-\u06FF]/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(root, file))
    expect(offenders).toEqual([])
  })
})

describe('retired project-name boundary', () => {
  it('does not reference the previous desktop project name', () => {
    const previousProjectName = new RegExp(['ha', 'fiza'].join(''), 'i')
    const offenders = filesIn(root)
      .filter((file) => previousProjectName.test(readFileSync(file, 'utf8')))
      .map((file) => relative(root, file))
    expect(offenders).toEqual([])
  })
})
