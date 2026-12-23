// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { catalogs, I18nProvider, applyDocumentLanguage, useI18n } from '@/i18n'
import { readThemePreference, ThemeProvider, useTheme } from '@/theme/ThemeProvider'

function Probe() {
  const { language, setLanguage, t } = useI18n()
  const theme = useTheme()
  return (
    <div>
      <span data-testid="language">{language}</span>
      <span data-testid="title">{t('header.overview')}</span>
      <span data-testid="theme">{theme.preference}</span>
      <button type="button" onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')}>
        switch
      </button>
      <button type="button" onClick={theme.cycle}>
        cycle
      </button>
    </div>
  )
}

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  document.documentElement.lang = 'en'
  document.documentElement.dir = 'ltr'
})

describe('language and theme providers', () => {
  it('defaults to English and applies the direction when Arabic is chosen', async () => {
    const user = userEvent.setup()
    render(
      <I18nProvider>
        <ThemeProvider>
          <Probe />
        </ThemeProvider>
      </I18nProvider>
    )
    expect(screen.getByTestId('language')).toHaveTextContent('en')
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')

    await user.click(screen.getByRole('button', { name: 'switch' }))
    expect(document.documentElement.lang).toBe('ar')
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByTestId('title')).toHaveTextContent(catalogs.ar.header.overview)
  })

  it('remembers a language selection', () => {
    window.localStorage.setItem('savr:language', 'ar')
    render(
      <I18nProvider>
        <ThemeProvider>
          <Probe />
        </ThemeProvider>
      </I18nProvider>
    )
    expect(screen.getByTestId('language')).toHaveTextContent('ar')
    expect(document.documentElement.dir).toBe('rtl')
  })

  it('cycles the theme and persists the preference', async () => {
    const user = userEvent.setup()
    render(
      <I18nProvider>
        <ThemeProvider>
          <Probe />
        </ThemeProvider>
      </I18nProvider>
    )
    expect(readThemePreference()).toBe('system')
    await user.click(screen.getByRole('button', { name: 'cycle' }))
    expect(window.localStorage.getItem('savr:theme')).toBe('light')
    await user.click(screen.getByRole('button', { name: 'cycle' }))
    expect(window.localStorage.getItem('savr:theme')).toBe('dark')
    await user.click(screen.getByRole('button', { name: 'cycle' }))
    expect(window.localStorage.getItem('savr:theme')).toBe('system')
  })

  it('can apply language attributes directly', () => {
    applyDocumentLanguage('ar')
    expect(document.documentElement.dir).toBe('rtl')
  })
})
