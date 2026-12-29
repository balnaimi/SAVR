// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import GuideContent from '../src/renderer/src/components/GuideContent'
import i18n from '../src/renderer/src/i18n'
import type { Page } from '../src/renderer/src/components/Sidebar'
import type { InterfaceMode } from '../src/shared/types'
import ar from '../src/renderer/src/locales/ar'

function renderGuide(onNavigate?: (page: Page) => void, interfaceMode: InterfaceMode = 'advanced') {
  return render(
    <I18nextProvider i18n={i18n}>
      <GuideContent onNavigate={onNavigate} interfaceMode={interfaceMode} />
    </I18nextProvider>
  )
}

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
})

describe('GuideContent', () => {
  it('shows the quick start and every guide section', () => {
    renderGuide()
    expect(screen.getByText('Start here', { exact: true })).toBeTruthy()
    expect(screen.getByText('Repositories and passwords', { exact: true })).toBeTruthy()
    expect(screen.getByText('Backup sets', { exact: true })).toBeTruthy()
    expect(screen.getByText('Troubleshooting and recovery', { exact: true })).toBeTruthy()
    expect(screen.getByText('Settings and local data', { exact: true })).toBeTruthy()
  })

  it('navigates from a visible shortcut and hides shortcuts without a callback', () => {
    const onNavigate = vi.fn()
    renderGuide(onNavigate)
    fireEvent.click(screen.getAllByRole('button', { name: 'Open settings' })[0])
    expect(onNavigate).toHaveBeenCalledWith('settings')

    cleanup()
    renderGuide()
    expect(screen.queryByRole('button', { name: 'Open settings' })).toBeNull()
  })

  it('renders the guide in Arabic', async () => {
    await i18n.changeLanguage('ar')
    renderGuide()
    expect(screen.getByText(ar.guide.startTitle, { exact: true })).toBeTruthy()
    expect(screen.getByText(ar.guide.setsTitle, { exact: true })).toBeTruthy()
  })

  it('hides shortcuts to advanced-only pages in Simple mode', () => {
    renderGuide(vi.fn(), 'advanced')
    expect(screen.queryByRole('button', { name: 'Open Activity', hidden: true })).not.toBeNull()

    cleanup()
    renderGuide(vi.fn(), 'simple')
    expect(screen.queryByRole('button', { name: 'Open Activity', hidden: true })).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Choose interface mode', hidden: true })
    ).not.toBeNull()
  })
})
