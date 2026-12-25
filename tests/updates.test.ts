import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkForUpdates } from '../src/main/updates'

vi.mock('electron', () => ({
  app: {
    getVersion: () => '2.2.0',
    isPackaged: false,
    quit: vi.fn()
  }
}))

const originalDisable = process.env['SAVR_DISABLE_UPDATES']

afterEach(() => {
  if (originalDisable === undefined) delete process.env['SAVR_DISABLE_UPDATES']
  else process.env['SAVR_DISABLE_UPDATES'] = originalDisable
  vi.unstubAllGlobals()
})

describe('checkForUpdates', () => {
  it('returns the checksum and asset metadata for a newer release', async () => {
    delete process.env['SAVR_DISABLE_UPDATES']
    const releases = [
      {
        tag_name: 'v2.3.0',
        name: 'SAVR 2.3.0',
        html_url: 'https://github.com/balnaimi/SAVR/releases/tag/v2.3.0',
        assets: [
          {
            name: 'savr-2.3.0-linux-x86_64.AppImage.sha256',
            browser_download_url:
              'https://github.com/balnaimi/SAVR/releases/download/v2.3.0/savr-2.3.0-linux-x86_64.AppImage.sha256',
            size: 99
          },
          {
            name: 'savr-2.3.0-linux-x86_64.AppImage',
            browser_download_url:
              'https://github.com/balnaimi/SAVR/releases/download/v2.3.0/savr-2.3.0-linux-x86_64.AppImage',
            size: 4096
          }
        ]
      }
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(releases), { status: 200 }))
    )

    const result = await checkForUpdates()
    expect(result).toMatchObject({
      currentVersion: '2.2.0',
      latestVersion: '2.3.0',
      hasUpdate: true,
      assetName: 'savr-2.3.0-linux-x86_64.AppImage',
      checksumUrl:
        'https://github.com/balnaimi/SAVR/releases/download/v2.3.0/savr-2.3.0-linux-x86_64.AppImage.sha256',
      size: 4096
    })
  })

  it('reports a failed manual check instead of pretending the app is current', async () => {
    delete process.env['SAVR_DISABLE_UPDATES']
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      })
    )
    await expect(checkForUpdates()).rejects.toThrow('updateCheckFailed')
  })

  it('does not contact GitHub when updates are disabled', async () => {
    process.env['SAVR_DISABLE_UPDATES'] = '1'
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const result = await checkForUpdates()
    expect(result.hasUpdate).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
