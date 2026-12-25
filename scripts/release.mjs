#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const bump = args.find((arg) => ['major', 'minor', 'patch'].includes(arg))
const noPush = args.includes('--no-push')
const skipChecks = args.includes('--skip-checks')
const dryRun = args.includes('--dry-run')

if (!bump) {
  console.error(
    'Usage: node scripts/release.mjs <major|minor|patch> [--no-push] [--skip-checks] [--dry-run]'
  )
  process.exit(1)
}

function fail(message) {
  console.error(message)
  process.exit(1)
}

function nextVersion(current, type) {
  const parts = String(current)
    .replace(/^v/i, '')
    .split('.')
    .map((part) => Number.parseInt(part, 10))
  if (parts.length !== 3 || parts.some((part) => Number.isNaN(part))) return null
  const [major, minor, patch] = parts
  if (type === 'major') return `${major + 1}.0.0`
  if (type === 'minor') return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

function run(command, commandArgs, options = {}) {
  execFileSync(command, commandArgs, { stdio: 'inherit', ...options })
}

const packageJson = JSON.parse(readFileSync('package.json', 'utf8'))
const current = packageJson.version
const next = nextVersion(current, bump)
if (!next) fail(`Cannot bump invalid version "${current}".`)

if (dryRun) {
  console.log(`${current} -> ${next}`)
  process.exit(0)
}

const status = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()
if (status) fail('The working tree is not clean. Commit or stash your changes before releasing.')

run('git', ['rev-parse', '--verify', 'HEAD'], { stdio: 'ignore' })
const existingTag = execFileSync('git', ['tag', '--list', `v${next}`], { encoding: 'utf8' }).trim()
if (existingTag) fail(`Tag v${next} already exists.`)

if (!skipChecks) {
  console.log('\nRunning the full verification suite before tagging...\n')
  run('npm', ['run', 'verify'])
}

const today = new Date().toISOString().slice(0, 10)
const changelog = readFileSync('CHANGELOG.md', 'utf8')
const unreleasedHeading = '## [Unreleased]'
const headingIndex = changelog.indexOf(unreleasedHeading)
if (headingIndex === -1) fail('CHANGELOG.md is missing the "## [Unreleased]" section.')

const afterHeading = changelog.slice(headingIndex + unreleasedHeading.length)
const nextHeading = /\n## \[/.exec(afterHeading)
const unreleasedBody = (
  nextHeading ? afterHeading.slice(0, nextHeading.index) : afterHeading
).trim()
if (!unreleasedBody) fail('The "## [Unreleased]" section is empty. Add release notes first.')

const remainder = nextHeading ? afterHeading.slice(nextHeading.index) : ''
const newVersionSection = `${unreleasedHeading}\n\n## [${next}] - ${today}\n\n${unreleasedBody}\n`
let updatedChangelog =
  changelog.slice(0, headingIndex) + newVersionSection + remainder.replace(/^\n+/, '\n')

const repositoryUrl = (packageJson.repository?.url ?? '')
  .replace(/^git\+/, '')
  .replace(/\.git$/, '')
if (repositoryUrl) {
  updatedChangelog = updatedChangelog
    .replace(/^\[Unreleased\]: .*$/m, '')
    .replace(new RegExp(`^\\[${next.replace(/\./g, '\\.')}\\]: .*$`, 'm'), '')
    .trimEnd()
    .concat(
      `\n\n[Unreleased]: ${repositoryUrl}/compare/v${next}...HEAD\n[${next}]: ${repositoryUrl}/releases/tag/v${next}\n`
    )
  updatedChangelog = updatedChangelog.replace(/\n{3,}/g, '\n\n')
}

packageJson.version = next
writeFileSync('package.json', `${JSON.stringify(packageJson, null, 2)}\n`)

if (existsSync('package-lock.json')) {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
  lock.version = next
  if (lock.packages?.['']) lock.packages[''].version = next
  writeFileSync('package-lock.json', `${JSON.stringify(lock, null, 2)}\n`)
}

writeFileSync('CHANGELOG.md', updatedChangelog)

// Keep generated release metadata stable for `npm run format:check` in CI.
run('npx', ['prettier', '--write', 'package.json', 'CHANGELOG.md'])

run('git', ['add', 'package.json', 'package-lock.json', 'CHANGELOG.md'])
run('git', ['commit', '-m', `chore(release): v${next}`])
run('git', ['tag', '-a', `v${next}`, '-m', `SAVR v${next}`])
console.log(`\nReleased v${next}.`)

if (!noPush) {
  try {
    run('git', ['push', 'origin', 'HEAD'])
    run('git', ['push', 'origin', `v${next}`])
    console.log(`Pushed the release commit and tag v${next}.`)
  } catch {
    console.error(
      `The release commit and tag were created, but pushing failed. Push them manually:\n  git push origin HEAD\n  git push origin v${next}`
    )
    process.exit(1)
  }
}
