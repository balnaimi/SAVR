export interface LatestRelease {
  tag: string
  name: string
  url: string
  sourceUrl: string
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

/**
 * Pick the highest, non-draft, non-prerelease release from a GitHub
 * releases response, preferring the first asset's direct download URL.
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
      // Prefer the AppImage over the checksum file that may be listed first.
      const asset =
        r.assets?.find((item) => (item.name ?? '').toLowerCase().endsWith('.appimage')) ??
        r.assets?.[0]
      best = {
        tag,
        name: r.name || r.tag_name || tag,
        url: asset?.browser_download_url || r.html_url || '',
        sourceUrl: r.html_url || '',
        size: typeof asset?.size === 'number' ? asset.size : null
      }
    }
  }

  return best
}
