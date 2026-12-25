// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UpdateDownloadState, UpdateInfo } from '../src/shared/types'
import UpdateNotice from '../src/renderer/src/components/UpdateNotice'
import i18n from '../src/renderer/src/i18n'

const update: UpdateInfo = {
  currentVersion: '2.2.0',
  latestVersion: '2.3.0',
  hasUpdate: true,
  name: 'SAVR 2.3.0',
  url: 'https://example.test/savr-2.3.0.AppImage',
  sourceUrl: 'https://example.test/release',
  checksumUrl: 'https://example.test/savr-2.3.0.AppImage.sha256',
  assetName: 'savr-2.3.0.AppImage',
  size: 4096
}

const idleDownload: UpdateDownloadState = {
  version: '2.3.0',
  status: 'idle',
  progress: null,
  result: null,
  error: null
}

function view(download: UpdateDownloadState, installBlocked = false) {
  const props = {
    update,
    download,
    installBlocked,
    describe: (code?: string) => code ?? '',
    onDismiss: vi.fn(),
    onDownload: vi.fn(),
    onCancel: vi.fn(),
    onInstall: vi.fn(),
    onShowFile: vi.fn(),
    onSource: vi.fn()
  }
  const rendered = render(
    <I18nextProvider i18n={i18n}>
      <UpdateNotice {...props} />
    </I18nextProvider>
  )
  return { ...rendered, props }
}

afterEach(() => {
  cleanup()
})

describe('UpdateNotice', () => {
  it('starts an in-app download from the compact sidebar card', () => {
    const { props } = view(idleDownload)
    fireEvent.click(screen.getByRole('button', { name: 'Download update' }))
    expect(props.onDownload).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Release page' })).toBeTruthy()
  })

  it('shows progress and lets the user cancel a download', () => {
    const { props } = view({
      ...idleDownload,
      status: 'downloading',
      progress: { phase: 'download', receivedBytes: 50, totalBytes: 100, percent: 50 }
    })
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50')
    expect(screen.getByText(/Downloading update\.\.\. 50%/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(props.onCancel).toHaveBeenCalledTimes(1)
  })

  it('shows a verified download and asks before installing', () => {
    const { props } = view({
      version: '2.3.0',
      status: 'ready',
      progress: null,
      result: {
        version: '2.3.0',
        path: '/tmp/savr-2.3.0.AppImage',
        fileName: 'savr-2.3.0.AppImage',
        sha256: 'a'.repeat(64),
        verified: true,
        canInstall: true
      },
      error: null
    })

    expect(screen.getByText('SHA-256 verified', { exact: true })).toBeTruthy()
    expect(screen.getByText('savr-2.3.0.AppImage', { exact: true })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Install and restart' }))
    const dialog = screen.getByRole('dialog', { name: 'Install update and restart?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Install and restart' }))
    expect(props.onInstall).toHaveBeenCalledTimes(1)
  })

  it('disables installation while another backup job is running', () => {
    view(
      {
        version: '2.3.0',
        status: 'ready',
        progress: null,
        result: {
          version: '2.3.0',
          path: '/tmp/savr-2.3.0.AppImage',
          fileName: 'savr-2.3.0.AppImage',
          sha256: 'a'.repeat(64),
          verified: true,
          canInstall: true
        },
        error: null
      },
      true
    )
    expect(
      screen.getByRole('button', { name: 'Install and restart' }).hasAttribute('disabled')
    ).toBe(true)
  })
})
