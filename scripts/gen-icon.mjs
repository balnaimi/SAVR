#!/usr/bin/env node
// Build the Linux app icon set from the master SAVR mark.
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const svg = readFileSync(join(root, 'brand', 'logo.svg'))
const sizes = [16, 32, 48, 64, 128, 256, 512, 1024]
const iconDirectory = join(root, 'build', 'icons')

mkdirSync(iconDirectory, { recursive: true })
for (const size of sizes) {
  await sharp(svg)
    .resize(size, size)
    .png()
    .toFile(join(iconDirectory, `${size}x${size}.png`))
}
await sharp(svg)
  .resize(512, 512)
  .png()
  .toFile(join(root, 'build', 'icon.png'))
console.log('Icons generated into build/ from brand/logo.svg')
