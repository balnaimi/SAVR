import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as {
  name: string
  version: string
  license: string
  main: string
}
const packageLock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
  version: string
  packages: Record<string, { version?: string }>
}
const changelog = readFileSync('CHANGELOG.md', 'utf8')
const resticManifest = JSON.parse(readFileSync('vendor/versions.json', 'utf8')) as {
  restic: { version: string; license: string; assets: Record<string, { sha256: string }> }
}

describe('release metadata', () => {
  it('uses a semantic version consistently', () => {
    expect(packageJson.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(packageLock.version).toBe(packageJson.version)
    expect(packageLock.packages['']?.version).toBe(packageJson.version)
    expect(packageJson.name).toBe('savr')
    expect(packageJson.main).toBe('./out/main/index.js')
  })

  it('has a dated changelog section for the current version', () => {
    const escaped = packageJson.version.replace(/\./g, '\\.')
    expect(changelog).toMatch(new RegExp(`^## \\[${escaped}\\] - \\d{4}-\\d{2}-\\d{2}$`, 'm'))
    expect(changelog).toContain('## [Unreleased]')
  })

  it('pins the bundled restic engine with checksums for each architecture', () => {
    expect(resticManifest.restic.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(resticManifest.restic.license).toBe('BSD-2-Clause')
    for (const asset of Object.values(resticManifest.restic.assets)) {
      expect(asset.sha256).toMatch(/^[0-9a-f]{64}$/)
    }
  })
})
