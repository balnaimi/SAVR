#!/usr/bin/env node
// Verify that the packaged application contains only compiled code and the expected resources.
// This guards against accidentally shipping source trees, local reference checkouts, tests, or
// documentation inside app.asar.
import { listPackage, extractFile } from '@electron/asar'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(process.cwd())
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
const asarPath = join(root, 'release/linux-unpacked/resources/app.asar')
const resources = join(root, 'release/linux-unpacked/resources')

function fail(message) {
  console.error(message)
  process.exit(1)
}

if (!existsSync(asarPath)) fail(`Missing app.asar at ${asarPath}. Run npm run package:linux first.`)

const entries = listPackage(asarPath)
const unexpected = entries.filter(
  (entry) => !(entry === '/package.json' || entry === '/out' || entry.startsWith('/out/'))
)
if (unexpected.length > 0) {
  fail(
    `Unexpected files inside app.asar:\n${unexpected
      .slice(0, 20)
      .map((entry) => `  ${entry}`)
      .join('\n')}`
  )
}

for (const required of ['/package.json', '/out/main/index.js', '/out/preload/index.js']) {
  if (!entries.includes(required)) fail(`app.asar is missing ${required}.`)
}

const packedPackage = JSON.parse(extractFile(asarPath, 'package.json').toString('utf8'))
if (packedPackage.version !== version) {
  fail(`app.asar version ${packedPackage.version} does not match package.json version ${version}.`)
}

const requiredResources = [
  'restic',
  'icon.png',
  'LICENSE',
  'NOTICE',
  'THIRD_PARTY_NOTICES.md',
  'licenses/restic-BSD-2-Clause.txt',
  'licenses/Electron-MIT.txt',
  'licenses/React-MIT.txt',
  'licenses/i18next-MIT.txt'
]
for (const name of requiredResources) {
  if (!existsSync(join(resources, name))) fail(`Missing packaged resource: resources/${name}`)
}

const restic = join(resources, 'restic')
const vendorRestic = join(root, 'vendor/restic')
if (!existsSync(vendorRestic)) fail('Missing vendor/restic. Run npm run prepare:engine first.')
if ((statSync(restic).mode & 0o111) === 0) fail('Packaged restic is not executable.')

const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
if (digest(restic) !== digest(vendorRestic)) {
  fail('Packaged restic does not match vendor/restic.')
}

const appImages = readdirSync(join(root, 'release')).filter(
  (name) => name.startsWith(`savr-${version}-linux-`) && name.endsWith('.AppImage')
)
if (appImages.length !== 1) fail(`Expected one AppImage for ${version}, found ${appImages.length}.`)

console.log(`Package check passed: app.asar, resources, and ${appImages[0]}.`)
