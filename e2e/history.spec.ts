import type { APIResponse, Page } from '@playwright/test'
import sharp from 'sharp'
import { attachmentPath, attachmentUrl, newAttachmentFile } from '../shared/attachments.ts'
import { newId } from '../shared/ids.ts'
import { editor, expect, saved, setup, test, type App } from './app.ts'

const history = (page: Page) => page.getByRole('dialog', { name: 'Older versions' })
const openHistory = (page: Page) => page.getByTitle('Older versions').click()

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

test('an older version can be compared and restored with its image', async ({ page, app }) => {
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
  await expect(dialog.getByRole('listitem').getByRole('button')).toHaveCount(1)
  await expect(dialog.locator('.added')).toHaveCount(2)
  await expect(dialog.locator('.added').first()).toContainText('food')
  await expect(dialog.locator('.removed')).toHaveText(/−\s*map/)
  const loaded = (img: HTMLImageElement) => img.naturalWidth
  await expect.poll(() => dialog.locator('img').evaluate(loaded)).toBe(60)
  await dialog.getByLabel('Compare with the current note').uncheck()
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
  await dialog.getByRole('listitem').getByRole('button').last().click()
  await dialog.getByRole('button', { name: 'Restore this version' }).click()
  await expect(dialog).toHaveCount(0)

  // The replaced text is now the newest version.
  await openHistory(page)
  // The choice from the first time is still there.
  const compare = dialog.getByLabel('Compare with the current note')
  await expect(compare).not.toBeChecked()
  await compare.check()
  await expect(dialog.getByRole('listitem').getByRole('button')).toHaveCount(4)
  await expect(dialog.getByRole('listitem').first()).toHaveText(/^Today .*\+1\s*−2$/)
  await expect(dialog.locator('.added')).toHaveText(/\+\s*map/)
  // The one that was restored stands out.
  const versions = dialog.getByRole('listitem').getByRole('button')
  await expect(versions.nth(0)).not.toHaveCSS('font-weight', '700')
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
  await expect(history(page).locator('.removed')).toContainText('two and more')
  await saved(page)
  await page.keyboard.press('Escape')
  await expect(history(page)).toHaveCount(0)
  await expect(editor(page)).toHaveText('two and more')

  await openHistory(page)
  await expect(history(page).locator('.added')).toContainText('one')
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
