#!/usr/bin/env node
// fetch-restic.mjs — download the pinned restic release binary and verify its checksum.
//
// The binary is a build input, never committed (see .gitignore). Pinned versions and
// SHA-256 sums live in vendor/versions.json.
//
// Usage:
//   node scripts/fetch-restic.mjs [--arch x64|arm64] [--force] [--out <path>]

import {
  chmodSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync
} from 'fs'
import { createHash } from 'crypto'
import { execFileSync } from 'child_process'
import { dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MANIFEST = join(ROOT, 'vendor', 'versions.json')

function parseArgs(argv) {
  const opt = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--force') opt.force = true
    else if (arg === '--arch') opt.arch = argv[++i]
    else if (arg === '--out') opt.out = argv[++i]
    else {
      console.error(`Unknown option: ${arg}`)
      process.exit(1)
    }
  }
  return opt
}

const opt = parseArgs(process.argv.slice(2))
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
const { version, releaseUrl, assets } = manifest.restic

const arch = opt.arch || process.arch
const asset = assets[arch]
if (!asset) {
  console.error(`No restic asset for arch "${arch}" (known: ${Object.keys(assets).join(', ')})`)
  process.exit(1)
}

const outFile = resolve(opt.out || join(ROOT, 'vendor', 'restic'))

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function verify(file, expected, label) {
  const actual = sha256(file)
  if (actual !== expected) {
    console.error(`Checksum mismatch for ${label}`)
    console.error(`  expected: ${expected}`)
    console.error(`  actual:   ${actual}`)
    rmSync(file, { force: true })
    process.exit(1)
  }
}

// Report the pinned version so a stale binary can never be mistaken for a fresh one.
if (existsSync(outFile) && !opt.force) {
  try {
    const current = execFileSync(outFile, ['version'], { encoding: 'utf8' }).trim()
    if (current.includes(`restic ${version} `)) {
      console.log(`restic ${version} already present at ${outFile} (use --force to re-download)`)
      process.exit(0)
    }
    console.log(`Replacing existing binary: ${current}`)
  } catch {
    console.log('Existing restic binary is unusable; re-downloading.')
  }
}

const url = `${releaseUrl}/${asset.file}`
const archive = `${outFile}.bz2`

mkdirSync(dirname(outFile), { recursive: true })

console.log(`Downloading ${url}`)
const response = await fetch(url, { redirect: 'follow' })
if (!response.ok || !response.body) {
  console.error(`Download failed: HTTP ${response.status} ${response.statusText}`)
  process.exit(1)
}

await pipeline(Readable.fromWeb(response.body), createWriteStream(archive))
verify(archive, asset.sha256, asset.file)

console.log('Extracting')
execFileSync('bunzip2', ['-f', archive], { stdio: 'inherit' })
renameSync(archive.slice(0, -4), outFile)
chmodSync(outFile, 0o755)

const size = (statSync(outFile).size / 1024 / 1024).toFixed(1)
const reported = execFileSync(outFile, ['version'], { encoding: 'utf8' }).trim()
if (!reported.includes(`restic ${version} `)) {
  console.error(`Unexpected version after extraction: ${reported}`)
  process.exit(1)
}

console.log(`restic ${version} ready at ${outFile} (${size} MB)`)
