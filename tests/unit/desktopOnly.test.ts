import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('desktop-only app shell', () => {
  it('ships no mobile viewport hint in the renderer', () => {
    const html = readFileSync('src/renderer/index.html', 'utf8')
    expect(html).not.toMatch(/\bname=["']viewport["']/)
  })

  it('uses no width-based renderer layout breakpoints', () => {
    const css = readFileSync('src/renderer/src/styles/global.css', 'utf8')
    expect(css).not.toMatch(/@media[^{}]*(?:max|min)-width/)
  })
})
