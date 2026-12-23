import { app, safeStorage } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import { getDataDir } from '../paths'
import { readMirrorVault, writeMirrorVault } from '../store'

interface Vault {
  /** repository id -> base64 of the OS-encrypted password */
  passwords: Record<string, string>
}

function vaultPath(): string {
  return path.join(getDataDir(), 'credentials.json')
}

export function isEncryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

async function readVault(): Promise<Vault> {
  try {
    const raw = await fs.readFile(vaultPath(), 'utf8')
    const parsed = JSON.parse(raw) as Partial<Vault> & { password?: string | null }
    if (parsed.passwords && typeof parsed.passwords === 'object') {
      return { passwords: { ...parsed.passwords } }
    }
    // A vault written by an older build held exactly one password.
    if (typeof parsed.password === 'string') return { passwords: { default: parsed.password } }
    return { passwords: {} }
  } catch {
    return { passwords: {} }
  }
}

async function writeVault(vault: Vault): Promise<void> {
  const target = vaultPath()
  const tmp = `${target}.tmp`
  await fs.writeFile(tmp, JSON.stringify(vault), { encoding: 'utf8', mode: 0o600 })
  await fs.chmod(tmp, 0o600).catch(() => undefined)
  await fs.rename(tmp, target)
}

/**
 * Store one repository's password encrypted with the OS keyring (GNOME Keyring / KWallet via
 * Electron safeStorage). The plaintext password is never written to disk by this app.
 */
export async function savePassword(password: string, repositoryId = 'default'): Promise<boolean> {
  if (!isEncryptionAvailable()) return false
  const vault = await readVault()
  vault.passwords[repositoryId] = safeStorage.encryptString(password).toString('base64')
  await writeVault(vault)
  return true
}

export async function loadPassword(repositoryId = 'default'): Promise<string | null> {
  const vault = await readVault()
  const encrypted = vault.passwords[repositoryId]
  if (!encrypted || !isEncryptionAvailable()) return null
  try {
    return safeStorage.decryptString(Buffer.from(encrypted, 'base64'))
  } catch {
    return null
  }
}

export async function clearPassword(repositoryId = 'default'): Promise<void> {
  const vault = await readVault()
  delete vault.passwords[repositoryId]
  await writeVault(vault)
}

// ---------------------------------------------------------------------------
// Headless fallback
// ---------------------------------------------------------------------------

/**
 * A systemd timer runs without an unlocked keyring, so `safeStorage` cannot decrypt the
 * password there. For that case the password may live in a `0600` file inside the app data
 * directory, which the scheduler can read and a user session cannot expose to other users.
 */
export function passwordFilePath(repositoryId = 'default'): string {
  return path.join(getDataDir(), `password-${sanitizeId(repositoryId)}`)
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
}

export async function savePasswordFile(password: string, repositoryId = 'default'): Promise<void> {
  const target = passwordFilePath(repositoryId)
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, password, { encoding: 'utf8', mode: 0o600 })
  await fs.chmod(target, 0o600).catch(() => undefined)
}

export async function clearPasswordFile(repositoryId = 'default'): Promise<void> {
  await fs.rm(passwordFilePath(repositoryId), { force: true }).catch(() => undefined)
}

export async function hasPasswordFile(repositoryId = 'default'): Promise<boolean> {
  try {
    await fs.access(passwordFilePath(repositoryId))
    return true
  } catch {
    return false
  }
}

/**
 * Read the repository password the way a scheduled run must: the keyring first, then the
 * fallback file. Returns null when neither holds a password.
 */
export async function loadPasswordWithFallback(repositoryId = 'default'): Promise<string | null> {
  const fromKeyring = await loadPassword(repositoryId)
  if (fromKeyring) return fromKeyring
  try {
    const raw = await fs.readFile(passwordFilePath(repositoryId), 'utf8')
    const trimmed = raw.replace(/\r?\n$/, '')
    return trimmed.length > 0 ? trimmed : null
  } catch {
    return null
  }
}

/** Same for the mirror repository. */
export function mirrorPasswordFilePath(): string {
  return path.join(getDataDir(), 'mirror-password')
}

export async function saveMirrorPasswordFile(password: string): Promise<void> {
  const target = mirrorPasswordFilePath()
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, password, { encoding: 'utf8', mode: 0o600 })
  await fs.chmod(target, 0o600).catch(() => undefined)
}

export async function clearMirrorPasswordFile(): Promise<void> {
  await fs.rm(mirrorPasswordFilePath(), { force: true }).catch(() => undefined)
}

export async function loadMirrorPasswordWithFallback(): Promise<string | null> {
  const fromKeyring = await loadMirrorPassword()
  if (fromKeyring) return fromKeyring
  try {
    const raw = await fs.readFile(mirrorPasswordFilePath(), 'utf8')
    const trimmed = raw.replace(/\r?\n$/, '')
    return trimmed.length > 0 ? trimmed : null
  } catch {
    return null
  }
}

export type PasswordStorage = 'keyring' | 'file' | 'none'

/** Where the password currently comes from, for the settings screen. */
export async function passwordStorage(repositoryId = 'default'): Promise<PasswordStorage> {
  if (await loadPassword(repositoryId)) return 'keyring'
  if (await hasPasswordFile(repositoryId)) return 'file'
  return 'none'
}

/**
 * Non-secret marker so the UI can tell the user why the password could not be remembered.
 * Returns 'keyring' | 'unavailable'.
 */
export function keyringBackend(): 'keyring' | 'unavailable' {
  return isEncryptionAvailable() ? 'keyring' : 'unavailable'
}

/** The mirror repository keeps a separate password, stored the same way. */
export async function saveMirrorPassword(password: string): Promise<boolean> {
  if (!isEncryptionAvailable()) return false
  const encrypted = safeStorage.encryptString(password).toString('base64')
  await writeMirrorVault(encrypted)
  return true
}

export async function loadMirrorPassword(): Promise<string | null> {
  const encrypted = await readMirrorVault()
  if (!encrypted || !isEncryptionAvailable()) return null
  try {
    return safeStorage.decryptString(Buffer.from(encrypted, 'base64'))
  } catch {
    return null
  }
}

export async function clearMirrorPassword(): Promise<void> {
  await writeMirrorVault(null)
}

export function appName(): string {
  return app.getName()
}
