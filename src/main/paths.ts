import path from 'path'

let dataDir: string | null = null

export function setDataDir(dir: string): void {
  dataDir = dir
}

export function getDataDir(): string {
  if (!dataDir) {
    throw new Error('Data directory has not been initialized')
  }
  return dataDir
}

/** restic keeps its own local cache of repository metadata here. */
export function getCacheDir(): string {
  return path.join(getDataDir(), 'restic-cache')
}

/** One log file per job, kept for troubleshooting. */
export function getLogDir(): string {
  return path.join(getDataDir(), 'logs')
}

/** Temporary location for the --files-from-raw manifests. */
export function getTempDir(): string {
  return path.join(getDataDir(), 'tmp')
}
