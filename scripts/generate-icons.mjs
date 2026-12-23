#!/usr/bin/env node
import { copyFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const logo = fileURLToPath(new URL('../brand/logo.svg', import.meta.url))
const maskable = fileURLToPath(new URL('../brand/logo-maskable.svg', import.meta.url))
const output = fileURLToPath(new URL('../public/icons', import.meta.url))
const publicDirectory = fileURLToPath(new URL('../public', import.meta.url))

await mkdir(output, { recursive: true })
await copyFile(logo, fileURLToPath(new URL('../public/favicon.svg', import.meta.url)))

const targets = [
  { input: logo, path: `${output}/icon-192.png`, size: 192 },
  { input: logo, path: `${output}/icon-512.png`, size: 512 },
  { input: maskable, path: `${output}/icon-maskable-512.png`, size: 512 },
  { input: maskable, path: `${publicDirectory}/apple-touch-icon.png`, size: 180 }
]

for (const target of targets) {
  await sharp(target.input).resize(target.size, target.size).png().toFile(target.path)
  console.log(`Generated ${target.path}`)
}
