import { describe, expect, it } from 'vitest'
import { compileExcluder, parsePatterns } from '@/lib/exclusions'

describe('exclusion patterns', () => {
  it('parses comma and newline separated patterns, ignoring comments', () => {
    expect(parsePatterns('node_modules\n*.tmp, .cache\n# comment\nnode_modules')).toEqual([
      'node_modules',
      '*.tmp',
      '.cache'
    ])
  })

  it('matches bare names anywhere and slash patterns against the path', () => {
    const excluded = compileExcluder(['node_modules', '*.log', 'Photos/private/**'])
    expect(excluded('project/node_modules/pkg/index.js', 'node_modules')).toBe(true)
    expect(excluded('project/app.log', 'app.log')).toBe(true)
    expect(excluded('Photos/private/a.jpg', 'a.jpg')).toBe(true)
    expect(excluded('Photos/private/deep/a.jpg', 'a.jpg')).toBe(true)
    expect(excluded('Photos/public/a.jpg', 'a.jpg')).toBe(false)
    expect(excluded('project/app.txt', 'app.txt')).toBe(false)
  })

  it('handles empty input', () => {
    const excluded = compileExcluder([])
    expect(excluded('anything', 'anything')).toBe(false)
  })
})
