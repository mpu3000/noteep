import type { APIResponse, Page } from '@playwright/test'
import sharp from 'sharp'
import { attachmentPath, attachmentUrl, newAttachmentFile } from '../shared/attachments.ts'
import { newId } from '../shared/ids.ts'
import { editor, expect, saved, setup, test, type App } from './app.ts'

const history = (page: Page) => page.getByRole('dialog', { name: 'History' })
const openHistory = (page: Page) => page.getByTitle('History').click()
const showOldest = (page: Page) =>
  history(page).getByRole('listitem').getByRole('button').last().click()

/** Saves texts of one note one after another, without the delays of typing. */
const write = async (page: Page, app: App, id: string, bodies: string[]) => {
  const headers = { Origin: app.url }
  let baseHash: string | null = null
  for (const body of bodies) {
    const data = { content: { title: 'Trip', body, baseHash } }
    const response: APIResponse = await page.request.put(`${app.url}/api/notes/${id}`, {
      data,
      headers,
    })
    baseHash = (await response.json()).hash
  }
  await page.reload()
  await page.getByRole('article').getByRole('button', { name: 'Trip' }).click()
}

test('an older version can be shown and restored with its image', async ({ page, app }) => {
  await setup(page, app)
  const id = newId()
  const ref = { noteId: id, file: newAttachmentFile() }
  const data = await sharp({ create: { width: 60, height: 30, channels: 3, background: 'red' } })
    .png()
    .toBuffer()
  await page.request.put(app.url + attachmentUrl(ref), { data, headers: { Origin: app.url } })
  const old = `- [ ] tent\n- [ ] food\n\n![](${attachmentPath(ref)})`
  await write(page, app, id, [old, '- [ ] tent\n- [ ] map'])

  await openHistory(page)
  const dialog = history(page)
  // The note as it is now is the first one.
  const versions = dialog.getByRole('listitem').getByRole('button')
  await expect(versions).toHaveCount(2)
  await expect(versions.first()).toContainText('Current')
  await expect(versions.last()).not.toContainText('Current')
  await expect(dialog.getByText('map')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Restore this version' })).toBeDisabled()
  await versions.last().click()
  await expect(dialog.getByText('food')).toBeVisible()
  const loaded = (img: HTMLImageElement) => img.naturalWidth
  await expect.poll(() => dialog.locator('img').evaluate(loaded)).toBe(60)
  await expect(dialog.getByText('map')).toHaveCount(0)
  await expect(dialog.getByText('tent')).toBeVisible()

  await dialog.getByRole('button', { name: 'Restore this version' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Version restored')).toBeVisible()
  await expect(editor(page)).toContainText('food')
  await expect(editor(page).locator('img:not(.ProseMirror-separator)')).toHaveCount(1)
  await expect.poll(() => app.onlyBody()).toBe(`${old}\n`)

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => app.onlyBody()).toBe('- [ ] tent\n- [ ] map\n')
  await expect(editor(page)).toContainText('map')
  await openHistory(page)
  await versions.last().click()
  await dialog.getByRole('button', { name: 'Restore this version' }).click()
  await expect(dialog).toHaveCount(0)

  // The replaced text is now the newest version.
  await openHistory(page)
  await expect(versions).toHaveCount(5)
  await expect(versions.nth(1)).toHaveText(/^Today [\d:]+ [AP]M\s*$/)
  await versions.nth(1).click()
  await expect(dialog.getByText('map')).toBeVisible()
  // The one that was restored stands out.
  await expect(versions.nth(1)).not.toHaveCSS('font-weight', '700')
  await expect(versions.last()).toHaveCSS('font-weight', '700')
  await versions.last().click()
  await expect(dialog.getByRole('button', { name: 'Restore this version' })).toBeDisabled()
})

test('closing versions keeps the note open and unsaved text is saved first', async ({
  page,
  app,
}) => {
  await setup(page, app)
  await write(page, app, newId(), ['one', 'two'])
  await editor(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' and more')
  await openHistory(page)
  await showOldest(page)
  await expect(history(page).getByText('one', { exact: true })).toBeVisible()
  await saved(page)
  expect(await app.onlyBody()).toBe('two and more\n')
  await page.keyboard.press('Escape')
  await expect(history(page)).toHaveCount(0)
  await expect(editor(page)).toHaveText('two and more')

  await openHistory(page)
  await showOldest(page)
  await expect(history(page).getByText('one', { exact: true })).toBeVisible()
  await app.stop()
  await history(page).getByRole('button', { name: 'Restore this version' }).click()
  await expect(history(page).getByRole('alert')).toContainText('Cannot reach the server')
  await app.start()
  await history(page).getByRole('button', { name: 'Restore this version' }).click()
  await expect(editor(page)).toHaveText('one')
})

test('a new note says that it has no versions yet', async ({ page, app }) => {
  await setup(page, app)
  await write(page, app, newId(), ['one'])
  await openHistory(page)
  await expect(history(page).getByText('There are no older versions yet.')).toBeVisible()
})
