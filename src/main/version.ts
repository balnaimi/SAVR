import { basename } from 'path'

export interface LatestRelease {
  tag: string
  name: string
  url: string
  sourceUrl: string
  /** direct download URL of the matching .sha256 asset, when present */
  checksumUrl: string
  /** name of the AppImage asset, when present */
  assetName: string
  /** size of the recommended download asset, when the server reports one */
  size: number | null
}

/**
 * Compare two semantic version strings (optionally prefixed with "v").
 * Returns 1 if a > b, -1 if a < b, and 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const na = (a || '')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0)
  const nb = (b || '')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0)
  const len = Math.max(na.length, nb.length, 3)
  for (let i = 0; i < len; i++) {
    const x = na[i] ?? 0
    const y = nb[i] ?? 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

function assetFileName(asset: { browser_download_url?: string; name?: string }): string {
  return (asset.name || basename(asset.browser_download_url || '')).toLowerCase()
}

/**
 * Pick the highest, non-draft, non-prerelease release from a GitHub releases response.
 * The AppImage and its SHA-256 asset are selected by file name, not by asset order.
 */
export function latestReleaseInfo(releases: unknown[]): LatestRelease | null {
  const list = Array.isArray(releases) ? releases : []
  let best: LatestRelease | null = null
  let bestTag = ''

  for (const raw of list) {
    const r = raw as {
      draft?: boolean
      prerelease?: boolean
      tag_name?: string
      name?: string
      html_url?: string
      assets?: Array<{ browser_download_url?: string; name?: string; size?: number }>
    }
    if (r.draft || r.prerelease) continue
    const tag = (r.tag_name || '').replace(/^v/i, '')
    if (!tag) continue

    if (!best || compareVersions(tag, bestTag) > 0) {
      bestTag = tag
      const appImage = r.assets?.find((item) => assetFileName(item).endsWith('.appimage'))
      const assetName = appImage
        ? appImage.name || basename(appImage.browser_download_url || '')
        : ''
      const checksum = appImage
        ? r.assets?.find((item) => assetFileName(item) === `${assetName}.sha256`.toLowerCase())
        : undefined
      best = {
        tag,
        name: r.name || r.tag_name || tag,
        url: appImage?.browser_download_url || '',
        sourceUrl: r.html_url || '',
        checksumUrl: checksum?.browser_download_url || '',
        assetName,
        size: typeof appImage?.size === 'number' ? appImage.size : null
      }
    }
  }

  return best
}
