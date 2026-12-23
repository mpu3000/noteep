import type { Page } from '@playwright/test'
import { close, editor, expect, saved, setup, test } from './app.ts'

const write = async (page: Page, text: string) => {
  await page.keyboard.press('c')
  await page.keyboard.type(text)
  await saved(page)
  await close(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text })
const act = async (page: Page, text: string, name: string) => {
  await card(page, text).hover()
  await card(page, text).getByRole('button', { name, exact: true }).click()
}
const menu = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('link', { name, exact: true }).click()
const file = async (app: { files(): Promise<Map<string, string>> }, text: string) =>
  [...(await app.files()).values()].find((source) => source.includes(text)) ?? ''

test('pinned notes have their own section and archived ones leave', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'first')
  await write(page, 'second')
  await expect(page.getByRole('heading', { name: 'Pinned' })).toHaveCount(0)
  await act(page, 'first', 'Pin')
  await expect(page.getByRole('heading', { name: 'Pinned' })).toBeVisible()
  await expect(page.getByRole('article').first()).toContainText('first')
  await expect.poll(() => file(app, 'first')).toContain('pinned: true')

  await act(page, 'first', 'Archive')
  await expect(card(page, 'first')).toHaveCount(0)
  await menu(page, 'Archive')
  await expect(card(page, 'first')).toBeVisible()
  await act(page, 'first', 'Unarchive')
  await expect(page.getByText('No archived notes')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('article')).toHaveCount(2)
})

test('labels can be created, filtered, renamed and deleted', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'milk')
  await write(page, 'other')
  await act(page, 'milk', 'Labels')
  await page.getByRole('textbox', { name: 'New label' }).fill('  Shop / <b>50%</b> ')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('checkbox', { name: 'Shop / <b>50%</b>' })).toBeChecked()
  await page.keyboard.press('Escape')
  await menu(page, 'Shop / <b>50%</b>')
  await expect(page.getByRole('article')).toHaveCount(1)
  await write(page, 'bread')
  await expect(page.getByRole('article')).toHaveCount(2)
  await page.reload()
  await expect(page.getByRole('article')).toHaveCount(2)

  await page.getByRole('button', { name: 'Edit labels' }).click()
  await page.getByRole('textbox').fill('Groceries')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Groceries')
  await expect(page.getByRole('article')).toHaveCount(2)
  await expect.poll(() => file(app, 'bread')).toContain('Groceries')

  page.on('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Edit labels' }).click()
  await page.getByRole('button', { name: 'Delete the label Groceries' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('article')).toHaveCount(3)
  await expect.poll(() => file(app, 'bread')).not.toContain('Groceries')
})

test('joining two labels needs a confirmation', async ({ page, app }) => {
  await setup(page, app)
  for (const label of ['Home', 'Work']) {
    await write(page, `note ${label}`)
    await act(page, `note ${label}`, 'Labels')
    await page.getByRole('textbox', { name: 'New label' }).fill(label)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
  }
  await page.getByRole('button', { name: 'Edit labels' }).click()
  const field = page.getByRole('textbox', { name: 'Rename the label Work' })
  await field.fill('home')
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.keyboard.press('Enter')
  await expect(field).toHaveValue('Work')
  await field.fill('home')
  page.once('dialog', (dialog) => dialog.accept())
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Work' })).toHaveCount(0)
  await expect.poll(() => file(app, 'note Work')).toContain('Home')
})

test('saving is quiet, a problem is not', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('text')
  const status = page.getByRole('dialog').getByText(/^(Saved|Saving…)$/)
  await expect(status).toHaveText('Saved')
  await expect(status).toHaveCount(0)
  await app.stop()
  await page.keyboard.type(' more')
  await expect(page.getByRole('dialog').getByText('Not saved yet, trying again')).toBeVisible()
  await app.start()
  await saved(page)
})

test('the new note button is in the middle of a wide screen', async ({ page, app }) => {
  await page.setViewportSize({ width: 2560, height: 900 })
  await setup(page, app)
  const middle = await page.getByRole('button', { name: 'Take a note…' }).evaluate((button) => {
    const { left, right } = button.getBoundingClientRect()
    const page = document.querySelector('main')!.getBoundingClientRect()
    return (left + right - page.left - page.right) / 2
  })
  expect(Math.abs(middle)).toBeLessThan(1)
})

test('a color shows on the card and filters', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'plain')
  await write(page, 'colored')
  await act(page, 'colored', 'Color')
  await page.getByRole('group', { name: 'Color' }).getByRole('button', { name: 'Teal' }).click()
  await expect(card(page, 'colored')).toHaveCSS('background-color', 'rgb(208, 239, 233)')
  await page.keyboard.press('Escape')
  await menu(page, 'Teal')
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect.poll(() => file(app, 'colored')).toContain('color: teal')
})

test('Escape in a menu of an open note closes only the menu', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'note')
  await page.setViewportSize({ width: 500, height: 400 })
  await card(page, 'note').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Labels' }).click()
  await expect(dialog.getByRole('button', { name: 'Add', exact: true })).toBeInViewport({
    ratio: 1,
  })
  await page.keyboard.press('Escape')
  await dialog.getByRole('button', { name: 'Color' }).click()
  await dialog.getByRole('button', { name: 'Blue' }).click()
  await page.keyboard.press('Escape')
  await expect(dialog.getByRole('button', { name: 'Blue' })).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('the trash restores notes and deletes them forever', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'one')
  await write(page, 'two')
  await act(page, 'one', 'Delete')
  await act(page, 'two', 'Delete')
  await menu(page, 'Trash')
  await expect(page.getByRole('article')).toHaveCount(2)

  await card(page, 'one').click()
  await expect(editor(page)).toHaveAttribute('contenteditable', 'false')
  await page.getByRole('dialog').getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByRole('article')).toHaveCount(1)

  page.once('dialog', (dialog) => dialog.dismiss())
  await act(page, 'two', 'Delete forever')
  await expect(page.getByRole('article')).toHaveCount(1)
  page.once('dialog', (dialog) => dialog.accept())
  await act(page, 'two', 'Delete forever')
  await expect(page.getByText('The trash is empty')).toBeVisible()
  expect((await app.files()).size).toBe(1)
  await menu(page, 'Notes')
  await expect(card(page, 'one')).toBeVisible()
})

test('changes of labels and colors survive an outage', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'note')
  await app.stop()
  await act(page, 'note', 'Pin')
  await expect(page.getByText('Not saved yet, trying again')).toBeVisible()
  await page.keyboard.press('c')
  await page.keyboard.type('offline')
  await close(page)
  await app.start()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Pinned' })).toBeVisible()
  await expect.poll(() => file(app, 'note')).toContain('pinned: true')
  await expect.poll(() => file(app, 'offline')).toContain('offline')
})

test('appearance can be switched and stays', async ({ page, app }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await setup(page, app)
  const background = (color: string) =>
    expect(page.locator('body')).toHaveCSS('background-color', color)
  await background('rgb(27, 29, 31)')
  await menu(page, 'Settings')
  await page.getByLabel('Appearance').selectOption('Light')
  await background('rgb(255, 255, 255)')
  await page.reload()
  await background('rgb(255, 255, 255)')
  await page.getByLabel('Language').selectOption('English')
  await expect(page.getByLabel('Language')).toHaveValue('en')
  await expect(page.getByRole('link', { name: 'Source code' })).toBeVisible()
})

test('on a phone the menu hides behind a button', async ({ page, app }) => {
  await page.setViewportSize({ width: 360, height: 700 })
  await setup(page, app)
  await write(page, 'a long note that has to fit on a small screen')
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await page.getByRole('button', { name: 'Menu' }).click()
  await menu(page, 'Archive')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('No archived notes')).toBeVisible()
  await page.goBack()
  await card(page, 'a long').click()
  const overflow = () =>
    page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('dialog[open]')].some(
        (element) => element.scrollWidth > element.clientWidth,
      ),
    )
  expect(await overflow()).toBe(false)
})
