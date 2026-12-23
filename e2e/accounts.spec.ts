import type { Browser, Page } from '@playwright/test'
import sharp from 'sharp'
import { codeForStep, secretFromBase32, stepAt } from '../server/auth/totp.ts'
import { close, expect, PASSWORD, saved, setup, signIn, test, type App } from './app.ts'

const NEW_PASSWORD = 'my own new password'

const openSettings = (page: Page) => page.getByRole('link', { name: 'Settings' }).click()
const signOut = async (page: Page) => {
  await openSettings(page)
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
}
const otherDevice = async (browser: Browser, app: App) => {
  const page = await (await browser.newContext()).newPage()
  await page.goto(app.url)
  return page
}
const notesAreOpen = (page: Page) =>
  expect(page.getByRole('button', { name: 'Take a note…' })).toBeVisible()
const row = (page: Page, name: string) =>
  page
    .getByRole('region', { name: 'Users' })
    .locator('.row')
    .filter({ has: page.getByText(name, { exact: true }) })
const temporaryPassword = async (page: Page) => {
  const dialog = page.getByRole('dialog', { name: 'Temporary password' })
  const password = await dialog.locator('.password').innerText()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()
  return password
}

test('the admin adds, resets and deletes a user, whose notes stay private', async ({
  page,
  app,
  browser,
}) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('secret of the admin')
  const buffer = await sharp({ create: { width: 9, height: 9, channels: 3, background: 'red' } })
    .png()
    .toBuffer()
  await page.getByLabel('Add image').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer })
  const image = page.getByRole('dialog').locator('.note-text img')
  await expect(image).toBeVisible()
  await saved(page)
  await close(page)
  const cardImage = page.getByRole('article').locator('img')
  const src = (await cardImage.getAttribute('src'))!

  await openSettings(page)
  await page.getByLabel('New user').fill('Eva')
  await page.getByRole('button', { name: 'Add user' }).click()
  const first = await temporaryPassword(page)
  await expect(row(page, 'eva')).toContainText('Has not changed the temporary password')

  const eva = await otherDevice(browser, app)
  await signIn(eva, 'eva', first)
  await expect(eva.getByText('You signed in as eva')).toBeVisible()
  // Nothing gets around the change.
  await eva.reload()
  await eva.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
  await eva.getByLabel('New password again').fill(NEW_PASSWORD)
  await eva.getByRole('button', { name: 'Save password' }).click()
  await notesAreOpen(eva)
  await expect(eva.getByText('No notes yet')).toBeVisible()
  const statusOf = (target: Page) =>
    target.evaluate(async (url) => (await fetch(url)).status, new URL(src, app.url).href)
  expect([await statusOf(page), await statusOf(eva)]).toEqual([200, 404])
  await openSettings(eva)
  await expect(eva.getByText('Signed in as eva')).toBeVisible()
  await expect(eva.getByRole('heading', { name: 'Users' })).toBeHidden()

  await row(page, 'eva').getByRole('button', { name: 'Reset password' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Reset password' }).click()
  const second = await temporaryPassword(page)
  await eva.getByRole('button', { name: 'Change password' }).click()
  await eva.getByLabel('Current password').fill(NEW_PASSWORD)
  await eva.getByLabel('New password', { exact: true }).fill('does not matter')
  await eva.getByLabel('New password again').fill('does not matter')
  await eva.getByRole('button', { name: 'Save password' }).click()
  await expect(eva.getByText('You were signed out.')).toBeVisible()
  await signIn(eva, 'eva', second)
  await expect(eva.getByRole('heading', { name: 'Choose your password' })).toBeVisible()

  await row(page, 'eva').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete account' }).click()
  await expect(row(page, 'eva')).toBeHidden()
  await expect(row(page, 'admin (you)').getByRole('button')).toHaveCount(0)
  await eva.reload()
  await signIn(eva, 'eva', second)
  await expect(eva.getByText('Wrong username or password.')).toBeVisible()
})

test('changing the password signs out other devices', async ({ page, app, browser }) => {
  await setup(page, app)
  const other = await otherDevice(browser, app)
  await signIn(other)
  await notesAreOpen(other)

  await openSettings(page)
  const dialog = page.getByRole('dialog', { name: 'Change password' })
  await page.getByRole('button', { name: 'Change password' }).click()
  await dialog.getByLabel('Current password').fill('wrong password')
  await dialog.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
  await dialog.getByLabel('New password again').fill('something else')
  await dialog.getByRole('button', { name: 'Save password' }).click()
  await expect(dialog.getByText('The passwords do not match.')).toBeVisible()
  await dialog.getByLabel('New password again').fill(NEW_PASSWORD)
  await dialog.getByRole('button', { name: 'Save password' }).click()
  await expect(dialog.getByText('The current password is not right.')).toBeVisible()
  await dialog.getByLabel('Current password').fill(PASSWORD)
  await dialog.getByRole('button', { name: 'Save password' }).click()
  await expect(page.getByText('Password changed')).toBeVisible()

  await other.reload()
  await signIn(other)
  await expect(other.getByText('Wrong username or password.')).toBeVisible()
  await signIn(other, 'admin', NEW_PASSWORD)
  await notesAreOpen(other)
  await page.getByRole('button', { name: 'Sign out others' }).click()
  await expect(page.getByText('Other devices were signed out')).toBeVisible()
  await other.reload()
  await expect(other.getByRole('heading', { name: 'Sign in' })).toBeVisible()
})

test('2FA works with a code from the app and with a backup code', async ({
  page,
  app,
  browser,
}) => {
  await setup(page, app)
  await openSettings(page)
  await page.getByRole('button', { name: 'Turn on two-factor sign-in' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('img', { name: 'QR code' })).toBeVisible()
  const secret = (await dialog.locator('.key').innerText()).replaceAll(' ', '')
  // Each code works once, so the next one has to be from another half a minute.
  const codeOf = (shift: number) =>
    codeForStep(secretFromBase32(secret)!, stepAt(Date.now()) + shift)
  await dialog.getByLabel('Code from the app').fill('000000')
  await dialog.getByLabel('Current password').fill(PASSWORD)
  await dialog.getByRole('button', { name: 'Turn on' }).click()
  await expect(dialog.getByText('This code is not right')).toBeVisible()
  await dialog.getByLabel('Code from the app').fill(codeOf(0))
  await dialog.getByRole('button', { name: 'Turn on' }).click()
  await expect(dialog.getByRole('listitem')).toHaveCount(10)
  const backupCodes = await dialog.getByRole('listitem').allInnerTexts()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download' }).click(),
  ])
  expect(file.suggestedFilename()).toBe('noteep-backup-codes.txt')
  await dialog.getByRole('button', { name: 'I saved the codes' }).click()
  await expect(page.getByText('Backup codes left: 10')).toBeVisible()

  await signOut(page)
  await signIn(page)
  await page.getByLabel('6-digit code').fill('000000')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('This code is not right')).toBeVisible()
  await page.getByLabel('6-digit code').fill(codeOf(1))
  await page.getByLabel('Do not ask for a code').check()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await notesAreOpen(page)

  // The trusted device needs only the password, another one a code.
  await signOut(page)
  await signIn(page)
  await notesAreOpen(page)
  const other = await otherDevice(browser, app)
  await signIn(other)
  await other.getByRole('button', { name: 'Use a backup code' }).click()
  await other.getByLabel('Backup code').fill(backupCodes[0]!)
  await other.getByRole('button', { name: 'Sign in' }).click()
  await notesAreOpen(other)

  await openSettings(page)
  await expect(page.getByText('Backup codes left: 9')).toBeVisible()
  await page.getByRole('button', { name: 'Turn off two-factor sign-in' }).click()
  await dialog.getByLabel('Current password').fill(PASSWORD)
  // This one was used on the other device.
  await dialog.getByLabel('Code from the app').fill(backupCodes[0]!)
  await dialog.getByRole('button', { name: 'Turn off' }).click()
  await expect(dialog.getByText('This code is not right')).toBeVisible()
  await dialog.getByLabel('Code from the app').fill(backupCodes[1]!)
  await dialog.getByRole('button', { name: 'Turn off' }).click()
  await expect(page.getByText('Signing in needs only the password.')).toBeVisible()
  await other.reload()
  await signIn(other)
  await notesAreOpen(other)
})
