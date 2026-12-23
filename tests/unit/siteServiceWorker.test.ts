import { readFileSync, readdirSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

function filesIn(directory: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) files.push(...filesIn(path))
    else files.push(path)
  }
  return files
}

describe('website service worker migration', () => {
  it('ships a cache-clearing worker for the withdrawn browser preview', () => {
    const worker = readFileSync('site/public/sw.js', 'utf8')
    expect(worker).toContain('caches.delete')
    expect(worker).not.toContain('precacheAndRoute')
    expect(worker).not.toContain("addEventListener('fetch'")
  })

  it('does not register a worker and retires the legacy registration', () => {
    const source = filesIn('site/src')
      .filter((file) => ['.ts', '.tsx'].includes(extname(file)))
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n')
    expect(source).toContain('getRegistrations')
    expect(source).toContain('registration.unregister')
    expect(source).not.toContain('serviceWorker.register')
    expect(source).not.toContain('registerSW')
    expect(readFileSync('site/index.html', 'utf8')).not.toContain('sw.js')
  })
})
