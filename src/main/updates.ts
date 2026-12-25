import { app } from 'electron'
import { spawn } from 'child_process'
import { constants as fsConstants, promises as fs } from 'fs'
import { dirname, join } from 'path'
import type { UpdateDownloadProgress, UpdateDownloadResult, UpdateInfo } from '../shared/types'
import { getDataDir } from './paths'
import { compareVersions, latestReleaseInfo } from './version'
import { downloadVerifiedUpdate, sha256File } from './updateDownload'
import { INSTALL_HELPER } from './updateInstall'

export const UPDATE_API = 'https://api.github.com/repos/balnaimi/SAVR/releases?per_page=30'

interface UpdateEvents {
  onProgress?: (progress: UpdateDownloadProgress) => void
}

let events: UpdateEvents = {}
let cachedUpdate: UpdateInfo | null = null
let activeDownload: AbortController | null = null
let downloadedUpdate: UpdateDownloadResult | null = null

export function setUpdateEvents(next: UpdateEvents): void {
  events = next
}

function emptyUpdate(currentVersion: string): UpdateInfo {
  return {
    currentVersion,
    latestVersion: currentVersion,
    hasUpdate: false,
    name: '',
    url: '',
    sourceUrl: '',
    checksumUrl: '',
    assetName: '',
    size: null
  }
}

/**
 * Read published GitHub releases and cache the highest non-prerelease entry.
 * Manual checks receive an error result when the API cannot be reached; the automatic startup check
 * ignores that result, so offline use stays quiet.
 */
export async function checkForUpdates(): Promise<UpdateInfo> {
  const currentVersion = app.getVersion()
  const empty = emptyUpdate(currentVersion)
  if (process.env['SAVR_DISABLE_UPDATES'] === '1') {
    cachedUpdate = null
    return empty
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  let releases: unknown[]
  try {
    const res = await fetch(UPDATE_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'SAVR',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      signal: controller.signal
    })
    if (!res.ok) throw new Error('updateCheckFailed')
    releases = (await res.json()) as unknown[]
  } catch (error) {
    throw new Error('updateCheckFailed', { cause: error })
  } finally {
    clearTimeout(timer)
  }

  const latest = latestReleaseInfo(releases)
  if (!latest) {
    cachedUpdate = null
    downloadedUpdate = null
    return empty
  }

  const hasUpdate = compareVersions(latest.tag, currentVersion) > 0
  if (!hasUpdate || cachedUpdate?.latestVersion !== latest.tag) downloadedUpdate = null
  const info: UpdateInfo = {
    currentVersion,
    latestVersion: latest.tag,
    hasUpdate,
    name: latest.name,
    url: latest.url,
    sourceUrl: latest.sourceUrl,
    checksumUrl: latest.checksumUrl,
    assetName: latest.assetName,
    size: latest.size
  }
  cachedUpdate = hasUpdate ? info : null
  return info
}

/**
 * Download the cached release AppImage, verify its SHA-256 and report when it can be installed.
 */
export async function downloadUpdate(): Promise<UpdateDownloadResult> {
  if (activeDownload) throw new Error('updateDownloadInProgress')

  let update = cachedUpdate
  if (!update || !update.hasUpdate) {
    const result = await checkForUpdates()
    if (!result.hasUpdate) throw new Error('updateNotAvailable')
    update = result
  }
  if (!update.url || !update.checksumUrl || !update.assetName) {
    throw new Error('updateChecksumMissing')
  }

  const controller = new AbortController()
  activeDownload = controller
  try {
    const file = await downloadVerifiedUpdate({
      url: update.url,
      checksumUrl: update.checksumUrl,
      fileName: update.assetName,
      directory: join(getDataDir(), 'updates'),
      totalBytes: update.size,
      signal: controller.signal,
      onProgress: (progress) => events.onProgress?.(progress)
    })
    const target = await currentAppImageTarget()
    const result: UpdateDownloadResult = {
      version: update.latestVersion,
      path: file.path,
      fileName: file.fileName,
      sha256: file.sha256,
      verified: true,
      canInstall: target !== null
    }
    downloadedUpdate = result
    return result
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('updateDownloadCancelled', { cause: error })
    }
    throw error
  } finally {
    if (activeDownload === controller) activeDownload = null
  }
}

export function cancelUpdateDownload(): void {
  activeDownload?.abort()
}

async function currentAppImageTarget(): Promise<string | null> {
  if (!app.isPackaged) return null
  const candidate = process.env['APPIMAGE']
  if (!candidate) return null
  try {
    const target = await fs.realpath(candidate)
    const info = await fs.stat(target)
    if (!info.isFile()) return null
    await fs.access(target, fsConstants.X_OK)
    await fs.access(dirname(target), fsConstants.W_OK)
    return target
  } catch {
    return null
  }
}

function appImageLaunchArgs(): string[] {
  const args: string[] = []
  const extractAndRun =
    process.env['APPIMAGE_EXTRACT_AND_RUN'] === '1' ||
    process.execPath.includes('appimage_extracted_') ||
    process.argv.includes('--appimage-extract-and-run')
  if (extractAndRun) args.push('--appimage-extract-and-run')
  if (process.argv.includes('--no-sandbox')) args.push('--no-sandbox')
  return args
}

/**
 * Replace the running AppImage only after a fresh hash check. The helper starts after this process
 * exits so the running image and its FUSE mount are no longer in use.
 */
export async function installUpdate(): Promise<void> {
  if (!cachedUpdate || !cachedUpdate.hasUpdate) throw new Error('updateNotAvailable')
  const download = downloadedUpdate
  if (!download || download.version !== cachedUpdate.latestVersion || !download.verified) {
    throw new Error('updateNotVerified')
  }
  const target = await currentAppImageTarget()
  if (!target || !download.canInstall) throw new Error('updateInstallUnavailable')

  try {
    const digest = await sha256File(download.path)
    if (digest !== download.sha256) throw new Error('updateNotVerified')
  } catch (error) {
    if (error instanceof Error && error.message === 'updateNotVerified') throw error
    throw new Error('updateNotVerified', { cause: error })
  }

  const helper = join(getDataDir(), 'updates', 'install-update.sh')
  await fs.writeFile(helper, INSTALL_HELPER, { mode: 0o700 })
  await fs.chmod(helper, 0o700)

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      '/bin/sh',
      [helper, String(process.pid), download.path, target, ...appImageLaunchArgs()],
      {
        detached: true,
        stdio: 'ignore'
      }
    )
    child.once('spawn', () => resolve())
    child.once('error', reject)
    child.unref()
  }).catch((error) => {
    throw new Error('updateInstallFailed', { cause: error })
  })

  // Give the IPC reply time to leave the main process before the window closes.
  setTimeout(() => app.quit(), 500)
}
