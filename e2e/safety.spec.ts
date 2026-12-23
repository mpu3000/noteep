import type { Page } from '@playwright/test'
import { close, editor, expect, saved, setup, signIn, test } from './app.ts'

const signOut = async (page: Page) => {
  if (!page.url().includes('#/settings')) {
    await page.getByRole('link', { name: 'Settings' }).click()
  }
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
}

test('text written while the server is down is saved later, even from a closed tab', async ({
  page,
  app,
  context,
}) => {
  await setup(page, app)
  await app.stop()
  await page.keyboard.press('c')
  await page.keyboard.type('written during an outage')
  await expect(page.getByText('Not saved yet, trying again').first()).toBeVisible()
  await page.close()

  await app.start()
  const next = await context.newPage()
  await next.goto(app.url)
  await expect(next.getByRole('article')).toContainText('written during an outage')
  await expect.poll(() => app.onlyBody()).toBe('written during an outage\n')
})

test('text written just before closing the tab is saved', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('quick')
  await page.close({ runBeforeUnload: true })
  await expect.poll(() => app.onlyBody()).toBe('quick\n')
})

test('typing goes on after the session ends and the user signs in again', async ({
  page,
  app,
  context,
}) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('first')
  await saved(page)
  await context.clearCookies()
  await page.keyboard.type(' second')
  await expect(page.getByText('You were signed out.')).toBeVisible()
  await signIn(page)
  await expect(editor(page)).toHaveText('first second')
  await expect.poll(() => app.onlyBody()).toBe('first second\n')
})

test('edits of one note on two devices are both kept', async ({ page, app, browser }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('base')
  await saved(page)

  const other = await browser.newPage()
  await other.goto(app.url)
  await signIn(other)
  await other.getByRole('button', { name: /^Open note/ }).click()
  await editor(other).press('Control+End')

  // Both start from the same version, the first one wins the original note.
  await page.keyboard.type(' from the first')
  await expect.poll(() => app.onlyBody()).toBe('base from the first\n')
  await other.keyboard.type(' from the second')
  await expect(other.getByText('Your version was saved as a separate copy.')).toBeVisible()
  await other.keyboard.type(' and more')
  await expect(editor(other)).toHaveText('base from the second and more')
  await close(other)

  await expect
    .poll(async () =>
      [...(await app.files()).values()].map((file) => file.trim().split('\n').at(-1)).sort(),
    )
    .toEqual(['base from the first', 'base from the second and more'])
  await other.close()
})

test('an open note takes over a change from another device', async ({ page, app, browser }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('base')
  await saved(page)
  const other = await browser.newPage()
  await other.goto(app.url)
  await signIn(other)
  await other.getByRole('button', { name: /^Open note/ }).click()
  await editor(other).press('Control+End')
  await other.keyboard.type(' changed')
  await saved(other)
  await other.close()

  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(editor(page)).toHaveText('base changed')
  // Receiving a change is not an edit.
  await expect.poll(() => app.files().then((files) => files.size)).toBe(1)
})

test('a lost answer does not create a conflict copy', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('one')
  await saved(page)
  // The server saves the next edit, but the browser never hears about it.
  await page.route(
    '**/api/notes/*',
    async (route) => {
      await route.fetch()
      await route.abort()
    },
    { times: 1 },
  )
  await page.keyboard.type(' two')
  await expect(page.getByText('Not saved yet, trying again').first()).toBeVisible()
  await page.keyboard.type(' three')
  await saved(page)
  await expect.poll(() => app.onlyBody()).toBe('one two three\n')
})

test('signing out removes unsaved text from the browser only after a warning', async ({
  page,
  app,
}) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('note')
  await close(page)
  await signOut(page)
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
  expect(await app.onlyBody()).toBe('note\n')
  await expect(page.getByRole('link', { name: 'Source code' })).toHaveAttribute(
    'href',
    'https://github.com/mpu3000/noteep',
  )
})

test('typing works before the notes are loaded', async ({ page, app }) => {
  await setup(page, app)
  await page.route('**/api/sync*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    await route.continue()
  })
  await page.reload()
  await page.getByRole('button', { name: 'Take a note…' }).waitFor()
  await page.keyboard.press('c')
  await page.keyboard.type('very first letters')
  await expect.poll(() => app.onlyBody()).toBe('very first letters\n')
  await expect(editor(page)).toHaveText('very first letters')
})

test('unsaved text stored by the first version is still sent', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('x')
  await saved(page)
  await close(page)
  const id = await page.evaluate(async () => {
    const { user } = await (await fetch('/api/auth/session')).json()
    const { notes } = await (await fetch('/api/sync')).json()
    const now = new Date().toISOString()
    const draft = {
      title: '',
      body: 'old draft',
      baseHash: notes[0].hash,
      created: now,
      updated: now,
    }
    localStorage.setItem(`noteep:draft:${user.id}:${notes[0].id}`, JSON.stringify(draft))
    return notes[0].id
  })
  expect(id).toBeTruthy()
  await page.reload()
  await expect.poll(() => app.onlyBody()).toBe('old draft\n')
})

test('signing out with unsaved text asks first', async ({ page, app }) => {
  await setup(page, app)
  await page.route('**/api/notes/*', (route) => route.abort())
  await page.keyboard.press('c')
  await page.keyboard.type('unsaved')
  await close(page)
  await signOut(page)
  const question = page.getByRole('alertdialog')
  await question.getByRole('button', { name: 'Cancel' }).click()
  await expect(question).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toContain('unsaved')
  await signOut(page)
  await question.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
})
