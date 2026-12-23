import { describe, expect, it } from 'vitest'
import { buildTree, collectFiles, findNode } from '@/lib/tree'
import type { VaultManifest } from '@/lib/types'

const manifest: VaultManifest = {
  version: 1,
  files: [
    {
      path: 'Photos/2025/a.jpg',
      size: 3,
      mtimeMs: 100,
      chunks: [{ id: 'a'.repeat(64), size: 3 }]
    },
    {
      path: 'Photos/2025/b.jpg',
      size: 1,
      mtimeMs: 100,
      chunks: [{ id: 'b'.repeat(64), size: 1 }]
    },
    {
      path: 'Notes/today.md',
      size: 2,
      mtimeMs: 50,
      chunks: [{ id: 'c'.repeat(64), size: 2 }]
    }
  ],
  directories: ['Photos', 'Photos/2025', 'Notes', 'Empty']
}

describe('snapshot tree', () => {
  it('builds folders, keeps empty folders, and sorts directories first', () => {
    const tree = buildTree(manifest)
    expect(tree.children.map((node) => node.name)).toEqual(['Empty', 'Notes', 'Photos'])
    const photos = findNode(tree, 'Photos')
    expect(photos?.children.map((node) => node.name)).toEqual(['2025'])
    expect(collectFiles(photos!).map((file) => file.path)).toEqual([
      'Photos/2025/a.jpg',
      'Photos/2025/b.jpg'
    ])
    expect(findNode(tree, 'Empty')?.children).toEqual([])
    expect(findNode(tree, '')).toBe(tree)
  })

  it('can find an individual file', () => {
    const tree = buildTree(manifest)
    const node = findNode(tree, 'Notes/today.md')
    expect(node?.type).toBe('file')
    expect(node?.size).toBe(2)
  })

  it('adds implicit directories when a manifest omits parent entries', () => {
    const tree = buildTree({
      version: 1,
      files: [manifest.files[0]!],
      directories: []
    })
    expect(tree.children[0]?.name).toBe('Photos')
    expect(findNode(tree, 'Photos/2025')?.children).toHaveLength(1)
  })
})
