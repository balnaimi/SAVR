import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
const packageLock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
  version: string
  packages: Record<string, { version?: string }>
}
const changelog = readFileSync('CHANGELOG.md', 'utf8')

describe('release metadata', () => {
  it('uses a semantic version everywhere', () => {
    expect(packageJson.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(packageLock.version).toBe(packageJson.version)
    expect(packageLock.packages['']?.version).toBe(packageJson.version)
  })

  it('has a dated changelog entry for the current version', () => {
    const escaped = packageJson.version.replace(/\./g, '\\.')
    expect(changelog).toMatch(new RegExp(`^## \\[${escaped}\\] - \\d{4}-\\d{2}-\\d{2}$`, 'm'))
    expect(changelog).toContain('## [Unreleased]')
  })

  it('keeps the versioning policy in the changelog', () => {
    expect(changelog).toContain('Semantic Versioning')
    expect(changelog).toContain('Major')
    expect(changelog).toContain('Minor')
    expect(changelog).toContain('Patch')
  })
})
