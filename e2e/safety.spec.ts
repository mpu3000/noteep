import type { Browser, Page } from '@playwright/test'
import { close, editor, expect, saved, setup, signIn, test, type App } from './app.ts'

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
  await expect(page.getByText('Offline, waiting to be sent (1)').first()).toBeVisible()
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

test('a tab left open never mixes notes with who signed in on another tab', async ({
  page,
  app,
  context,
}) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('only mine')
  await saved(page)
  await page.keyboard.press('Escape')

  const post = async (path: string, data: object) => {
    const headers = { Origin: app.url }
    const response = await context.request.post(`${app.url}/api${path}`, { data, headers })
    expect(response.ok()).toBe(true)
    return response
  }
  const { password } = await (await post('/users', { username: 'eva' })).json()
  await post('/auth/login', { username: 'eva', password })
  await post('/account/password', { newPassword: 'another long password' })

  await page.evaluate(() => dispatchEvent(new Event('focus')))
  await expect(page.getByRole('article')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Take a note' })).toBeVisible()
  const answer = await context.request.get(`${app.url}/api/sync`)
  expect((await answer.json()).notes).toEqual([])
})

/** The same note open on two devices. The first one has saved its edit, the other has not seen it. */
const onTwoDevices = async (page: Page, app: App, browser: Browser, first: string) => {
  const other = await browser.newPage()
  await other.route('**/api/events', (route) => route.abort())
  await other.goto(app.url)
  await signIn(other)
  await other.getByRole('button', { name: /^Open note/ }).click()
  await expect(editor(other)).toBeVisible()
  await page.keyboard.type(first)
  await saved(page)
  return other
}

test('edits of different lines on two devices are merged', async ({ page, app, browser }) => {
  await setup(page, app)
  await page.getByRole('button', { name: 'New checklist' }).first().click()
  await page.keyboard.type('bread')
  await page.keyboard.press('Enter')
  await page.keyboard.type('milk')
  await saved(page)
  const other = await onTwoDevices(page, app, browser, ' and butter')
  await editor(other).locator('p', { hasText: 'bread' }).click()
  await other.keyboard.press('End')
  await other.keyboard.type(' rolls')
  await saved(other)
  await expect(editor(other).locator('li p')).toHaveText(['bread rolls', 'milk and butter'])
  expect(await app.onlyBody()).toBe('- [ ] bread rolls\n- [ ] milk and butter\n')
  await expect(other.getByText('This note has a conflict')).toHaveCount(0)
  await other.close()
})

test('text typed while two versions are being merged stays', async ({ page, app, browser }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('one')
  await page.keyboard.press('Enter')
  await page.keyboard.type('two')
  await saved(page)
  const other = await onTwoDevices(page, app, browser, ' changed')
  await other.route('**/api/notes/*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400))
    await route.continue()
  })
  await editor(other).locator('p', { hasText: 'one' }).click()
  await other.keyboard.press('End')
  await other.keyboard.type(' is typed slowly, over many saves', { delay: 110 })
  await saved(other)
  await expect
    .poll(() => app.onlyBody())
    .toBe('one is typed slowly, over many saves\n\ntwo changed\n')
  await other.close()
})

for (const [choice, result] of [
  ['Keep this version', 'base from the first'],
  ['Keep other version', 'base from the second'],
  ['Keep both', 'base from the first\n\nbase from the second'],
] as const) {
  test(`edits of one line on two devices wait for a decision: ${choice}`, async ({
    page,
    app,
    browser,
  }) => {
    await setup(page, app)
    await page.keyboard.press('c')
    await page.keyboard.type('base')
    await saved(page)
    const other = await onTwoDevices(page, app, browser, ' from the first')
    await editor(other).press('Control+End')
    await other.keyboard.type(' from the second')
    const dialog = other.getByRole('dialog', { name: 'Note', exact: true })
    await expect(dialog.getByText('This note has a conflict')).toBeVisible()
    await saved(other)
    await expect(editor(other)).toHaveText('base from the first')

    // Everything points to it until it is decided, on the first device as well.
    await close(other)
    await expect(other.getByRole('article')).toContainText('This note has a conflict')
    await expect(page.getByRole('dialog').getByText('This note has a conflict')).toBeVisible()
    await other.getByRole('link', { name: 'Conflicts 1' }).click()
    await other.getByRole('button', { name: /^Open note/ }).click()

    await other.getByRole('button', { name: 'Compare' }).click()
    const compare = other.getByRole('dialog', { name: 'Two versions of this note' })
    await expect(compare.getByText('changed in two places at once')).toBeVisible()
    await expect(compare.getByRole('region', { name: 'This version' })).toContainText('the first')
    await expect(compare.getByRole('region', { name: 'Other version' })).toContainText('the second')
    await compare.getByRole('button', { name: choice }).click()
    await expect(compare).toHaveCount(0)
    await expect(dialog.getByText('This note has a conflict')).toHaveCount(0)
    expect(await app.onlyBody()).toBe(`${result}\n`)
    await close(other)
    await expect(other.getByRole('link', { name: /Conflicts/ })).toHaveCount(0)
    await expect(other.getByText('No conflicts')).toBeVisible()
    await other.close()
  })
}

test('an open note shows at once what another device writes', async ({ page, app, browser }) => {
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
  await expect(editor(page)).toHaveText('base changed', { timeout: 2000 })
  // The cursor stays where it was.
  await page.keyboard.type('!')
  await expect(editor(page)).toHaveText('base! changed')
  await expect(editor(other)).toHaveText('base! changed', { timeout: 2000 })

  // It does not wait for a pause in typing.
  const typing = other.keyboard.type(' and this is a sentence without any pause', { delay: 100 })
  await expect(editor(page)).toContainText('and this is', { timeout: 3500 })
  await typing
  await expect(editor(other)).toHaveText('base! changed and this is a sentence without any pause')

  // Labels, deleting and everything else too.
  await close(other)
  await close(page)
  await other.getByRole('article').hover()
  await other.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('article')).toHaveCount(0, { timeout: 2000 })
  await other.close()
})

test('changes come again right after the server is back', async ({ page, app, browser }) => {
  await setup(page, app)
  const other = await browser.newPage()
  await other.goto(app.url)
  await signIn(other)
  await expect(other.getByRole('button', { name: 'Take a note…' })).toBeVisible()
  await app.stop()
  await app.start()
  await other.keyboard.press('c')
  await other.keyboard.type('after the restart')
  await expect(page.getByRole('article')).toContainText('after the restart')
  await other.close()
})

test('a lost answer does not create a conflict', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('one')
  await saved(page)
  // The server saves the next edit, but the browser never hears about it.
  let lost = 0
  await page.route(
    '**/api/notes/*',
    async (route) => {
      await route.fetch()
      await route.abort()
      lost += 1
    },
    { times: 1 },
  )
  await page.keyboard.type(' two')
  await expect.poll(() => lost).toBe(1)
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
