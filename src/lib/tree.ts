import { isSafeRelativePath } from './paths'
import type { ManifestFile, VaultManifest } from './types'

export interface TreeNode {
  name: string
  path: string
  type: 'file' | 'dir'
  size: number
  mtimeMs: number
  file: ManifestFile | null
  children: TreeNode[]
}

function emptyDirectoryNode(path: string, name: string): TreeNode {
  return { name, path, type: 'dir', size: 0, mtimeMs: 0, file: null, children: [] }
}

export function buildTree(manifest: VaultManifest): TreeNode {
  const root: TreeNode = emptyDirectoryNode('', '')
  const directories = new Map<string, TreeNode>([['', root]])

  const ensureDirectory = (path: string): TreeNode => {
    if (path === '') return root
    if (!isSafeRelativePath(path)) throw new Error(`Unsafe directory path: ${path}`)
    const existing = directories.get(path)
    if (existing) return existing
    const segments = path.split('/')
    const name = segments[segments.length - 1] ?? path
    const parent = ensureDirectory(segments.slice(0, -1).join('/'))
    const node = emptyDirectoryNode(path, name)
    directories.set(path, node)
    parent.children.push(node)
    return node
  }

  for (const directory of manifest.directories) ensureDirectory(directory)
  for (const file of manifest.files) {
    if (!isSafeRelativePath(file.path)) throw new Error(`Unsafe file path: ${file.path}`)
    const segments = file.path.split('/')
    const name = segments[segments.length - 1] ?? file.path
    const parent = ensureDirectory(segments.slice(0, -1).join('/'))
    parent.children.push({
      name,
      path: file.path,
      type: 'file',
      size: file.size,
      mtimeMs: file.mtimeMs,
      file,
      children: []
    })
  }

  const sortNode = (node: TreeNode): void => {
    node.children.sort((left, right) => {
      if (left.type !== right.type) return left.type === 'dir' ? -1 : 1
      const leftName = left.name.toLocaleLowerCase('en')
      const rightName = right.name.toLocaleLowerCase('en')
      if (leftName < rightName) return -1
      if (leftName > rightName) return 1
      return left.name < right.name ? -1 : left.name > right.name ? 1 : 0
    })
    for (const child of node.children) {
      if (child.type === 'dir') sortNode(child)
    }
  }
  sortNode(root)
  return root
}

export function collectFiles(node: TreeNode): ManifestFile[] {
  if (node.type === 'file') return node.file ? [node.file] : []
  return node.children.flatMap(collectFiles)
}

export function findNode(root: TreeNode, path: string): TreeNode | null {
  if (path === '') return root
  const segments = path.split('/')
  let current: TreeNode | undefined = root
  for (const segment of segments) {
    if (!current) return null
    current = current.children.find((child) => child.name === segment)
  }
  return current ?? null
}
