import { app } from 'electron'
import { accessSync, chmodSync, constants } from 'fs'
import { join } from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { ResticError } from './runner'

const execFileAsync = promisify(execFile)

let cachedPath: string | null = null

function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * Locate the restic binary.
 *
 * Packaged builds ship it as an extra resource; development builds use the vendored
 * copy created by `npm run fetch:restic`. A system restic is only used if neither exists.
 */
export function resticPath(): string {
  if (cachedPath) return cachedPath

  const candidates = app.isPackaged
    ? [join(process.resourcesPath, 'restic')]
    : [join(app.getAppPath(), 'vendor', 'restic'), join(process.cwd(), 'vendor', 'restic')]

  for (const candidate of candidates) {
    if (!isExecutable(candidate)) continue
    try {
      chmodSync(candidate, 0o755)
    } catch {
      // Read-only locations are fine as long as the file is already executable.
    }
    cachedPath = candidate
    return candidate
  }

  // Last resort: whatever the system provides (useful on developer machines).
  cachedPath = 'restic'
  return cachedPath
}

export async function resticVersion(): Promise<string> {
  const binary = resticPath()
  try {
    const { stdout } = await execFileAsync(binary, ['version'], { encoding: 'utf8' })
    return stdout.trim()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new ResticError('resticUnavailable', null, message)
  }
}

export function resetResticPathCache(): void {
  cachedPath = null
}
