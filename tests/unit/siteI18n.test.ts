import { describe, expect, it } from 'vitest'
import ar from '../../site/src/i18n/ar'
import en from '../../site/src/i18n/en'

type Tree = { [key: string]: string | Tree }

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out[path] = value
    else Object.assign(out, flatten(value, path))
  }
  return out
}

const enKeys = flatten(en as unknown as Tree)
const arKeys = flatten(ar as unknown as Tree)

describe('website locales', () => {
  it('define the same keys', () => {
    expect(Object.keys(arKeys).sort()).toEqual(Object.keys(enKeys).sort())
  })

  it('use matching placeholders', () => {
    const placeholders = (value: string): string[] =>
      [...value.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort()
    for (const key of Object.keys(enKeys)) {
      expect(placeholders(arKeys[key] ?? '')).toEqual(placeholders(enKeys[key] ?? ''))
    }
  })
})
