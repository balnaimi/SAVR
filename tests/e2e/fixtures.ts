import { expect, test as base } from '@playwright/test'

/**
 * Fail a test if the page throws or logs an unexpected browser error.
 */
export const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text())
      })
      await use(errors)
      expect(errors, 'unexpected browser errors').toEqual([])
    },
    { auto: true }
  ]
})

export { expect }

export const PASSWORD = 'correct horse battery staple'
export const NEW_PASSWORD = 'savr-new-password-123'

export async function createBrowserVault(
  page: import('@playwright/test').Page,
  name = 'Test Vault',
  password = PASSWORD
): Promise<void> {
  await page.getByRole('button', { name: 'Create a vault' }).click()
  await page.getByRole('radio', { name: /Browser storage/ }).check()
  await page.getByLabel('Vault name').fill(name)
  await page.getByLabel('Vault password', { exact: true }).fill(password)
  await page.getByLabel('Confirm password').fill(password)
  await page.getByRole('button', { name: 'Create vault', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
}

export async function openTab(
  page: import('@playwright/test').Page,
  name: 'Overview' | 'Snapshots' | 'Verify' | 'Guide'
): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name, exact: true })
    .click()
}

export async function createSnapshotFromFixture(
  page: import('@playwright/test').Page,
  fixtureDirectory: string,
  label: string
): Promise<void> {
  await page.getByRole('button', { name: 'New snapshot' }).click()
  await page.locator('input[type=file]').setInputFiles(fixtureDirectory)
  await page.getByLabel('Snapshot label').fill(label)
  await page.getByRole('button', { name: 'Review selection' }).click()
  await page.getByRole('button', { name: 'Store snapshot' }).waitFor()
  await page.getByRole('button', { name: 'Store snapshot' }).click()
  await expect(page.getByRole('heading', { name: 'Snapshot stored' })).toBeVisible()
}
