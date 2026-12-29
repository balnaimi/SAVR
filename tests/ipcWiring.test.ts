import { mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Wiring test for the IPC layer.
 *
 * The Electron modules are stubbed so `registerIpc` can be called for real and the registered
 * handlers can be invoked with arguments, exactly as the renderer would. This is the layer
 * where a shift in the argument list is invisible to the type system and to every unit test:
 * the language switch used to persist the wrong value because the wrapper consumed the event
 * object and the listeners still expected it.
 */

const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
const invokeHandlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()

const electronStub = {
  app: {
    getVersion: () => '9.9.9',
    getPath: () => tmpdir(),
    getName: () => 'savr',
    isPackaged: false,
    getLocale: () => 'en-US',
    on: () => undefined,
    whenReady: () => Promise.resolve(),
    quit: () => undefined,
    exit: () => undefined
  },
  ipcMain: {
    handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => {
      invokeHandlers.set(channel, listener)
    }
  },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
  shell: {
    openExternal: async () => undefined,
    openPath: async () => '',
    showItemInFolder: () => undefined
  },
  clipboard: { writeText: () => undefined },
  Notification: class {
    static isSupported(): boolean {
      return false
    }
    show(): void {}
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (value: Buffer) => value.toString()
  }
}

vi.mock('electron', () => electronStub)

let dataDir = ''

beforeEach(async () => {
  handlers.clear()
  invokeHandlers.clear()
  dataDir = await mkdtemp(join(tmpdir(), 'savr-ipc-'))
  const { setDataDir } = await import('../src/main/paths')
  setDataDir(dataDir)
})

afterEach(async () => {
  vi.resetModules()
  await rm(dataDir, { recursive: true, force: true }).catch(() => undefined)
})

async function registerIpc(): Promise<void> {
  vi.resetModules()
  const { setDataDir } = await import('../src/main/paths')
  setDataDir(dataDir)
  const ipc = await import('../src/main/ipc')
  ipc.initBackend()
}

/** Call a registered channel the way the renderer does: no event argument for the listener. */
async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const listener = invokeHandlers.get(channel)
  if (!listener) throw new Error(`channel not registered: ${channel}`)
  return (await listener({}, ...args)) as T
}

describe('IPC argument passing', () => {
  it('registers the expected channels', async () => {
    await registerIpc()
    expect(invokeHandlers.has('settings:setLanguage')).toBe(true)
    expect(invokeHandlers.has('settings:setInterfaceMode')).toBe(true)
    expect(invokeHandlers.has('settings:setGeneral')).toBe(true)
    expect(invokeHandlers.has('clipboard:write')).toBe(true)
    expect(invokeHandlers.has('drill:run')).toBe(true)
    expect(invokeHandlers.has('maintenance:state')).toBe(true)
    expect(invokeHandlers.has('maintenance:save')).toBe(true)
    expect(invokeHandlers.has('maintenance:run')).toBe(true)
    expect(invokeHandlers.has('updates:check')).toBe(true)
    expect(invokeHandlers.has('updates:download')).toBe(true)
    expect(invokeHandlers.has('updates:cancel')).toBe(true)
    expect(invokeHandlers.has('updates:install')).toBe(true)
    expect(invokeHandlers.size).toBeGreaterThan(30)
  })

  it('delivers the language argument instead of swallowing it', async () => {
    await registerIpc()

    // Regression: this used to receive `undefined` and fall back to the wrong language, so
    // the English button appeared to do nothing.
    const result = await call<{ ok: boolean }>('settings:setLanguage', 'en')
    expect(result.ok).toBe(true)

    const settings = JSON.parse(await readFile(join(dataDir, 'settings.json'), 'utf8'))
    expect(settings.language).toBe('en')
  })

  it('persists the interface mode', async () => {
    await registerIpc()

    const result = await call<{ ok: boolean }>('settings:setInterfaceMode', 'advanced')
    expect(result.ok).toBe(true)
    expect(JSON.parse(await readFile(join(dataDir, 'settings.json'), 'utf8')).interfaceMode).toBe(
      'advanced'
    )

    await call('settings:setInterfaceMode', 'simple')
    expect(JSON.parse(await readFile(join(dataDir, 'settings.json'), 'utf8')).interfaceMode).toBe(
      'simple'
    )
  })

  it('switches back and forth', async () => {
    await registerIpc()

    await call('settings:setLanguage', 'ar')
    expect(JSON.parse(await readFile(join(dataDir, 'settings.json'), 'utf8')).language).toBe('ar')

    await call('settings:setLanguage', 'en')
    expect(JSON.parse(await readFile(join(dataDir, 'settings.json'), 'utf8')).language).toBe('en')
  })

  it('delivers general settings arguments', async () => {
    await registerIpc()
    const result = await call<{ ok: boolean }>('settings:setGeneral', { historyLimit: 42 })
    expect(result.ok).toBe(true)

    const settings = JSON.parse(await readFile(join(dataDir, 'settings.json'), 'utf8'))
    expect(settings.general.historyLimit).toBe(42)
    // The other defaults survive the merge.
    expect(settings.general.defaultOverwrite).toBe('if-newer')
  })

  it('rejects an unknown language value without throwing', async () => {
    await registerIpc()
    const result = await call<{ ok: boolean }>('settings:setLanguage', undefined)
    expect(result.ok).toBe(true)
    // Anything that is not "ar" is stored as English, never as a broken value.
    const settings = JSON.parse(await readFile(join(dataDir, 'settings.json'), 'utf8'))
    expect(settings.language).toBe('en')
  })

  it('reports a failure as a Result instead of throwing', async () => {
    await registerIpc()
    // No repository is configured in this data directory.
    const result = await call<{ ok: boolean; error?: string }>('repo:stats')
    expect(result.ok).toBe(false)
    expect(result.error).toBe('repositoryNotConfigured')
  })

  it('returns a maintenance state failure when no repository exists', async () => {
    await registerIpc()
    const result = await call<{ ok: boolean; error?: string }>('maintenance:state')
    expect(result.ok).toBe(false)
    expect(result.error).toBe('repositoryNotConfigured')
  })
})
