import { isHexId } from './encoding'
import { SavrError } from './errors'
import type { Bytes, ObjectInfo } from './types'

export interface VaultStore {
  readRoot: () => Promise<string | null>
  writeRoot: (contents: string) => Promise<void>
  readObject: (id: string) => Promise<Bytes | null>
  writeObject: (id: string, bytes: Bytes) => Promise<void>
  hasObject: (id: string) => Promise<boolean>
  listObjects: () => Promise<ObjectInfo[]>
  deleteObject: (id: string) => Promise<void>
  isDirectoryEmpty: () => Promise<boolean>
}

export class MemoryVaultStore implements VaultStore {
  private root: string | null
  private readonly objects = new Map<string, Bytes>()

  constructor(root: string | null = null) {
    this.root = root
  }

  async readRoot(): Promise<string | null> {
    return this.root
  }

  async writeRoot(contents: string): Promise<void> {
    this.root = contents
  }

  async readObject(id: string): Promise<Bytes | null> {
    const bytes = this.objects.get(id)
    return bytes ? bytes.slice() : null
  }

  async writeObject(id: string, bytes: Bytes): Promise<void> {
    if (!isHexId(id)) throw new SavrError('invalid_vault', 'Object ID is invalid.')
    this.objects.set(id, bytes.slice())
  }

  async hasObject(id: string): Promise<boolean> {
    return this.objects.has(id)
  }

  async listObjects(): Promise<ObjectInfo[]> {
    return [...this.objects.entries()]
      .map(([id, bytes]) => ({ id, size: bytes.length }))
      .sort((left, right) => (left.id < right.id ? -1 : 1))
  }

  async deleteObject(id: string): Promise<void> {
    this.objects.delete(id)
  }

  async isDirectoryEmpty(): Promise<boolean> {
    return this.root === null && this.objects.size === 0
  }
}
