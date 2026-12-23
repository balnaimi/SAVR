import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'

/**
 * Password material is written to a private temporary file and referenced with
 * RESTIC_PASSWORD_FILE, so it never appears in the process list or in a log line.
 */
export class PasswordFile {
  private path: string | null = null
  private directory: string | null = null

  static async create(password: string): Promise<PasswordFile> {
    const instance = new PasswordFile()
    instance.directory = await mkdtemp(join(tmpdir(), 'savr-'))
    instance.path = join(instance.directory, 'password')
    await writeFile(instance.path, password, { encoding: 'utf8', mode: 0o600 })
    return instance
  }

  get file(): string {
    if (!this.path) throw new Error('Password file has not been created')
    return this.path
  }

  async dispose(): Promise<void> {
    if (!this.directory) return
    const directory = this.directory
    this.path = null
    this.directory = null
    await rm(directory, { recursive: true, force: true }).catch(() => undefined)
  }
}

const RESTIC_PASSPHRASE_VARS = [
  'RESTIC_PASSWORD',
  'RESTIC_PASSWORD_COMMAND',
  'RESTIC_PASSWORD_FILE'
]

export interface ChildEnvOptions {
  repositoryLocation: string
  passwordFile: string
  cacheDir: string
}

/**
 * Build the environment for a restic child process.
 *
 * The inherited environment is kept (a remote repository may need SSH_AUTH_SOCK and
 * friends), but all restic password variables are stripped first so an unrelated value in
 * the parent environment can never take precedence over ours.
 */
export function buildResticEnv(options: ChildEnvOptions): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env }

  for (const name of RESTIC_PASSPHRASE_VARS) delete env[name]
  delete env.RESTIC_REPOSITORY
  delete env.RESTIC_REPOSITORY_FILE
  delete env.RESTIC_CACHE_DIR
  delete env.RESTIC_PROGRESS_FPS

  env.RESTIC_REPOSITORY = options.repositoryLocation
  env.RESTIC_PASSWORD_FILE = options.passwordFile
  env.RESTIC_CACHE_DIR = options.cacheDir
  // restic emits progress records continuously; the GUI throttles them itself.
  env.RESTIC_PROGRESS_FPS = '2'
  env.LC_ALL = 'C.UTF-8'
  env.LANG = 'C.UTF-8'

  return env
}
