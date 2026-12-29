import { access, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

test('starts in English and creates a restic repository', async () => {
  const data = await mkdtemp(join(tmpdir(), 'savr-e2e-data-'))
  const repository = await mkdtemp(join(tmpdir(), 'savr-e2e-repo-'))
  const app = await electron.launch({
    args: ['.', '--no-sandbox'],
    cwd: process.cwd(),
    env: {
      ...process.env,
      SAVR_USER_DATA_DIR: data,
      SAVR_DISABLE_UPDATES: '1'
    }
  })

  try {
    const page = await app.firstWindow()
    await expect(page.getByText('Set up your backup repository')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')

    const languageButtons = page.locator('.setup-language .lang-toggle button')
    await languageButtons.nth(0).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await languageButtons.nth(1).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')

    await page.getByRole('button', { name: 'User guide' }).click()
    const guideDialog = page.getByRole('dialog', { name: 'User guide' })
    await expect(guideDialog.getByText('Start here', { exact: true })).toBeVisible()
    await expect(guideDialog.getByText('Repositories and passwords', { exact: true })).toBeVisible()
    await expect(guideDialog.getByRole('button', { name: 'Open settings' })).toHaveCount(0)
    await guideDialog.locator('.modal-footer').getByRole('button', { name: 'Close' }).click()

    const setupMode = page.locator('.setup-mode')
    await expect(page.locator('#setup-kind')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Use an existing repository' })).toHaveCount(0)
    await setupMode.getByRole('button', { name: 'Advanced' }).click()
    await expect(page.locator('#setup-kind')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Use an existing repository' })).toBeVisible()
    await setupMode.getByRole('button', { name: 'Simple' }).click()
    await expect(page.locator('#setup-kind')).toHaveCount(0)
    await expect(page.getByText('Simple mode enabled')).toBeHidden({ timeout: 6000 })

    await page.getByLabel('Repository location').fill(repository)
    await page.getByLabel('Repository password').fill('correct horse battery staple')
    await page.getByRole('button', { name: 'Create repository', exact: true }).click()
    await expect(page.getByText('Backup status at a glance')).toBeVisible()

    const savedRepositories = JSON.parse(await readFile(join(data, 'repositories.json'), 'utf8'))
    expect(savedRepositories).toHaveLength(1)
    expect(savedRepositories[0].location).toBe(repository)
    const settings = JSON.parse(await readFile(join(data, 'settings.json'), 'utf8'))
    expect(settings.language).toBe('en')
    expect(settings.interfaceMode).toBe('simple')
    const passwordFile = (await readdir(data)).find((name) => name.startsWith('password-'))
    expect(passwordFile).toBeTruthy()
    expect((await stat(join(data, passwordFile!))).mode & 0o777).toBe(0o600)
    await access(join(repository, 'config'))

    await expect(page.getByRole('button', { name: 'Browse', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Activity', exact: true })).toHaveCount(0)
    await expect(page.getByText('Saved by dedup', { exact: true })).toHaveCount(0)

    await page.getByRole('button', { name: 'Backup sets', exact: true }).click()
    await page.getByRole('button', { name: 'New backup set' }).first().click()
    const setDialog = page.getByRole('dialog', { name: 'New backup set' })
    await expect(setDialog.getByRole('button', { name: 'Everything' })).toHaveClass(/on/)
    await expect(setDialog.getByRole('button', { name: 'Advanced filters' })).toHaveCount(0)
    await expect(setDialog.getByText('Retention', { exact: true })).toHaveCount(0)
    await expect(setDialog.getByRole('option', { name: 'Custom expression' })).toHaveCount(0)
    await setDialog.getByRole('button', { name: 'Cancel' }).click()

    await page.getByRole('button', { name: 'Health' }).click()
    await expect(page.getByText('Restore drill', { exact: true })).toBeVisible()
    await expect(page.getByText('Scheduled maintenance', { exact: true })).toHaveCount(0)
    await page.locator('.mode-switch').getByRole('button', { name: 'Advanced' }).click()
    await expect(page.getByText('Advanced mode enabled')).toBeHidden({ timeout: 6000 })
    await expect(page.getByRole('button', { name: 'Activity', exact: true })).toBeVisible()
    await expect(page.getByText('Scheduled maintenance', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Run restore drill' }).click()
    await expect(
      page.getByText('There are no snapshots to test. Run a backup first.')
    ).toBeVisible()
    await page.getByRole('button', { name: 'Run now' }).click()
    await expect(page.getByText('Maintenance completed with problems.')).toBeVisible()
    await expect(page.getByText('Failed', { exact: true }).first()).toBeVisible()

    await page.getByRole('button', { name: 'Guide' }).click()
    await expect(page.getByText('User guide', { exact: true })).toBeVisible()
    await expect(page.getByText('Start here', { exact: true })).toBeVisible()
    await page.getByText('Troubleshooting and recovery', { exact: true }).click()
    await expect(page.getByText(/Wrong password or missing saved password/)).toBeVisible()
    await page.getByRole('button', { name: 'Open Health' }).click()
    await expect(page.getByText('Restore drill', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.getByText('Backup repositories', { exact: true })).toBeVisible()
    await page
      .locator('.mode-choices')
      .getByRole('button', { name: /Just the essentials/ })
      .click()
    await expect(page.getByText('Simple mode enabled')).toBeHidden({ timeout: 6000 })
    await expect(page.getByText('Backup repositories', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Repository', { exact: true })).toBeVisible()
    await expect(page.getByText(repository, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Check for updates' }).click()
    await expect(page.getByText('SAVR is up to date.')).toBeVisible()
    expect(JSON.parse(await readFile(join(data, 'settings.json'), 'utf8')).interfaceMode).toBe(
      'simple'
    )

    const windowShell = await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0]
      return win ? { minimumSize: win.getMinimumSize(), resizable: win.isResizable() } : null
    })
    expect(windowShell).toEqual({ minimumSize: [1000, 640], resizable: true })
  } finally {
    await app.close().catch(() => undefined)
    await rm(data, { recursive: true, force: true })
    await rm(repository, { recursive: true, force: true })
  }
})
