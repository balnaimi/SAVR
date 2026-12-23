import { spawn, type ChildProcess } from 'child_process'
import { promises as fs } from 'fs'
import { join } from 'path'
import type { MountState } from '../../shared/types'
import { getDataDir, getLogDir, getCacheDir } from '../paths'
import { resticPath } from '../restic/binary'
import { buildResticEnv, PasswordFile } from '../restic/env'

/**
 * Keeps one `restic mount` process alive so the snapshots can be browsed like a disk.
 *
 * The mount is read-only, which is what makes it safe to leave open: nothing in the file
 * manager can modify the repository. FUSE on Linux needs the `fuse` kernel module and a
 * `fusermount` binary; the restic binary itself uses a pure-Go FUSE client, so no libfuse
 * package is involved.
 */
class MountManager {
  private child: ChildProcess | null = null
  private mountPoint: string | null = null
  private passwordFile: PasswordFile | null = null
  private error: string | null = null
  private stopping = false

  get currentMountPoint(): string {
    return join(getDataDir(), 'mnt')
  }

  /** Where the mount should live; created on demand. */
  async prepareMountPoint(): Promise<string> {
    const point = this.currentMountPoint
    await fs.mkdir(point, { recursive: true })
    return point
  }

  /** True when fusermount and the kernel module look usable. */
  async fuseAvailable(): Promise<{ available: boolean; detail?: string }> {
    if (process.platform !== 'linux' && process.platform !== 'darwin') {
      return { available: false, detail: 'unsupportedPlatform' }
    }
    if (process.platform === 'linux') {
      try {
        await fs.access('/dev/fuse')
      } catch {
        return { available: false, detail: 'missingDevFuse' }
      }
      const fusermount = [
        '/usr/bin/fusermount3',
        '/usr/bin/fusermount',
        '/bin/fusermount3',
        '/bin/fusermount'
      ]
      for (const candidate of fusermount) {
        try {
          await fs.access(candidate)
          return { available: true }
        } catch {
          // try the next known location
        }
      }
      return { available: false, detail: 'missingFusermount' }
    }
    return { available: true }
  }

  async state(): Promise<MountState> {
    const fuse = await this.fuseAvailable()
    return {
      mounted: this.child !== null,
      mountPoint: this.currentMountPoint,
      fuseAvailable: fuse.available,
      ...(fuse.detail ? { detail: fuse.detail } : this.error ? { detail: this.error } : {})
    }
  }

  async mount(repositoryLocation: string, password: string): Promise<MountState> {
    if (this.child) return this.state()

    const fuse = await this.fuseAvailable()
    if (!fuse.available) {
      this.error = fuse.detail ?? 'fuseUnavailable'
      return this.state()
    }

    const mountPoint = await this.prepareMountPoint()
    const passwordFile = await PasswordFile.create(password)
    const env = buildResticEnv({
      repositoryLocation,
      passwordFile: passwordFile.file,
      cacheDir: getCacheDir()
    })

    // The mount stays in the foreground: the process has to keep running for the filesystem
    // to exist. `--no-lock` is safe here because the mount is strictly read-only.
    const child = spawn(
      resticPath(),
      ['-r', repositoryLocation, '--no-lock', 'mount', mountPoint],
      { env, stdio: ['ignore', 'pipe', 'pipe'] }
    )

    const errors: string[] = []
    const collect = (chunk: string): void => {
      for (const line of chunk.split('\n')) {
        const trimmed = line.trim()
        if (trimmed) errors.push(trimmed)
      }
      while (errors.length > 20) errors.shift()
    }
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', collect)
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', collect)

    // Wait for the mount point to actually appear before reporting success.
    const ready = await waitForMount(mountPoint, child, errors)
    if (!ready) {
      await this.stop()
      this.error = errors[0] ?? 'mountFailed'
      return this.state()
    }

    this.child = child
    this.mountPoint = mountPoint
    this.passwordFile = passwordFile
    this.error = null

    child.on('exit', () => {
      void this.cleanupAfterExit()
    })

    return this.state()
  }

  /** Unmount politely, then force it if FUSE is still holding on. */
  async stop(): Promise<MountState> {
    this.stopping = true
    const child = this.child
    if (child) {
      child.kill('SIGINT')
      const exited = await waitForExit(child, 4000)
      if (!exited) child.kill('SIGKILL')
    }
    if (process.platform === 'linux' && this.mountPoint) {
      for (const binary of ['fusermount3', 'fusermount']) {
        try {
          await run(binary, ['-u', this.mountPoint])
          break
        } catch {
          // The ordinary unmount already happened when the process exited.
        }
      }
    }
    await this.cleanupAfterExit()
    return this.state()
  }

  private async cleanupAfterExit(): Promise<void> {
    this.child = null
    this.mountPoint = null
    if (this.passwordFile) {
      await this.passwordFile.dispose().catch(() => undefined)
      this.passwordFile = null
    }
    this.stopping = false
  }

  /**
   * Called when the app quits. A FUSE mount whose process outlives the app would leave a
   * hanging directory behind, so this is always awaited on shutdown.
   */
  async dispose(): Promise<void> {
    if (this.child) await this.stop()
  }
}

export const mountManager = new MountManager()

/** Wait until the mount point answers as a filesystem, or the process dies. */
async function waitForMount(
  mountPoint: string,
  child: ChildProcess,
  errors: string[]
): Promise<boolean> {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null) return false
    try {
      const entries = await fs.readdir(mountPoint)
      // restic exposes `snapshots`, `hosts`, `tags` and `ids` at the root.
      if (entries.length > 0) return true
    } catch {
      // Not mounted yet.
    }
    await delay(150)
  }
  errors.push('mountTimeout')
  return false
}

function waitForExit(child: ChildProcess, timeoutMs: number): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true)
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs)
    child.once('exit', () => {
      clearTimeout(timer)
      resolve(true)
    })
  })
}

async function run(binary: string, args: string[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(binary, args, { stdio: 'ignore' })
    child.once('error', reject)
    child.once('exit', (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))))
  })
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function mountLogDirectory(): string {
  return getLogDir()
}
