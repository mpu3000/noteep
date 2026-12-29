import { devices, type Page } from '@playwright/test'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { close, editor, expect, saved, setup, test, type App } from './app.ts'

const picture = async (background: string) => ({
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: await sharp({ create: { width: 600, height: 300, channels: 3, background } })
    .png()
    .toBuffer(),
})
const images = (page: Page) => editor(page).locator('img:not(.ProseMirror-separator, .upload)')
const stored = async (app: App) => {
  const [user] = await readdir(join(app.dataDir, 'users'))
  const dir = join(app.dataDir, 'users', user!, 'attachments')
  const folders = await readdir(dir).catch(() => [])
  return Object.fromEntries(
    await Promise.all(folders.map(async (id) => [id, (await readdir(join(dir, id))).sort()])),
  ) as Record<string, string[]>
}
/** Pastes or drops a file the way a browser does it. */
const give = async (page: Page, type: 'paste' | 'drop', file: { name: string; buffer: Buffer }) =>
  editor(page).evaluate(
    async (element, [type, name, data]) => {
      // The editor learns about a moved cursor a moment later, which nobody is faster than.
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)))
      const transfer = new DataTransfer()
      const bytes = Uint8Array.from(atob(data!), (char) => char.charCodeAt(0))
      transfer.items.add(new File([bytes], name!))
      const box = element.getBoundingClientRect()
      const options = { bubbles: true, cancelable: true }
      const place = { clientX: box.left + 30, clientY: box.top + 10 }
      element.dispatchEvent(
        type === 'paste'
          ? new ClipboardEvent('paste', { ...options, clipboardData: transfer })
          : new DragEvent('drop', { ...options, ...place, dataTransfer: transfer }),
      )
    },
    [type, file.name, file.buffer.toString('base64')],
  )

test('images between paragraphs survive a restart', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('before')
  await page.getByLabel('Add image').setInputFiles([await picture('red'), await picture('blue')])
  await expect(images(page)).toHaveCount(2)
  await page.keyboard.type('after')
  await saved(page)
  await expect
    .poll(() => app.onlyBody())
    .toMatch(
      /^before\n\n!\[\]\(\.\.\/attachments\/\w+\/\w+\.webp\)\n\n!\[\]\(\S+\.webp\)\n\nafter\n$/,
    )
  await close(page)
  await app.stop()
  await app.start()
  await page.reload()
  const thumbnails = page.getByRole('article').locator('img')
  await expect(thumbnails).toHaveCount(2)
  await expect
    .poll(() => thumbnails.last().evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(400)
  await page.getByRole('article').click()
  await expect(images(page)).toHaveCount(2)
  await expect
    .poll(() =>
      images(page)
        .first()
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBe(600)
})

test('a card shows four images and the number of others', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  const colors = ['red', 'blue', 'green', 'gray', 'pink', 'black']
  await page
    .getByLabel('Add image')
    .setInputFiles(await Promise.all(colors.map((color) => picture(color))))
  await expect(images(page)).toHaveCount(6)
  await saved(page)
  await close(page)
  await expect(page.getByRole('article').locator('img')).toHaveCount(4)
  await expect(page.getByRole('article').getByText('+2')).toBeVisible()
  // Without a text there is nothing under the photos.
  const bottom = async (selector: string) =>
    page
      .locator(selector)
      .last()
      .evaluate((element) => element.getBoundingClientRect().bottom)
  expect((await bottom('article')) - (await bottom('article img'))).toBeLessThan(3)
  const { x, y } = (await page.getByRole('article').locator('img').first().boundingBox())!
  await page.mouse.click(x + 40, y + 40)
  await expect(images(page)).toHaveCount(6)
})

test('a text can be added to a note with only a photo', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.getByLabel('Add image').setInputFiles(await picture('red'))
  await expect(images(page)).toHaveCount(1)
  await saved(page)
  await close(page)
  const before = await app.onlyBody()
  await page.reload()
  await page.getByRole('article').click()
  const line = editor(page).locator('p')
  await expect(line).toHaveCount(1)
  await expect(editor(page).locator('.ProseMirror-selectednode')).toHaveCount(0)
  // Opening changes nothing.
  await close(page)
  expect(await app.onlyBody()).toBe(before)
  await page.getByRole('article').click()
  await line.click()
  await page.keyboard.type('a text')
  await saved(page)
  await expect.poll(() => app.onlyBody()).toBe(`${before.trimEnd()}\n\na text\n`)
})

test('a card shows a phone screenshot with a blank middle', async ({ page, app }) => {
  const bar = await sharp({ create: { width: 390, height: 100, channels: 3, background: 'black' } })
    .png()
    .toBuffer()
  const buffer = await sharp({
    create: { width: 390, height: 844, channels: 3, background: 'white' },
  })
    .composite([{ input: bar, top: 0, left: 0 }])
    .png()
    .toBuffer()
  await setup(page, app)
  await page.keyboard.press('c')
  const file = { name: 'a.png', mimeType: 'image/png', buffer }
  await page.getByLabel('Add image').setInputFiles(file)
  await expect(images(page)).toHaveCount(1)
  await saved(page)
  await close(page)
  const image = page.getByRole('article').locator('img')
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(390)
  await page.mouse.move(0, 0)
  const { data, info } = await sharp(await image.screenshot())
    .raw()
    .toBuffer({ resolveWithObject: true })
  // The dark bar at the top of the screenshot is visible on the card.
  const pixel = (20 * info.width + Math.floor(info.width / 2)) * info.channels
  expect(data[pixel]).toBeLessThan(40)
  // Nothing is cut off at the bottom.
  const box = (await image.boundingBox())!
  expect(box.height / box.width).toBeCloseTo(844 / 390, 1)
  // On a phone it leaves room for other notes.
  await page.setViewportSize({ width: 390, height: 800 })
  await expect.poll(async () => (await image.boundingBox())!.height).toBe(480)
})

test('a card shows the full image when its thumbnail is missing', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.getByLabel('Add image').setInputFiles(await picture('red'))
  await expect(images(page)).toHaveCount(1)
  await saved(page)
  await page.route('**/thumb_*', (route) => route.fulfill({ status: 404 }))
  await close(page)
  const image = page.getByRole('article').locator('img')
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(600)
})

test('an image can be pasted and dropped into the middle of a text', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('onetwo')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
  await give(page, 'paste', await picture('red'))
  await expect(images(page)).toHaveCount(1)
  await expect.poll(() => app.onlyBody()).toMatch(/^one\n\n!\[\]\(\S+\)\n\ntwo\n$/)
  await give(page, 'drop', await picture('blue'))
  await expect(images(page)).toHaveCount(2)
})

test('an image opens on the whole screen, typing then continues behind it', async ({
  page,
  app,
}) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.getByLabel('Add image').setInputFiles(await picture('red'))
  await images(page).click()
  const viewer = page.getByRole('dialog', { name: 'Image' })
  await expect(viewer).toBeVisible()
  // Also the place of a scrollbar, which no window covers.
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(0, 0, 0)')
  await page.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)
  await page.keyboard.type('caption')
  await expect.poll(() => app.onlyBody()).toMatch(/^!\[\]\(\S+\)\n\ncaption\n$/)
  await images(page).click()
  await viewer.getByRole('button', { name: 'Remove image' }).click()
  await expect.poll(() => app.onlyBody()).toBe('caption\n')
})

test('an image is not lost when the note closes during the upload', async ({ page, app }) => {
  await setup(page, app)
  await page.route('**/attachments/*', async (route) => {
    if (route.request().method() === 'PUT') await new Promise((done) => setTimeout(done, 700))
    await route.continue()
  })
  await page.keyboard.press('c')
  await page.keyboard.type('text')
  await page.getByLabel('Add image').setInputFiles(await picture('red'))
  await expect(page.getByAltText('Uploading image…')).toBeVisible()
  await close(page)
  await expect.poll(() => app.onlyBody()).toMatch(/^text\n\n!\[\]\(\S+\)\n$/)
})

test('an unsupported file is refused with an explanation', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('text')
  await give(page, 'paste', { name: 'photo.heic', buffer: Buffer.from('\0\0\0 ftypheic') })
  await expect(page.getByText('Supported formats are JPEG, PNG, WebP and GIF.')).toBeVisible()
  await expect(page.getByAltText('Uploading image…')).toHaveCount(0)
  await expect(editor(page)).toHaveText('text')
})

test('an image pasted to another note is copied there', async ({ page, app, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('original')
  await page.getByLabel('Add image').setInputFiles(await picture('red'))
  await expect(images(page)).toHaveCount(1)
  await saved(page)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+c')
  await close(page)
  await page.keyboard.press('c')
  await page.keyboard.press('Control+v')
  await expect(images(page)).toHaveCount(1)
  await expect.poll(async () => Object.keys(await stored(app)).length).toBe(2)
  await saved(page)
  await expect
    .poll(async () =>
      [...(await app.files())].every(([path, source]) => {
        const id = /(\w+)\.md$/.exec(path)![1]!
        return source.includes(`../attachments/${id}/`)
      }),
    )
    .toBe(true)
})

test('a new image is shown whole from the first moment and does not blink', async ({
  page,
  app,
}) => {
  await setup(page, app)
  await page.keyboard.press('c')
  // What each frame shows: nothing, or an image that has its size already.
  await editor(page).evaluate((element) => {
    const seen: string[] = []
    const watch = () => {
      const shown = [...element.querySelectorAll('img')].filter(
        (img) => !img.hidden && !img.matches('.ProseMirror-separator'),
      )
      const sizes = shown.map((img) => `${img.naturalWidth}, ${img.clientHeight > 0}`).join(' ')
      if (seen.at(-1) !== sizes) seen.push(sizes)
      document.body.dataset.seen = JSON.stringify(seen)
      requestAnimationFrame(watch)
    }
    watch()
  })
  // The network is slower than the eye.
  await page.route('**/attachments/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500))
    await route.continue()
  })
  await page.getByLabel('Add image').setInputFiles(await picture('red'))
  await expect(images(page)).toHaveCount(1)
  await saved(page)
  const { width } = await sharp((await picture('red')).buffer).metadata()
  expect(JSON.parse((await page.locator('body').getAttribute('data-seen'))!)).toEqual([
    '',
    `${width}, true`,
  ])
})

test.describe('on an iPhone', () => {
  // The editor treats it differently.
  const { userAgent, viewport } = devices['iPhone 13']!
  test.use({ userAgent, viewport, hasTouch: true, isMobile: true })

  test('typing continues under a photo added to an empty note', async ({ page, app }) => {
    await setup(page, app)
    await page.getByRole('button', { name: 'Take a note…' }).tap()
    await page.getByLabel('Add image').setInputFiles(await picture('red'))
    await expect(images(page)).toHaveCount(1)
    // The browser draws the cursor first, and remembers where.
    await saved(page)
    await page.keyboard.type('under')
    await saved(page)
    await expect.poll(() => app.onlyBody()).toMatch(/^!\[\]\(\S+\)\n\nunder\n$/)
  })
})
