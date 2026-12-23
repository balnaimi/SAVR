import { SavrError } from './errors'
import type { RestoreDestination, WritableFile, Bytes } from './types'

function segments(path: string): string[] {
  return path.split('/').filter(Boolean)
}

class FileSystemRestoreDestination implements RestoreDestination {
  private readonly root: FileSystemDirectoryHandle

  constructor(root: FileSystemDirectoryHandle) {
    this.root = root
  }

  private async resolveParent(
    path: string,
    create: boolean
  ): Promise<{ directory: FileSystemDirectoryHandle; name: string }> {
    const parts = segments(path)
    const name = parts.pop()
    if (!name) throw new SavrError('path_unsafe', 'A restore path is empty.')
    let directory = this.root
    for (const part of parts) {
      directory = await directory.getDirectoryHandle(part, { create })
    }
    return { directory, name }
  }

  async ensureDirectory(path: string): Promise<void> {
    let directory = this.root
    for (const part of segments(path)) {
      directory = await directory.getDirectoryHandle(part, { create: true })
    }
  }

  async fileExists(path: string): Promise<boolean> {
    try {
      const { directory, name } = await this.resolveParent(path, false)
      await directory.getFileHandle(name)
      return true
    } catch (error) {
      if (
        error instanceof DOMException &&
        (error.name === 'NotFoundError' || error.name === 'TypeMismatchError')
      ) {
        return false
      }
      throw error
    }
  }

  async createFile(path: string): Promise<WritableFile> {
    const { directory, name } = await this.resolveParent(path, true)
    const handle = await directory.getFileHandle(name, { create: true })
    const writable = await handle.createWritable({ keepExistingData: false })
    return {
      write: async (bytes: Bytes) => {
        await writable.write(bytes)
      },
      close: async () => {
        await writable.close()
      },
      abort: async () => {
        await writable.abort()
      }
    }
  }
}

export function createFileSystemRestoreDestination(
  directory: FileSystemDirectoryHandle
): RestoreDestination {
  return new FileSystemRestoreDestination(directory)
}
