// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import InterfaceModeSwitch from '../src/renderer/src/components/InterfaceModeSwitch'
import { pageVisibleInMode } from '../src/renderer/src/components/Sidebar'
import i18n from '../src/renderer/src/i18n'

function view(mode: 'simple' | 'advanced', onChange = vi.fn()) {
  render(
    <I18nextProvider i18n={i18n}>
      <InterfaceModeSwitch mode={mode} onChange={onChange} />
    </I18nextProvider>
  )
  return onChange
}

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
})

describe('interface mode', () => {
  it('offers a compact switch and reports the selected mode', () => {
    const onChange = view('simple')
    expect(screen.getByRole('button', { name: 'Simple' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }))
    expect(onChange).toHaveBeenCalledWith('advanced')
  })

  it('describes both choices in the detailed variant', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <InterfaceModeSwitch variant="choices" mode="advanced" onChange={vi.fn()} />
      </I18nextProvider>
    )
    expect(
      screen.getByText(
        'Just the essentials: back up your folders, check they are safe, and restore files.'
      )
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Full control: file filters, compression, retention, repository tools, activity, and maintenance.'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Advanced/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('hides only advanced-only pages in Simple mode', () => {
    expect(pageVisibleInMode('browse', 'simple')).toBe(false)
    expect(pageVisibleInMode('history', 'simple')).toBe(false)
    expect(pageVisibleInMode('health', 'simple')).toBe(true)
    expect(pageVisibleInMode('browse', 'advanced')).toBe(true)
  })
})
