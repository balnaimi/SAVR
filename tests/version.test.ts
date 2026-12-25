import { describe, it, expect } from 'vitest'
import { compareVersions, latestReleaseInfo } from '../src/main/version'

describe('compareVersions', () => {
  it('orders semantic versions', () => {
    expect(compareVersions('1.2.0', '1.1.9')).toBe(1)
    expect(compareVersions('1.2.0', '1.2.1')).toBe(-1)
    expect(compareVersions('1.2.0', '1.2.0')).toBe(0)
    expect(compareVersions('v1.2.0', '1.2.0')).toBe(0)
    expect(compareVersions('1.10.0', '1.9.0')).toBe(1)
  })
})

describe('latestReleaseInfo', () => {
  it('picks the highest non-draft non-prerelease release', () => {
    const releases = [
      {
        tag_name: 'v3.0.0',
        draft: false,
        prerelease: false,
        html_url: 'https://x/3.0.0',
        assets: [{ browser_download_url: 'https://x/a.AppImage' }]
      },
      {
        tag_name: 'v3.2.0',
        draft: false,
        prerelease: false,
        html_url: 'https://x/3.2.0',
        assets: [{ browser_download_url: 'https://x/b.AppImage' }]
      },
      {
        tag_name: 'v4.0.0-beta',
        draft: false,
        prerelease: true,
        html_url: 'https://x/4.0.0-beta',
        assets: []
      }
    ]
    const info = latestReleaseInfo(releases)
    expect(info?.tag).toBe('3.2.0')
    expect(info?.url).toBe('https://x/b.AppImage')
  })

  it('selects the SHA-256 asset matched to the AppImage', () => {
    const releases = [
      {
        tag_name: 'v3.2.0',
        name: 'SAVR 3.2.0',
        draft: false,
        prerelease: false,
        html_url: 'https://github.com/balnaimi/SAVR/releases/tag/v3.2.0',
        assets: [
          {
            name: 'savr-3.2.0-linux-x86_64.AppImage.sha256',
            browser_download_url: 'https://x/savr-3.2.0-linux-x86_64.AppImage.sha256',
            size: 99
          },
          {
            name: 'savr-3.2.0-linux-x86_64.AppImage',
            browser_download_url: 'https://x/savr-3.2.0-linux-x86_64.AppImage',
            size: 4096
          }
        ]
      }
    ]
    const info = latestReleaseInfo(releases)
    expect(info).toMatchObject({
      tag: '3.2.0',
      assetName: 'savr-3.2.0-linux-x86_64.AppImage',
      url: 'https://x/savr-3.2.0-linux-x86_64.AppImage',
      checksumUrl: 'https://x/savr-3.2.0-linux-x86_64.AppImage.sha256',
      size: 4096
    })
  })

  it('leaves the in-app download fields empty when a release has no AppImage', () => {
    const info = latestReleaseInfo([
      {
        tag_name: 'v3.3.0',
        html_url: 'https://github.com/balnaimi/SAVR/releases/tag/v3.3.0',
        assets: []
      }
    ])
    expect(info).toMatchObject({ tag: '3.3.0', url: '', checksumUrl: '', assetName: '' })
  })
})
