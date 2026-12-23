import { extname } from 'path'
import type { FileCategory, FilterRules } from '../../shared/types'

// Extension sets per category. Extensions are lowercase and carry no leading dot.
// Files without an extension fall into `other`.
export const CATEGORY_EXTENSIONS: Record<Exclude<FileCategory, 'other'>, string[]> = {
  images: [
    'jpg',
    'jpeg',
    'png',
    'gif',
    'webp',
    'heic',
    'heif',
    'avif',
    'tif',
    'tiff',
    'bmp',
    'svg',
    'ico',
    'jxl',
    'dng',
    'cr2',
    'cr3',
    'nef',
    'arw',
    'raf',
    'orf',
    'rw2',
    'pef',
    'sr2',
    '3fr'
  ],
  videos: [
    'mp4',
    'm4v',
    'mov',
    'mkv',
    'webm',
    'avi',
    'wmv',
    'flv',
    'mpg',
    'mpeg',
    'mts',
    'm2ts',
    '3gp',
    'ogv',
    'vob',
    'rmvb'
  ],
  audio: [
    'mp3',
    'm4a',
    'aac',
    'flac',
    'wav',
    'wave',
    'ogg',
    'oga',
    'opus',
    'wma',
    'aiff',
    'aif',
    'alac',
    'ape',
    'm4b',
    'mid',
    'midi'
  ],
  documents: [
    'pdf',
    'doc',
    'docx',
    'odt',
    'rtf',
    'txt',
    'md',
    'markdown',
    'tex',
    'xls',
    'xlsx',
    'ods',
    'csv',
    'tsv',
    'ppt',
    'pptx',
    'odp',
    'epub',
    'mobi',
    'djvu',
    'pages',
    'numbers',
    'key',
    'json',
    'yaml',
    'yml',
    'toml',
    'ini',
    'log'
  ],
  archives: [
    'zip',
    'tar',
    'gz',
    'tgz',
    'bz2',
    'tbz2',
    'xz',
    'txz',
    'zst',
    '7z',
    'rar',
    'iso',
    'img',
    'dmg',
    'cab',
    'lz4',
    'lzma',
    'z'
  ],
  code: [
    'ts',
    'tsx',
    'js',
    'jsx',
    'mjs',
    'cjs',
    'py',
    'rb',
    'go',
    'rs',
    'java',
    'kt',
    'kts',
    'c',
    'h',
    'cc',
    'cpp',
    'hpp',
    'cs',
    'php',
    'swift',
    'm',
    'mm',
    'scala',
    'sh',
    'bash',
    'zsh',
    'fish',
    'ps1',
    'bat',
    'sql',
    'css',
    'scss',
    'sass',
    'less',
    'html',
    'htm',
    'vue',
    'svelte',
    'lua',
    'pl',
    'r',
    'dart',
    'ex',
    'exs',
    'erl',
    'hs',
    'clj',
    'elm',
    'zig',
    'nim',
    'v',
    'asm',
    'dockerfile',
    'makefile'
  ]
}

/** Every extension claimed by a named category; used to resolve "other files". */
export const CATEGORY_LOOKUP: Set<string> = new Set()

const LOOKUP: Map<string, FileCategory> = new Map()
for (const [category, extensions] of Object.entries(CATEGORY_EXTENSIONS)) {
  for (const extension of extensions) {
    CATEGORY_LOOKUP.add(extension)
    if (!LOOKUP.has(extension)) LOOKUP.set(extension, category as FileCategory)
  }
}

/** Lowercase extension of a path without the leading dot; empty when there is none. */
export function extensionOf(path: string): string {
  const ext = extname(path)
  return ext ? ext.slice(1).toLowerCase() : ''
}

export function categoryOf(path: string): FileCategory {
  return LOOKUP.get(extensionOf(path)) ?? 'other'
}

/** Normalize a user-supplied extension list: lowercase, no dots, no blanks, unique. */
export function normalizeExtensions(values: string[]): string[] {
  const out: string[] = []
  for (const value of values) {
    const cleaned = value
      .trim()
      .replace(/^\*?\.?/, '')
      .toLowerCase()
    if (cleaned && !out.includes(cleaned)) out.push(cleaned)
  }
  return out
}

/** A rule set is extension-only when no per-file metadata filters are active. */
export function isMetadataFree(rules: FilterRules): boolean {
  return (
    rules.maxFileSize === null && rules.minFileSize === null && rules.modifiedWithinDays === null
  )
}

/**
 * Build the extension allow-list implied by a rule set.
 * Returns null when every file is allowed (mode === 'all' without category limits).
 */
export function allowedExtensions(rules: FilterRules): Set<string> | null {
  if (rules.mode === 'all') {
    const allowed = new Set<string>(normalizeExtensions(rules.extensions))
    return allowed.size > 0 ? allowed : null
  }
  const allowed = new Set<string>()
  for (const category of rules.categories) {
    if (category === 'other') continue
    for (const extension of CATEGORY_EXTENSIONS[category]) allowed.add(extension)
  }
  for (const extension of normalizeExtensions(rules.extensions)) allowed.add(extension)
  return allowed
}

export function wantsCategory(rules: FilterRules, category: FileCategory): boolean {
  return rules.mode === 'all' || rules.categories.includes(category)
}
