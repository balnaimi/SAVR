import { existsSync } from 'fs'
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setDataDir } from '../src/main/paths'
import { mountManager } from '../src/main/restore/mount'
import { dumpArgs } from '../src/main/restic/commands'

let dataDir = ''

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'savr-mount-'))
  setDataDir(dataDir)
})

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true }).catch(() => undefined)
})

describe('mount point', () => {
  it('lives inside the app data directory', () => {
    expect(mountManager.currentMountPoint.startsWith(dataDir)).toBe(true)
  })

  it('is created on demand', async () => {
    const point = await mountManager.prepareMountPoint()
    expect(point).toBe(mountManager.currentMountPoint)
    expect(existsSync(point)).toBe(true)
  })
})

describe('fuse availability', () => {
  it('reports the environment honestly', async () => {
    const result = await mountManager.fuseAvailable()
    if (process.platform !== 'linux') {
      expect(typeof result.available).toBe('boolean')
      return
    }
    // The sandbox has no /dev/fuse, so the check must say so instead of pretending.
    if (!existsSync('/dev/fuse')) {
      expect(result.available).toBe(false)
      expect(result.detail).toBe('missingDevFuse')
    } else {
      expect(result.available).toBe(true)
    }
  })

  it('reports the mount as not mounted before anything happens', async () => {
    const state = await mountManager.state()
    expect(state.mounted).toBe(false)
    expect(state.mountPoint).toBe(mountManager.currentMountPoint)
    expect(typeof state.fuseAvailable).toBe('boolean')
  })

  it('refuses to mount when FUSE is unavailable, with a reason', async () => {
    const fuse = await mountManager.fuseAvailable()
    if (fuse.available) return // nothing to assert on a machine that can mount

    const state = await mountManager.mount('/does/not/matter', 'password')
    expect(state.mounted).toBe(false)
    expect(state.detail).toBe(fuse.detail)
  })

  it('unmounting when nothing is mounted is a no-op', async () => {
    const state = await mountManager.stop()
    expect(state.mounted).toBe(false)
  })

  it('disposing a manager that never mounted is safe', async () => {
    await expect(mountManager.dispose()).resolves.toBeUndefined()
  })
})

describe('dumpArgs', () => {
  it('targets one path and keeps json out of the command', () => {
    const args = dumpArgs('/repo', 'abc123', '/home/u/photo.jpg')
    expect(args).toEqual(['-r', '/repo', 'dump', 'abc123', '/home/u/photo.jpg'])
    // `dump` writes raw bytes, so --json would corrupt the output.
    expect(args).not.toContain('--json')
  })
})
