import { requestReadWritePermission } from './browser'
import { FsaVaultStore, isFileSystemNotFound } from './fsaStore'
import { SavrError } from './errors'
import type { SavedVaultLocation } from './types'

export const BROWSER_VAULT_DIRECTORY = 'savr-browser-vault'

const DB_NAME = 'savr-local'
const DB_VERSION = 1
const STORE_NAME = 'state'
const LAST_VAULT_KEY = 'last-vault'

export type VaultLocation =
  { kind: 'folder'; handle: FileSystemDirectoryHandle } | { kind: 'browser' }

export type VaultTarget = VaultLocation & { label?: string }

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new SavrError('unsupported_feature', 'Browser storage is not available.'))
      return
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME)
      }
    }
    request.onerror = () => reject(request.error ?? new Error('Could not open local storage.'))
    request.onsuccess = () => resolve(request.result)
  })
}

export async function saveLastVaultLocation(location: VaultLocation): Promise<void> {
  try {
    const database = await openDatabase()
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      const record: SavedVaultLocation =
        location.kind === 'folder'
          ? { kind: 'folder', handle: location.handle, savedAt: Date.now() }
          : { kind: 'browser', savedAt: Date.now() }
      transaction.objectStore(STORE_NAME).put(record, LAST_VAULT_KEY)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('Could not save location.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('Could not save location.'))
    })
    database.close()
  } catch {
    // Remembering the location is a convenience, never a requirement.
  }
}

async function readSavedLocation(): Promise<SavedVaultLocation | null> {
  try {
    const database = await openDatabase()
    const result = await new Promise<SavedVaultLocation | null>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly')
      const request = transaction.objectStore(STORE_NAME).get(LAST_VAULT_KEY)
      request.onsuccess = () => resolve((request.result as SavedVaultLocation | undefined) ?? null)
      request.onerror = () => reject(request.error ?? new Error('Could not read location.'))
    })
    database.close()
    return result
  } catch {
    return null
  }
}

export async function clearSavedVaultLocation(): Promise<void> {
  try {
    const database = await openDatabase()
    await new Promise<void>((resolve) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).delete(LAST_VAULT_KEY)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => resolve()
      transaction.onabort = () => resolve()
    })
    database.close()
  } catch {
    // Best effort.
  }
}

async function getBrowserVaultDirectory(
  create: boolean
): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null
  try {
    const root = await navigator.storage.getDirectory()
    return await root.getDirectoryHandle(BROWSER_VAULT_DIRECTORY, { create })
  } catch (error) {
    if (isFileSystemNotFound(error)) return null
    throw error
  }
}

export async function getBrowserVaultStore(
  options: { create?: boolean } = {}
): Promise<FsaVaultStore | null> {
  const directory = await getBrowserVaultDirectory(options.create ?? false)
  return directory ? new FsaVaultStore(directory) : null
}

export async function browserVaultExists(): Promise<boolean> {
  const store = await getBrowserVaultStore()
  if (!store) return false
  try {
    return (await store.readRoot()) !== null
  } catch {
    return false
  }
}

export async function removeBrowserVault(): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
    throw new SavrError('browser_storage_unavailable', 'Browser storage is unavailable.')
  }
  const root = await navigator.storage.getDirectory()
  try {
    await root.removeEntry(BROWSER_VAULT_DIRECTORY, { recursive: true })
  } catch (error) {
    if (!isFileSystemNotFound(error)) throw error
  }
}

export async function storeForLocation(location: VaultLocation): Promise<FsaVaultStore> {
  if (location.kind === 'folder') {
    const granted = await requestReadWritePermission(location.handle)
    if (!granted) {
      throw new SavrError('vault_not_saved', 'Permission to use this folder was not granted.')
    }
    return new FsaVaultStore(location.handle)
  }
  const store = await getBrowserVaultStore({ create: false })
  if (!store) throw new SavrError('not_a_vault', 'No browser vault was found.')
  return store
}

export async function loadLastVaultLocation(): Promise<VaultLocation | null> {
  const saved = await readSavedLocation()
  if (!saved) return null
  try {
    if (saved.kind === 'browser') {
      const store = await getBrowserVaultStore({ create: false })
      if (!store) return null
      return (await store.readRoot()) !== null ? { kind: 'browser' } : null
    }
    if (!saved.handle) return null
    if ((await saved.handle.queryPermission({ mode: 'readwrite' })) !== 'granted') return null
    const store = new FsaVaultStore(saved.handle)
    return (await store.readRoot()) !== null ? { kind: 'folder', handle: saved.handle } : null
  } catch {
    return null
  }
}

export function locationLabel(location: VaultLocation): string {
  return location.kind === 'folder' ? location.handle.name : BROWSER_VAULT_DIRECTORY
}
