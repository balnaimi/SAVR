import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { unzipSync } from 'fflate'
import {
  test,
  expect,
  PASSWORD,
  NEW_PASSWORD,
  createBrowserVault,
  createSnapshotFromFixture,
  openTab
} from './fixtures'

const FIXTURES = resolve(process.cwd(), 'tests/fixtures/sample')

test('creates, verifies, restores, deletes, and cleans up a browser vault', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Backups that')
  await createBrowserVault(page, 'Test Vault')

  await createSnapshotFromFixture(page, FIXTURES, 'E2E snapshot')
  await page.getByRole('button', { name: 'View snapshot' }).click()
  await expect(page.getByRole('heading', { name: 'E2E snapshot' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open folder sample' })).toBeVisible()

  await page.getByRole('button', { name: 'Verify snapshot' }).click()
  const snapshotResult = page.getByRole('dialog', { name: 'Snapshot verification' })
  await expect(snapshotResult.getByRole('heading', { name: 'Passed' })).toBeVisible()
  await snapshotResult.locator('.modal-footer').getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: 'Restore all' }).click()
  await expect(page.getByRole('dialog', { name: 'Restore' })).toBeVisible()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download ZIP', exact: true }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^savr-E2E snapshot-\d{4}-\d{2}-\d{2}\.zip$/)
  const downloadPath = await download.path()
  expect(downloadPath).not.toBeNull()
  const entries = unzipSync(await readFile(downloadPath!))
  expect(Object.keys(entries)).toEqual(
    expect.arrayContaining(['sample/welcome.txt', 'sample/notes/roadmap.md'])
  )
  expect(new TextDecoder().decode(entries['sample/welcome.txt'])).toContain(
    'SAVR browser test fixture'
  )
  await expect(page.getByRole('heading', { name: 'ZIP ready' })).toBeVisible()
  await page.getByRole('button', { name: 'Done', exact: true }).click()

  await openTab(page, 'Verify')
  await page.getByRole('button', { name: 'Verify vault' }).click()
  const verifyResult = page.getByRole('dialog', { name: 'Verification result' })
  await expect(verifyResult.getByRole('heading', { name: 'Passed' })).toBeVisible()
  await verifyResult.locator('.modal-footer').getByRole('button', { name: 'Close' }).click()

  await openTab(page, 'Snapshots')
  await page.getByRole('button', { name: 'Open snapshot E2E snapshot' }).click()
  await page.getByRole('button', { name: 'Delete snapshot', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: 'Delete this snapshot?' })
  await confirm.getByRole('button', { name: 'Delete snapshot' }).click()
  await expect(page.getByRole('heading', { name: 'No snapshots yet' })).toBeVisible()

  await openTab(page, 'Verify')
  await page.getByRole('button', { name: 'Clean up unused data' }).click()
  const cleanupConfirm = page.getByRole('dialog', { name: 'Clean up unused data?' })
  await cleanupConfirm.getByRole('button', { name: 'Clean up', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Cleanup complete' })).toBeVisible()
  await expect(page.locator('.cleanup-result')).toBeVisible()

  await page.getByRole('button', { name: 'Lock vault' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Backups that')
})

test('supports a folder vault, direct restore, settings, and remembered unlocking', async ({
  page
}) => {
  await page.addInitScript(() => {
    const ensureFile = async (
      directory: FileSystemDirectoryHandle,
      name: string,
      content: string
    ): Promise<void> => {
      const handle = await directory.getFileHandle(name, { create: true })
      const writable = await handle.createWritable()
      await writable.write(content)
      await writable.close()
    }

    const picker = async (options: DirectoryPickerOptions = {}) => {
      const root = await navigator.storage.getDirectory()
      if (options.id === 'savr-source') {
        const source = await root.getDirectoryHandle('SampleSource', { create: true })
        const notes = await source.getDirectoryHandle('notes', { create: true })
        await source.getDirectoryHandle('empty', { create: true })
        await ensureFile(source, 'welcome.txt', 'Welcome to the folder source.\n')
        await ensureFile(notes, 'roadmap.md', '# Folder roadmap\n')
        return source
      }
      if (options.id === 'savr-restore') {
        return root.getDirectoryHandle('RestoreFolder', { create: true })
      }
      return root.getDirectoryHandle('VaultFolder', { create: true })
    }

    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: picker
    })
  })

  await page.goto('./')
  await page.getByRole('button', { name: 'Create a vault' }).click()
  await page.getByRole('button', { name: 'Choose empty folder' }).click()
  await expect(page.getByText('VaultFolder')).toBeVisible()
  await page.getByLabel('Vault name').fill('Folder Vault')
  await page.getByLabel('Vault password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create vault', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()

  await page.getByRole('button', { name: 'New snapshot' }).click()
  await page.getByRole('button', { name: 'Add folder', exact: true }).click()
  await expect(page.getByText('SampleSource')).toBeVisible()
  await page.getByLabel('Snapshot label').fill('Folder snapshot')
  await page.getByRole('button', { name: 'Review selection' }).click()
  await page.getByRole('button', { name: 'Store snapshot' }).waitFor()
  await page.getByRole('button', { name: 'Store snapshot' }).click()
  await page.getByRole('heading', { name: 'Snapshot stored' }).waitFor()
  await page.getByRole('button', { name: 'View snapshot' }).click()
  await expect(page.getByRole('button', { name: 'Open folder SampleSource' })).toBeVisible()

  await page.getByRole('button', { name: 'Restore all' }).click()
  await page.getByRole('button', { name: 'Choose folder', exact: true }).click()
  await expect(page.getByText('RestoreFolder')).toBeVisible()
  await page.getByRole('button', { name: 'Restore files', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Restore complete' })).toBeVisible()
  const restored = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const target = await root.getDirectoryHandle('RestoreFolder')
    const source = await target.getDirectoryHandle('SampleSource')
    const welcome = await (await (await source.getFileHandle('welcome.txt')).getFile()).text()
    const notes = await source.getDirectoryHandle('notes')
    const roadmap = await (await (await notes.getFileHandle('roadmap.md')).getFile()).text()
    let empty = false
    try {
      await source.getDirectoryHandle('empty')
      empty = true
    } catch {
      // The folder is optional in the assertion below.
    }
    return { welcome, roadmap, empty }
  })
  expect(restored).toEqual({
    welcome: 'Welcome to the folder source.\n',
    roadmap: '# Folder roadmap\n',
    empty: true
  })
  await page.getByRole('button', { name: 'Done', exact: true }).click()

  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('Folder Vault Renamed')
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByText('Vault name saved.')).toBeVisible()
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
  await page.getByLabel('Confirm new password', { exact: true }).fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Password changed. Use the new password next time.')).toBeVisible()
  await page.getByRole('dialog', { name: 'Settings' }).locator('.modal-close').click()
  await expect(page.locator('.vault-chip')).toContainText('Folder Vault Renamed')

  await page.getByRole('button', { name: 'Lock vault' }).click()
  await page.getByRole('button', { name: 'Open a folder vault' }).click()
  await expect(page.getByRole('heading', { name: 'Unlock your vault' })).toBeVisible()
  await page.getByLabel('Vault password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.getByText('That password is incorrect.')).toBeVisible()
  await page.getByLabel('Vault password').fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Unlock your vault' })).toBeVisible()
  await page.getByLabel('Vault password').fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
})

test('defaults to English, switches language and theme, and avoids horizontal overflow on mobile', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  const englishHeading = await page.getByRole('heading', { level: 1 }).innerText()

  await page.getByRole('button', { name: 'Switch language to Arabic' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  const arabicHeading = await page.getByRole('heading', { level: 1 }).innerText()
  expect(arabicHeading).not.toBe(englishHeading)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await page.locator('.language-button').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')

  const themeButton = page.getByRole('button', { name: /Change theme/ })
  await themeButton.click()
  expect(await page.evaluate(() => window.localStorage.getItem('savr:theme'))).toBe('light')
  await themeButton.click()
  expect(await page.evaluate(() => window.localStorage.getItem('savr:theme'))).toBe('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await themeButton.click()
  expect(await page.evaluate(() => window.localStorage.getItem('savr:theme'))).toBe('system')

  await page.getByRole('button', { name: 'Create a vault' }).click()
  const createDialog = page.getByRole('dialog', { name: 'Create a vault' })
  await expect(createDialog).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await createDialog.locator('.modal-close').click()

  await page.getByRole('button', { name: 'Read the guide' }).click()
  await expect(page.getByRole('heading', { name: 'Guide', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('removes a browser vault from settings after explicit confirmation', async ({ page }) => {
  await page.goto('./')
  await createBrowserVault(page, 'Remove me')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByRole('button', { name: 'Remove browser vault', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: 'Remove the browser vault?' })
  await confirm.getByRole('button', { name: 'Remove vault', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Backups that')
  await expect(page.getByRole('button', { name: 'Open browser vault' })).toHaveCount(0)
  expect(
    await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory()
      try {
        await root.getDirectoryHandle('savr-browser-vault')
        return true
      } catch {
        return false
      }
    })
  ).toBe(false)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Backups that')
})

test('keeps snapshot file browsing compact and usable on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await createBrowserVault(page, 'Mobile vault')
  await createSnapshotFromFixture(page, FIXTURES, 'Mobile snapshot')
  await page.getByRole('button', { name: 'View snapshot' }).click()
  const folderButton = page.getByRole('button', { name: 'Open folder sample' })
  await expect(folderButton).toBeVisible()
  expect((await folderButton.boundingBox())?.width).toBeGreaterThan(200)
  expect(
    (await page.locator('.file-browser-toolbar .search-field').boundingBox())?.height
  ).toBeLessThan(90)
  await folderButton.click()
  await page.getByRole('button', { name: 'Open folder notes' }).click()
  await expect(page.getByText('roadmap.md')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
