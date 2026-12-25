import { spawn, type ChildProcess } from 'child_process'
import { access, chmod, mkdtemp, readFile, rm, stat, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { INSTALL_HELPER } from '../src/main/updateInstall'

const directories: string[] = []
const children: ChildProcess[] = []

async function waitForFile(path: string): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      await access(path)
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  throw new Error(`file was not created: ${path}`)
}

afterEach(async () => {
  for (const child of children.splice(0)) {
    if (child.exitCode === null) child.kill()
  }
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true })
  }
})

describe('AppImage install helper', () => {
  it('waits for SAVR to exit, replaces the AppImage, and launches it', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'savr-install-'))
    directories.push(directory)
    const helper = join(directory, 'install-update.sh')
    const target = join(directory, 'savr.AppImage')
    const incoming = join(directory, 'incoming.AppImage')
    const marker = join(directory, 'launched.txt')
    const incomingContent = `#!/bin/sh\nprintf '%s\\n' "$@" > "${marker}"\n`

    await writeFile(helper, INSTALL_HELPER, { mode: 0o700 })
    await writeFile(target, 'old-appimage', { mode: 0o755 })
    await writeFile(incoming, incomingContent, { mode: 0o644 })
    await chmod(helper, 0o700)

    const app = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 400)'], {
      stdio: 'ignore'
    })
    children.push(app)
    const installer = spawn(
      '/bin/sh',
      [helper, String(app.pid), incoming, target, '--appimage-extract-and-run', '--no-sandbox'],
      { stdio: 'ignore' }
    )
    children.push(installer)
    const exitCode = await new Promise<number | null>((resolve) =>
      installer.once('close', (code) => resolve(code))
    )

    expect(exitCode).toBe(0)
    await waitForFile(marker)
    expect(await readFile(marker, 'utf8')).toBe('--appimage-extract-and-run\n--no-sandbox\n')
    expect(await readFile(target, 'utf8')).toBe(incomingContent)
    expect((await stat(target)).mode & 0o777).toBe(0o755)
    await expect(access(`${target}.savr-old`)).rejects.toThrow()
  }, 10_000)
})
