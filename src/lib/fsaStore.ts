import { isHexId } from './encoding'
import { SavrError } from './errors'
import type { VaultStore } from './store'
import { OBJECT_SUFFIX, OBJECTS_DIR, ROOT_FILE, type Bytes, type ObjectInfo } from './types'

function isNotFound(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'NotFoundError') ||
    (typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { name?: unknown }).name === 'NotFoundError')
  )
}

function isTypeMismatch(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'TypeMismatchError') ||
    (typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { name?: unknown }).name === 'TypeMismatchError')
  )
}

function objectDirectoryName(id: string): string {
  return id.slice(0, 2)
}

function objectFileName(id: string): string {
  return `${id}${OBJECT_SUFFIX}`
}

/**
 * A vault backed by a File System Access directory handle. The same adapter works for a folder
 * chosen by the user and for the Origin Private File System.
 */
export class FsaVaultStore implements VaultStore {
  private readonly directory: FileSystemDirectoryHandle

  constructor(directory: FileSystemDirectoryHandle) {
    this.directory = directory
  }

  async readRoot(): Promise<string | null> {
    try {
      const handle = await this.directory.getFileHandle(ROOT_FILE)
      return await (await handle.getFile()).text()
    } catch (error) {
      if (isNotFound(error)) return null
      throw error
    }
  }

  async writeRoot(contents: string): Promise<void> {
    const handle = await this.directory.getFileHandle(ROOT_FILE, { create: true })
    const writable = await handle.createWritable()
    try {
      await writable.write(contents)
      await writable.close()
    } catch (error) {
      try {
        await writable.abort()
      } catch {
        // Best effort cleanup only.
      }
      throw error
    }
  }

  async readObject(id: string): Promise<Bytes | null> {
    try {
      const objects = await this.directory.getDirectoryHandle(OBJECTS_DIR)
      const directory = await objects.getDirectoryHandle(objectDirectoryName(id))
      const handle = await directory.getFileHandle(objectFileName(id))
      return new Uint8Array(await (await handle.getFile()).arrayBuffer())
    } catch (error) {
      if (isNotFound(error)) return null
      throw error
    }
  }

  async writeObject(id: string, bytes: Bytes): Promise<void> {
    if (!isHexId(id)) throw new SavrError('invalid_vault', 'Object ID is invalid.')
    const objects = await this.directory.getDirectoryHandle(OBJECTS_DIR, { create: true })
    const directory = await objects.getDirectoryHandle(objectDirectoryName(id), { create: true })
    const handle = await directory.getFileHandle(objectFileName(id), { create: true })
    const writable = await handle.createWritable()
    try {
      await writable.write(bytes)
      await writable.close()
    } catch (error) {
      try {
        await writable.abort()
      } catch {
        // Best effort cleanup only.
      }
      throw error
    }
  }

  async hasObject(id: string): Promise<boolean> {
    try {
      const objects = await this.directory.getDirectoryHandle(OBJECTS_DIR)
      const directory = await objects.getDirectoryHandle(objectDirectoryName(id))
      await directory.getFileHandle(objectFileName(id))
      return true
    } catch (error) {
      if (isNotFound(error)) return false
      throw error
    }
  }

  async listObjects(): Promise<ObjectInfo[]> {
    let objects: FileSystemDirectoryHandle
    try {
      objects = await this.directory.getDirectoryHandle(OBJECTS_DIR)
    } catch (error) {
      if (isNotFound(error)) return []
      throw error
    }
    const output: ObjectInfo[] = []
    for await (const [prefix, prefixHandle] of objects.entries()) {
      if (prefixHandle.kind !== 'directory') continue
      for await (const [name, fileHandle] of prefixHandle.entries()) {
        if (fileHandle.kind !== 'file' || !name.endsWith(OBJECT_SUFFIX)) continue
        const id = name.slice(0, -OBJECT_SUFFIX.length)
        if (!isHexId(id) || id.slice(0, 2) !== prefix) continue
        try {
          const file = await fileHandle.getFile()
          output.push({ id, size: file.size })
        } catch (error) {
          if (!isNotFound(error)) throw error
        }
      }
    }
    return output.sort((left, right) => (left.id < right.id ? -1 : 1))
  }

  async deleteObject(id: string): Promise<void> {
    try {
      const objects = await this.directory.getDirectoryHandle(OBJECTS_DIR)
      const directory = await objects.getDirectoryHandle(objectDirectoryName(id))
      await directory.removeEntry(objectFileName(id))
    } catch (error) {
      if (isNotFound(error)) return
      throw error
    }
  }

  async isDirectoryEmpty(): Promise<boolean> {
    try {
      for await (const _entry of this.directory.values()) return false
      return true
    } catch (error) {
      if (isNotFound(error)) return true
      throw error
    }
  }
}

export function isFileSystemNotFound(error: unknown): boolean {
  return isNotFound(error) || isTypeMismatch(error)
}
