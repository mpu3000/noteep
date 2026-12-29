import type { BrowserContext, Page } from '@playwright/test'
import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import {
  close,
  editor,
  expect,
  openSettings,
  PASSWORD,
  saved,
  setup,
  signIn,
  test,
  type App,
} from './app.ts'

test.use({ serviceWorkers: 'allow' })

const picture = async () => ({
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: await sharp({ create: { width: 600, height: 300, channels: 3, background: 'red' } })
    .png()
    .toBuffer(),
})

/** The service worker has stored the app, so the next start does not need the server. */
const ready = (page: Page) =>
  expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

const write = async (page: Page, text: string) => {
  await page.keyboard.press('c')
  await page.keyboard.type(text)
  await close(page)
}
const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text })
const inEditor = (page: Page) => editor(page).locator('img:not(.ProseMirror-separator, .upload)')
const width = (page: Page, selector: string) =>
  page.locator(selector).evaluate((img: HTMLImageElement) => img.naturalWidth)

const attachments = async (app: App) => {
  const [user] = await readdir(join(app.dataDir, 'users'))
  const dir = join(app.dataDir, 'users', user!, 'attachments')
  const folders = await readdir(dir).catch(() => [])
  return (await Promise.all(folders.map((id) => readdir(join(dir, id))))).flat()
}

/** What the browser still has about the user. */
const leftovers = (page: Page) =>
  page.evaluate(async () => ({
    databases: (await indexedDB.databases()).map(({ name }) => name),
    caches: (await caches.keys()).filter((name) => !name.startsWith('noteep-app-')),
    storage: Object.keys(localStorage),
  }))

const notesInBrowser = (page: Page) =>
  page.evaluate(async () => {
    const [found] = await indexedDB.databases()
    if (!found) return null
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open(found.name!)
      request.onsuccess = () => resolve(request.result)
    })
    const count = await new Promise<number>((resolve) => {
      const request = db.transaction('notes').objectStore('notes').count()
      request.onsuccess = () => resolve(request.result)
    })
    db.close()
    return count
  })

const secondDevice = async (context: BrowserContext, app: App) => {
  const page = await context.newPage()
  await page.goto(app.url)
  await signIn(page)
  await expect(page.getByRole('button', { name: 'Take a note…' })).toBeVisible()
  return page
}

test('without a connection the app opens, searches and takes notes with images', async ({
  page,
  app,
}) => {
  await setup(page, app)
  await ready(page)
  await write(page, 'an old note')
  await saved(page)
  await app.stop()

  await page.reload()
  await expect(card(page, 'an old note')).toBeVisible()
  await expect(page.getByText('Offline', { exact: true })).toBeVisible()
  await page.keyboard.press('c')
  await page.keyboard.type('written on a train')
  await page.getByLabel('Add image').setInputFiles(await picture())
  await expect(inEditor(page)).toHaveCount(1)
  await close(page)
  await expect(page.getByText('Offline, waiting to be sent (2)')).toBeVisible()

  // Everything survives closing the app.
  await page.reload()
  await expect(page.getByText('Offline, waiting to be sent (2)')).toBeVisible()
  await expect.poll(() => width(page, 'article img')).toBe(600)
  await page.getByRole('searchbox').fill('train')
  await expect(page.getByRole('article')).toHaveCount(1)
  await page.getByRole('searchbox').fill('')

  await app.start()
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await saved(page)
  await expect(page.getByText(/Offline/)).toHaveCount(0)
  await expect.poll(() => attachments(app)).toHaveLength(2)
  const files = [...(await app.files()).values()]
  expect(files.some((file) => /written on a train\n\n!\[\]\(\S+\.webp\)\n$/.test(file))).toBe(true)
})

test('images seen before can be seen without a connection', async ({ page, app, browser }) => {
  await setup(page, app)
  await ready(page)
  await page.keyboard.press('c')
  await page.getByLabel('Add image').setInputFiles(await picture())
  await expect(inEditor(page)).toHaveCount(1)
  await saved(page)
  await close(page)
  await expect.poll(() => attachments(app)).toHaveLength(2)

  const context = await browser.newContext({ serviceWorkers: 'allow' })
  const other = await secondDevice(context, app)
  await ready(other)
  const cached = () =>
    other.evaluate(async () => {
      const names = (await caches.keys()).filter((name) => name.startsWith('noteep-images-'))
      const keys = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()))
      return keys.flat().length
    })
  await other.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect.poll(cached).toBe(1)
  await other.getByRole('article').click()
  await expect.poll(cached).toBe(2)
  await app.stop()
  await other.reload()
  await expect.poll(() => width(other, 'article img')).toBe(400)
  await context.close()
})

test('an edit made without a connection is merged with one from another device', async ({
  page,
  app,
  browser,
}) => {
  await setup(page, app)
  await ready(page)
  await page.keyboard.press('c')
  await page.keyboard.type('one')
  await page.keyboard.press('Enter')
  await page.keyboard.type('two')
  await saved(page)
  await close(page)

  await page.context().setOffline(true)
  await page.getByRole('article').click()
  await editor(page).locator('p', { hasText: 'one' }).click()
  await page.keyboard.press('End')
  await page.keyboard.type(' offline')
  await close(page)
  await expect(page.getByText('Offline, waiting to be sent (1)')).toBeVisible()

  const context = await browser.newContext()
  const other = await secondDevice(context, app)
  await other.getByRole('article').click()
  await editor(other).locator('p', { hasText: 'two' }).click()
  await other.keyboard.press('End')
  await other.keyboard.type(' online')
  await saved(other)
  await context.close()

  await page.context().setOffline(false)
  await saved(page)
  expect(await app.onlyBody()).toBe('one offline\n\ntwo online\n')
  await expect(page.getByRole('article')).toContainText('two online')
})

test('a note the server has lost comes back from the browser', async ({ page, app }) => {
  await setup(page, app)
  await ready(page)
  for (const text of ['lost', 'older', 'deleted']) await write(page, text)
  await saved(page)
  const find = async (text: string) =>
    [...(await app.files())].find(([, source]) => source.includes(`\n${text}`))!
  const [path, backup] = await find('older')
  await card(page, 'older').click()
  await editor(page).press('Control+End')
  await page.keyboard.type(' but edited')
  await saved(page)
  await close(page)
  await card(page, 'deleted').hover()
  await card(page, 'deleted').getByRole('button', { name: 'Delete', exact: true }).click()
  await saved(page)
  await page.goto(`${app.url}/#/trash`)
  await page.getByRole('article').hover()
  await page.getByRole('button', { name: 'Delete forever' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete forever' }).click()
  await expect(page.getByText('The trash is empty')).toBeVisible()
  await page.goto(`${app.url}/#/`)

  // An old backup is restored: one note is missing and another has an older text.
  await app.stop()
  await rm((await find('lost'))[0])
  await writeFile(path, backup)
  await app.start()
  await page.reload()
  await expect.poll(async () => (await app.files()).size).toBe(2)
  await expect.poll(() => readFile(path, 'utf8')).toContain('older but edited')
  await expect(page.getByRole('article')).toHaveCount(2)
  await expect(page.getByText('This note has a conflict')).toHaveCount(0)
  expect((await find('lost'))[1]).toMatch(/revision: [2-9]/)
  await saved(page)
})

test('signing out removes everything from the browser', async ({ page, app }) => {
  await setup(page, app)
  await ready(page)
  await page.keyboard.press('c')
  await page.getByLabel('Add image').setInputFiles(await picture())
  await expect(inEditor(page)).toHaveCount(1)
  await saved(page)
  await close(page)
  await expect.poll(async () => (await leftovers(page)).databases).toHaveLength(1)
  await openSettings(page, 'General')
  await page.getByLabel('Select color').fill('#0b4f96')
  await openSettings(page, 'Account')
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  expect(await leftovers(page)).toEqual({ databases: [], caches: [], storage: [] })
  // Nobody sees any notes without a connection either.
  await app.stop()
  await page.reload()
  await expect(page.getByText('Cannot reach the server.')).toBeVisible()
})

test('a device signed out from elsewhere deletes its notes but not unsent changes', async ({
  page,
  app,
  browser,
}) => {
  await setup(page, app)
  await ready(page)
  await write(page, 'saved note')
  await saved(page)
  await expect.poll(() => notesInBrowser(page)).toBe(1)
  await page.context().setOffline(true)
  await write(page, 'unsent note')

  const context = await browser.newContext()
  const other = await secondDevice(context, app)
  await other.goto(`${app.url}/#/settings/account`)
  await other.getByRole('button', { name: 'Sign out others' }).click()
  await other.getByRole('alertdialog').getByRole('button', { name: 'Sign out others' }).click()
  await expect(other.getByText('Other devices were signed out')).toBeVisible()
  await context.close()

  await page.context().setOffline(false)
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await expect.poll(() => notesInBrowser(page)).toBe(0)
  expect((await leftovers(page)).storage).toEqual([expect.stringContaining('noteep:draft')])
  await signIn(page, 'admin', PASSWORD)
  await expect(page.getByRole('article')).toHaveCount(2)
  await expect.poll(async () => (await app.files()).size).toBe(2)
})

test('an expired session keeps the notes for the next sign-in', async ({ page, app, context }) => {
  await setup(page, app)
  await ready(page)
  await write(page, 'kept')
  await saved(page)
  await expect.poll(() => notesInBrowser(page)).toBe(1)
  await context.clearCookies()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  expect(await notesInBrowser(page)).toBe(1)
})

test('the app can be installed', async ({ page, app }) => {
  await setup(page, app)
  // An iPhone takes the icon from the page, or from this address. An SVG in the page breaks it.
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('type', 'image/png')
  const inPage = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  const file = await page.request.get(`${app.url}/apple-touch-icon.png`)
  expect(file.headers()['content-type']).toBe('image/png')
  expect(inPage).toBe(`data:image/png;base64,${(await file.body()).toString('base64')}`)
  const cdp = await page.context().newCDPSession(page)
  const { errors, url } = await cdp.send('Page.getAppManifest')
  expect([errors, url]).toEqual([[], `${app.url}/manifest.webmanifest`])
  await ready(page)
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  expect(installabilityErrors.map(({ errorId }) => errorId)).toEqual(
    // Tests run in an incognito window.
    installabilityErrors.length > 0 ? ['in-incognito'] : [],
  )
})
