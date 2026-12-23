import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { buffer } from 'node:stream/consumers'
import sharp from 'sharp'
import { ZipFile } from 'yazl'
import { expect, setup, test, type App } from './app.ts'

const zipOf = (files: Record<string, string | Buffer>): Promise<Buffer> => {
  const zip = new ZipFile()
  for (const [name, data] of Object.entries(files)) zip.addBuffer(Buffer.from(data), name)
  zip.end()
  return buffer(zip.outputStream)
}

const FOLDER = 'Takeout/Conservar/'
const keepNote = (data: object) =>
  JSON.stringify({
    color: 'DEFAULT',
    isTrashed: false,
    isPinned: false,
    isArchived: false,
    title: '',
    userEditedTimestampUsec: 1600000000000000,
    createdTimestampUsec: 1500000000000000,
    ...data,
  })
const picture = () =>
  sharp({ create: { width: 60, height: 40, channels: 3, background: 'red' } })
    .jpeg()
    .toBuffer()

const TRIP = keepNote({
  title: 'Trip',
  textContent: 'Meet at 7:30\nSee https://example.com',
  textContentHtml:
    '<p><span style="font-weight:700;">Meet</span> at 7:30<br />See https://example.com</p>',
  color: 'BLUE',
  isPinned: true,
  labels: [{ name: 'Travel' }],
  attachments: [
    { filePath: 'photo.jpeg', mimetype: 'image/jpeg' },
    { filePath: 'voice.3gp', mimetype: 'audio/3gpp' },
    { filePath: 'broken.png', mimetype: 'image/png' },
    { filePath: 'lost.png', mimetype: 'image/png' },
  ],
})
const SHOPPING = keepNote({
  title: 'Shopping',
  listContent: [
    { text: 'eggs', isChecked: true },
    { text: 'milk', isChecked: false },
  ],
  labels: [{ name: 'travel' }],
  userEditedTimestampUsec: 1650000000000000,
})

const choose = async (page: Page, files: Record<string, Buffer>) => {
  await page.getByLabel('Choose ZIP').setInputFiles(
    Object.entries(files).map(([name, data]) => ({
      name,
      mimeType: 'application/zip',
      buffer: data,
    })),
  )
}
const openSettings = async (page: Page, app: App) => {
  await setup(page, app)
  await page.getByRole('link', { name: 'Settings' }).click()
}
const count = (page: Page, name: string) =>
  page.locator('dt', { hasText: name }).locator('xpath=following-sibling::dd[1]')

test('notes from Google Keep are imported once, with everything', async ({ page, app }) => {
  await openSettings(page, app)
  const first = await zipOf({
    'Takeout/archive_browser.html': '<html></html>',
    'Takeout/Photos/a.json': '{"photoTakenTime":{}}',
    [`${FOLDER}Trip.json`]: TRIP,
    [`${FOLDER}Trip.html`]: '<html></html>',
    [`${FOLDER}voice.3gp`]: 'sound',
    [`${FOLDER}broken.png`]: 'not an image',
    [`${FOLDER}Labels.txt`]: 'Travel',
    [`${FOLDER}Old.json`]: keepNote({ title: 'In the trash', isTrashed: true }),
  })
  const second = await zipOf({
    [`${FOLDER}Shopping.json`]: SHOPPING,
    [`${FOLDER}Hidden.json`]: keepNote({ title: 'Hidden', textContent: 'x', isArchived: true }),
    // The note asks for photo.jpeg.
    [`${FOLDER}photo.jpg`]: await picture(),
  })
  await choose(page, { 'takeout-1.zip': first, 'takeout-2.zip': second })
  const dialog = page.getByRole('dialog')
  await expect(count(page, 'Notes to import')).toHaveText('3')
  await expect(count(page, 'Images in them')).toHaveText('2')
  await expect(count(page, 'In the trash')).toHaveText('1')
  await dialog.getByRole('button', { name: 'Import' }).click()
  await expect(dialog.getByText('Imported notes: 3')).toBeVisible()
  await expect(dialog.getByRole('listitem')).toHaveText([
    'Trip The file voice.3gp is not an image.',
    'Trip The file lost.png is not in the ZIP.',
    'Trip The file broken.png is not a supported image.',
  ])
  await dialog.getByRole('button', { name: 'Done' }).click()

  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText('Trip')
  await expect(cards.first()).toHaveAttribute('data-color', 'blue')
  await expect(cards.first().locator('img')).toBeVisible()
  // Both notes have the same label, although Keep has two spellings.
  await page.getByRole('link', { name: 'Travel' }).first().click()
  await expect(cards).toHaveCount(2)
  const files = [...(await app.files()).values()]
  const trip = files.find((file) => file.includes('title: Trip'))!
  expect(trip).toContain('pinned: true')
  expect(trip).toContain('created: 2017-07-14T02:40:00.000Z')
  expect(trip).toContain('updated: 2020-09-13T12:26:40.000Z')
  expect(trip).toMatch(
    /\n!\[\]\(\.\.\/attachments\/\w+\/\w+\.webp\)\n\n\*\*Meet\*\* at 7:30\nSee https:\/\/example\.com\n$/,
  )
  expect(files.find((file) => file.includes('title: Shopping'))).toMatch(
    /- \[ \] milk\n- \[x\] eggs\n$/,
  )
  await page.getByRole('link', { name: 'Archive' }).click()
  await expect(cards).toHaveText([/Hidden/])

  // The same export again adds nothing.
  await page.getByRole('link', { name: 'Settings' }).click()
  await choose(page, { 'takeout-1.zip': first, 'takeout-2.zip': second })
  await expect(count(page, 'Already here, will be skipped')).toHaveText('2')
  // One image could not be read before, so it is tried again.
  await expect(count(page, 'some images are missing')).toHaveText('1')
  const before = await app.files()
  await dialog.getByRole('button', { name: 'Import' }).click()
  await expect(dialog.getByText('Imported notes: 0')).toBeVisible()
  await expect(dialog.getByRole('listitem')).toHaveCount(3)
  await expect(dialog.getByText('Notes with added images')).toHaveCount(0)
  expect(await app.files()).toEqual(before)
})

test('images are found anywhere in the ZIP and added later when they were missing', async ({
  page,
  app,
}) => {
  await openSettings(page, app)
  const note = (name: string, data: object = {}) =>
    keepNote({ textContent: name, attachments: [{ filePath: `${name}.jpg` }], ...data })
  const notes = {
    [`${FOLDER}a.json`]: note('elsewhere'),
    [`${FOLDER}b.json`]: note('capitals'),
    [`${FOLDER}c.json`]: note('edited'),
    [`${FOLDER}d.json`]: note('only', { textContent: '' }),
    [`${FOLDER}e.json`]: note('twice'),
  }
  const image = await picture()
  const dialog = page.getByRole('dialog')
  const run = async (files: Record<string, string | Buffer>) => {
    await choose(page, { 'takeout.zip': await zipOf(files) })
    await dialog.getByRole('button', { name: 'Import' }).click()
    await expect(dialog.getByRole('heading', { name: 'Import finished' })).toBeVisible()
  }
  await run(notes)
  await expect(dialog.getByRole('listitem').first()).toHaveText(
    'elsewhere The file elsewhere.jpg is not in the ZIP.',
  )
  await dialog.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  await page.getByRole('article').filter({ hasText: 'edited' }).click()
  await page.getByLabel('Title').fill('Mine')
  await page.keyboard.press('Escape')
  await expect.poll(async () => [...(await app.files()).values()].join()).toContain('Mine')

  await page.getByRole('link', { name: 'Settings' }).click()
  await run({
    ...notes,
    'Takeout/Keep media/elsewhere.jpg': image,
    [`${FOLDER}CAPITALS.JPG`]: image,
    [`${FOLDER}edited.jpg`]: image,
    [`${FOLDER}only.png`]: image,
    // Nobody knows which one is right.
    'Takeout/x/twice.jpg': image,
    'Takeout/y/twice.jpg': image,
  })
  await expect(dialog.getByText('Imported notes: 1')).toBeVisible()
  await expect(dialog.getByText('Notes with added images: 2')).toBeVisible()
  const files = [...(await app.files()).values()]
  const withImage = files.filter((file) => file.includes('../attachments/'))
  expect(withImage).toHaveLength(3)
  // Adding an image is not an edit made by the user.
  for (const file of withImage) expect(file).toContain('updated: 2020-09-13T12:26:40.000Z')
  expect(files.find((file) => file.includes('Mine'))).not.toContain('attachments')
})

test('an import that was cut off can be finished', async ({ page, app }) => {
  await openSettings(page, app)
  const notes = Object.fromEntries(
    Array.from({ length: 200 }, (_, i) => [
      `${FOLDER}${i}.json`,
      keepNote({ title: `Note ${i}`, textContent: 'text' }),
    ]),
  )
  const files = { 'takeout.zip': await zipOf(notes) }
  await choose(page, files)
  const dialog = page.getByRole('dialog')
  await page.route('**/api/notes/*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 60))
    await route.continue()
  })
  await dialog.getByRole('button', { name: 'Import' }).click()
  await expect(dialog.getByRole('progressbar')).toBeVisible()
  // A short outage in the middle does not matter.
  await page.route('**/api/notes/*', (route) => route.abort(), { times: 3 })
  // Neither does leaving the settings.
  await page.goBack().catch(() => {})
  await page.waitForTimeout(800)
  await dialog.getByRole('button', { name: 'Stop' }).click()
  await expect(dialog.getByRole('heading', { name: 'Import stopped' })).toBeVisible()
  const some = (await app.files()).size
  expect(some).toBeGreaterThan(0)
  expect(some).toBeLessThan(200)
  await dialog.getByRole('button', { name: 'Done' }).click()

  await page.unrouteAll()
  await page.getByRole('link', { name: 'Settings' }).click()
  await choose(page, files)
  await expect(count(page, 'Already here')).toHaveText(String(some))
  await dialog.getByRole('button', { name: 'Import' }).click()
  await expect(dialog.getByRole('heading', { name: 'Import finished' })).toBeVisible()
  expect((await app.files()).size).toBe(200)
})

test('a wrong file is explained', async ({ page, app }) => {
  await openSettings(page, app)
  await choose(page, { 'takeout.tgz': Buffer.from('not a zip') })
  await expect(page.getByText('takeout.tgz is not a ZIP file')).toBeVisible()
  await choose(page, { 'photos.zip': await zipOf({ 'Photos/a.json': '{}' }) })
  await expect(page.getByText('There are no notes from Google Keep')).toBeVisible()
})

test('notes are exported to a ZIP', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('just written')
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Settings' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download ZIP' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^noteep-\d{4}-\d\d-\d\d\.zip$/)
  const data = await readFile(await download.path())
  expect(data.includes('notes/just written.md')).toBe(true)
})
