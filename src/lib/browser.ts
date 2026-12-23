import { isAbortError } from './errors'
import type { Bytes } from './types'

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'
}

export function supportsOpfs(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage !== 'undefined' &&
    typeof navigator.storage.getDirectory === 'function'
  )
}

export function supportsPersistentStorage(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage !== 'undefined' &&
    typeof navigator.storage.persist === 'function'
  )
}

export async function pickDirectory(
  options: { mode?: 'read' | 'readwrite'; id?: string } = {}
): Promise<FileSystemDirectoryHandle | null> {
  if (!supportsDirectoryPicker()) return null
  try {
    return await window.showDirectoryPicker({
      mode: options.mode ?? 'readwrite',
      id: options.id ?? 'savr'
    })
  } catch (error) {
    if (isAbortError(error)) return null
    throw error
  }
}

export async function requestReadWritePermission(
  handle: FileSystemDirectoryHandle
): Promise<boolean> {
  const descriptor = { mode: 'readwrite' as const }
  if (typeof handle.queryPermission !== 'function') return true
  if ((await handle.queryPermission(descriptor)) === 'granted') return true
  if (typeof handle.requestPermission !== 'function') return true
  try {
    return (await handle.requestPermission(descriptor)) === 'granted'
  } catch {
    return false
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (!supportsPersistentStorage()) return false
  try {
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

export async function isPersistentStorage(): Promise<boolean> {
  if (!supportsPersistentStorage()) return false
  try {
    return await navigator.storage.persisted()
  } catch {
    return false
  }
}

export async function getStorageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.storage === 'undefined' ||
    typeof navigator.storage.estimate !== 'function'
  ) {
    return null
  }
  try {
    const estimate = await navigator.storage.estimate()
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 }
  } catch {
    return null
  }
}

export function downloadBytes(bytes: Bytes, filename: string, type: string): void {
  const blob = new Blob([bytes], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function downloadText(text: string, filename: string, type = 'application/json'): void {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
