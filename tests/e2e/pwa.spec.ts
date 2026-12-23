import { expect, test } from './fixtures'

test.use({ serviceWorkers: 'allow' })

test('registers a service worker and loads the app while offline', async ({ page, context }) => {
  await page.goto('./')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForTimeout(800)
  await page.reload()
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)

  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Backups that')
  expect(await page.evaluate(() => document.fonts.status)).toBe('loaded')
  await context.setOffline(false)
})
