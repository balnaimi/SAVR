import { app } from 'electron'
import type { UpdateInfo } from '../shared/types'
import { compareVersions, latestReleaseInfo } from './version'

export const UPDATE_API = 'https://api.github.com/repos/balnaimi/SAVR/releases?per_page=30'

export async function checkForUpdates(): Promise<UpdateInfo> {
  const currentVersion = app.getVersion()
  const empty: UpdateInfo = {
    currentVersion,
    latestVersion: currentVersion,
    hasUpdate: false,
    name: '',
    url: '',
    sourceUrl: '',
    size: null
  }

  if (process.env['SAVR_DISABLE_UPDATES'] === '1') return empty

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    const res = await fetch(UPDATE_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'SAVR',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      signal: controller.signal
    })
    clearTimeout(timer)

    if (!res.ok) return empty
    const releases = (await res.json()) as unknown[]
    const latest = latestReleaseInfo(releases)
    if (!latest) return empty

    return {
      currentVersion,
      latestVersion: latest.tag,
      hasUpdate: compareVersions(latest.tag, currentVersion) > 0,
      name: latest.name,
      url: latest.url,
      sourceUrl: latest.sourceUrl,
      size: latest.size
    }
  } catch {
    return empty
  }
}
