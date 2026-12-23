import { describe, expect, it } from 'vitest'
import { SavrError } from '@/lib/errors'
import {
  ancestorDirectories,
  baseName,
  isPathInside,
  isSafeRelativePath,
  normalizeRelativePath,
  parentPath,
  sanitizeFileName
} from '@/lib/paths'

describe('vault paths', () => {
  it('normalizes clean relative paths and rejects unsafe input', () => {
    expect(normalizeRelativePath('Photos//2025/a.jpg')).toBe('Photos/2025/a.jpg')
    expect(normalizeRelativePath('/Photos/a.jpg/')).toBe('Photos/a.jpg')
    expect(isSafeRelativePath('Photos/a.jpg')).toBe(true)
    expect(isSafeRelativePath('/absolute')).toBe(false)
    for (const candidate of ['', '../escape', 'a/../../b', 'a\\b', 'C:/drive', '.']) {
      expect(() => normalizeRelativePath(candidate)).toThrowError(SavrError)
    }
  })

  it('derives parents, names, and ancestors', () => {
    expect(parentPath('Photos/2025/a.jpg')).toBe('Photos/2025')
    expect(parentPath('a.jpg')).toBe('')
    expect(baseName('Photos/2025/a.jpg')).toBe('a.jpg')
    expect(ancestorDirectories('Photos/2025/a.jpg')).toEqual(['Photos', 'Photos/2025'])
    expect(isPathInside('Photos/2025/a.jpg', 'Photos')).toBe(true)
    expect(isPathInside('Photos/2025/a.jpg', 'Photo')).toBe(false)
  })

  it('sanitizes download and archive file names', () => {
    expect(sanitizeFileName('My <snapshot>: 2026?', 'snapshot')).toBe('My snapshot 2026')
    expect(sanitizeFileName('...', 'snapshot')).toBe('snapshot')
  })
})
