// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import { I18nProvider } from '@/i18n'
import { ThemeProvider } from '@/theme/ThemeProvider'

function renderSite() {
  return render(
    <ThemeProvider>
      <I18nProvider>
        <App />
      </I18nProvider>
    </ThemeProvider>
  )
}

function stubBrowserApis(): void {
  window.scrollTo = vi.fn()
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn()
  }))
}

beforeEach(() => {
  stubBrowserApis()
  window.localStorage.clear()
  document.documentElement.lang = 'en'
  document.documentElement.dir = 'ltr'
  document.documentElement.removeAttribute('data-theme')
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  cleanup()
})

describe('SAVR website', () => {
  it('shows the English landing page with a download and no in-browser vault action', () => {
    renderSite()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Backups that prove they work.'
    )
    expect(screen.queryByText(/create a vault/i)).not.toBeInTheDocument()
    expect(screen.getByText('Built for my own needs')).toBeInTheDocument()
    expect(
      screen.getByText('A personal project for my own needs, shared to learn and be useful.')
    ).toBeInTheDocument()
    const downloads = screen.getAllByRole('link', { name: 'Download for Linux' })
    expect(downloads.length).toBeGreaterThan(0)
    for (const link of downloads) {
      expect(link).toHaveAttribute('href', 'https://github.com/balnaimi/SAVR/releases/latest')
    }
    expect(screen.getByRole('link', { name: 'GPL-3.0-or-later' })).toHaveAttribute(
      'href',
      'https://www.gnu.org/licenses/gpl-3.0.html'
    )
  })

  it('switches to Arabic and back', async () => {
    const user = userEvent.setup()
    renderSite()
    const englishHeading = screen.getByRole('heading', { level: 1 }).textContent

    await user.click(screen.getByRole('button', { name: 'Switch language to Arabic' }))
    expect(document.documentElement.lang).toBe('ar')
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toBe(englishHeading)

    const languageButton = document.querySelector<HTMLButtonElement>('.language-button')
    expect(languageButton).not.toBeNull()
    await user.click(languageButton!)
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
  })

  it('opens the guide and returns home', async () => {
    const user = userEvent.setup()
    renderSite()
    await user.click(screen.getByRole('button', { name: 'Read the guide' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('SAVR user guide')
    await user.click(screen.getByRole('button', { name: 'Back to home' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Backups that prove they work.'
    )
  })
})
