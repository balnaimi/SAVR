import { describe, expect, it } from 'vitest'
import { selectDrillFiles, selectDrillSample } from '../src/main/restore/drill'
import type { SnapshotNode } from '../src/shared/types'

function node(
  path: string,
  options: { size?: number; type?: SnapshotNode['type'] } = {}
): SnapshotNode {
  return {
    name: path.split('/').pop() ?? '',
    path,
    type: options.type ?? 'file',
    size: options.size ?? 1,
    mtime: ''
  }
}

describe('selectDrillFiles', () => {
  it('selects only regular absolute files and respects every limit', () => {
    const nodes = [
      node('/photos/a.jpg', { size: 40 }),
      node('/photos/b.jpg', { size: 40 }),
      node('/photos/c.jpg', { size: 40 }),
      node('/photos/d.jpg', { size: 40 }),
      node('/photos/empty.jpg', { size: 0 }),
      node('/photos/dir', { type: 'dir' }),
      node('/photos/link', { type: 'symlink' }),
      node('relative.jpg'),
      node('/../escape.jpg'),
      node('/photos/huge.bin', { size: 1000 })
    ]
    const selection = selectDrillFiles(nodes, {
      seed: 'audit',
      maxFiles: 3,
      maxFileBytes: 100,
      maxTotalBytes: 200
    })
    expect(selection.files).toHaveLength(3)
    expect(selection.bytes).toBe(120)
    for (const file of selection.files) {
      expect(file.path.startsWith('/')).toBe(true)
      expect(file.path).not.toContain('..')
      expect(file.size).toBe(40)
    }
  })

  it('stops adding files when the total byte budget would be exceeded', () => {
    const nodes = Array.from({ length: 5 }, (_, index) => node(`/files/${index}.bin`, { size: 40 }))
    const selection = selectDrillFiles(nodes, {
      seed: 'budget',
      maxFiles: 3,
      maxFileBytes: 100,
      maxTotalBytes: 100
    })
    expect(selection.files.length).toBeLessThanOrEqual(3)
    expect(selection.bytes).toBeLessThanOrEqual(100)
    expect(selection.files.length).toBeGreaterThan(0)
  })

  it('is deterministic for the same seed and node order', () => {
    const nodes = [
      node('/a.txt', { size: 2 }),
      node('/b.txt', { size: 2 }),
      node('/c.txt', { size: 2 }),
      node('/d.txt', { size: 2 })
    ]
    const first = selectDrillFiles(nodes, { seed: 'same', maxFiles: 2 })
    const second = selectDrillFiles([...nodes].reverse(), { seed: 'same', maxFiles: 2 })
    expect(second).toEqual(first)
  })

  it('prefers files with content, but still tests an empty-only snapshot', () => {
    const mixed = selectDrillFiles(
      [node('/empty.txt', { size: 0 }), node('/data.txt', { size: 10 })],
      { seed: 'mixed' }
    )
    expect(mixed.files).toEqual([{ path: '/data.txt', size: 10 }])

    const empty = selectDrillFiles([node('/empty.txt', { size: 0 })], { seed: 'only-empty' })
    expect(empty.files).toEqual([{ path: '/empty.txt', size: 0 }])
  })

  it('returns an empty sample when no file fits', () => {
    const selection = selectDrillFiles([node('/huge.bin', { size: 500 })], {
      seed: 'none',
      maxFileBytes: 100
    })
    expect(selection).toEqual({ files: [], bytes: 0 })
  })
})

describe('selectDrillSample', () => {
  it('uses one backup root as the restore base instead of replaying root-owned ancestors', () => {
    const nodes = [
      node('/var', { type: 'dir' }),
      node('/var/mnt', { type: 'dir' }),
      node('/var/mnt/data', { type: 'dir' }),
      node('/var/mnt/data/a.txt', { size: 3 }),
      node('/home', { type: 'dir' }),
      node('/home/u', { type: 'dir' }),
      node('/home/u/b.txt', { size: 4 })
    ]
    const sample = selectDrillSample(nodes, ['/var/mnt/data/', '/home/u'], { seed: 'base' })
    expect(sample?.base).toBe('/var/mnt/data')
    expect(sample?.files).toEqual([{ path: '/var/mnt/data/a.txt', size: 3 }])
  })

  it('handles a snapshot whose root is one file', () => {
    const nodes = [
      node('/home', { type: 'dir' }),
      node('/home/u', { type: 'dir' }),
      node('/home/u/one.txt', { size: 5 })
    ]
    const sample = selectDrillSample(nodes, ['/home/u/one.txt'], { seed: 'base' })
    expect(sample?.base).toBe('/home/u')
    expect(sample?.files).toEqual([{ path: '/home/u/one.txt', size: 5 }])
  })

  it('skips a root without files and uses the next one', () => {
    const nodes = [
      node('/empty', { type: 'dir' }),
      node('/data', { type: 'dir' }),
      node('/data/a.txt', { size: 8 })
    ]
    const sample = selectDrillSample(nodes, ['/empty', '/data'], { seed: 'base' })
    expect(sample?.base).toBe('/data')
    expect(sample?.files).toHaveLength(1)
  })

  it('returns null when no root has a usable file', () => {
    const nodes = [node('/empty', { type: 'dir' })]
    expect(selectDrillSample(nodes, ['/empty'], { seed: 'base' })).toBeNull()
  })
})
