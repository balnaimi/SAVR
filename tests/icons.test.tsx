// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { Icon } from '../src/renderer/src/icons'

// Example component test (jsdom environment) — use this pattern for UI tests.
describe('Icon', () => {
  it('renders a fixed-size svg', () => {
    const { container } = render(<Icon name="check" size={16} />)
    const svg = container.querySelector('svg')
    expect(svg).toBeTruthy()
    expect(svg?.getAttribute('width')).toBe('16')
    expect(svg?.getAttribute('height')).toBe('16')
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24')
  })
})
