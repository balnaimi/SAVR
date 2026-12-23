import type { BackupFilePlan, BackupPlan, Bytes } from '@/lib/types'

export const TEST_KDF_ITERATIONS = 10_000
export const TEST_PASSWORD = 'correct horse battery staple'

export function randomBytes(size: number, seed = 1): Bytes {
  const output = new Uint8Array(size)
  let state = seed >>> 0
  for (let index = 0; index < size; index += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    output[index] = state >>> 24
  }
  return output
}

export function bytesFile(
  path: string,
  data: ByteArrayLike,
  options: {
    mtimeMs?: number
    checkUnchanged?: () => Promise<boolean>
  } = {}
): BackupFilePlan {
  const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(0)
  return {
    path,
    size: bytes.length,
    mtimeMs: options.mtimeMs ?? 1_700_000_000_000,
    read: async (start, end) => bytes.slice(start, end),
    ...(options.checkUnchanged ? { checkUnchanged: options.checkUnchanged } : {})
  }
}

type ByteArrayLike = Bytes | Uint8Array

export function textFile(
  path: string,
  text: string,
  options: { mtimeMs?: number; checkUnchanged?: () => Promise<boolean> } = {}
): BackupFilePlan {
  return bytesFile(path, new TextEncoder().encode(text), options)
}

export function backupPlan(
  roots: string[],
  files: BackupFilePlan[],
  directories?: string[]
): BackupPlan {
  return { roots, files, directories: directories ?? roots }
}
