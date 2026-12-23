import { describe, expect, it } from 'vitest'
import {
  allowedExtensions,
  categoryOf,
  extensionOf,
  isMetadataFree,
  normalizeExtensions,
  wantsCategory
} from '../src/main/filter/fileTypes'
import { DEFAULT_RULES } from '../src/shared/types'
import type { FilterRules } from '../src/shared/types'

function rules(patch: Partial<FilterRules> = {}): FilterRules {
  return { ...DEFAULT_RULES, ...patch }
}

describe('extensionOf', () => {
  it('lowercases and drops the leading dot', () => {
    expect(extensionOf('/a/b/Photo.JPG')).toBe('jpg')
    expect(extensionOf('/a/b/archive.tar.gz')).toBe('gz')
    expect(extensionOf('/a/b/README')).toBe('')
    expect(extensionOf('.hidden')).toBe('')
  })
})

describe('categoryOf', () => {
  it('maps known extensions to their category', () => {
    expect(categoryOf('/x/a.jpg')).toBe('images')
    expect(categoryOf('/x/a.HEIC')).toBe('images')
    expect(categoryOf('/x/a.mp4')).toBe('videos')
    expect(categoryOf('/x/a.flac')).toBe('audio')
    expect(categoryOf('/x/a.pdf')).toBe('documents')
    expect(categoryOf('/x/a.zip')).toBe('archives')
    expect(categoryOf('/x/a.ts')).toBe('code')
  })

  it('falls back to other for unknown or missing extensions', () => {
    expect(categoryOf('/x/a.bin')).toBe('other')
    expect(categoryOf('/x/LICENSE')).toBe('other')
  })
})

describe('normalizeExtensions', () => {
  it('cleans user input', () => {
    expect(normalizeExtensions([' .JPG ', '*.png', 'raf', 'jpg'])).toEqual(['jpg', 'png', 'raf'])
  })
})

describe('allowedExtensions', () => {
  it('returns null when every file is allowed', () => {
    expect(allowedExtensions(rules({ mode: 'all', extensions: [] }))).toBeNull()
  })

  it('limits mode "all" to the extra extension list when one is given', () => {
    const allowed = allowedExtensions(rules({ mode: 'all', extensions: ['psd'] }))
    expect(allowed?.has('psd')).toBe(true)
    expect(allowed?.has('jpg')).toBe(false)
  })

  it('unions the selected categories with the extra extensions', () => {
    const allowed = allowedExtensions(
      rules({ mode: 'categories', categories: ['images'], extensions: ['psd'] })
    )
    expect(allowed?.has('jpg')).toBe(true)
    expect(allowed?.has('heic')).toBe(true)
    expect(allowed?.has('psd')).toBe(true)
    expect(allowed?.has('mp4')).toBe(false)
  })

  it('does not add an allow-list entry for the "other" category', () => {
    const allowed = allowedExtensions(
      rules({ mode: 'categories', categories: ['other'], extensions: [] })
    )
    expect(allowed?.size).toBe(0)
  })
})

describe('wantsCategory', () => {
  it('matches the selected categories only', () => {
    const value = rules({ mode: 'categories', categories: ['images', 'videos'] })
    expect(wantsCategory(value, 'images')).toBe(true)
    expect(wantsCategory(value, 'audio')).toBe(false)
    expect(wantsCategory(rules({ mode: 'all' }), 'audio')).toBe(true)
  })
})

describe('isMetadataFree', () => {
  it('is true only without size and age filters', () => {
    expect(isMetadataFree(rules())).toBe(true)
    expect(isMetadataFree(rules({ maxFileSize: 10 }))).toBe(false)
    expect(isMetadataFree(rules({ modifiedWithinDays: 3 }))).toBe(false)
  })
})
