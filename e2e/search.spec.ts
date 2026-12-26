import type { Page } from '@playwright/test'
import { newId } from '../shared/ids.ts'
import { close, expect, saved, setup, test, type App } from './app.ts'

const field = (page: Page) => page.getByRole('searchbox', { name: 'Search' })
const cards = (page: Page) => page.getByRole('article')

const prepare = async (page: Page, app: App) => {
  await setup(page, app)
  const add = (title: string, body: string, meta = {}) =>
    page.request.put(`${app.url}/api/notes/${newId()}`, {
      data: { content: { title, body, baseHash: null }, meta },
      headers: { Origin: app.url },
    })
  await add('Nákup', '- [ ] mléko\n- [ ] žluťoučký sýr', { labels: ['Home'] })
  await add('Sýry', 'recept', { archived: true })
  await add('Práce', 'sýr na poradu', { labels: ['Work'], color: 'red' })
  await add('Smazané', 'sýr', { trashedAt: new Date().toISOString() })
  await page.reload()
  await expect(cards(page)).toHaveCount(2)
}

test('search shows results while typing, without accents', async ({ page, app }) => {
  await prepare(page, app)
  await page.keyboard.press('Control+k')
  await expect(field(page)).toBeFocused()
  await page.keyboard.type('syr')
  await expect(cards(page)).toHaveCount(3)
  // Archived notes are among the results, but apart. The trash is not.
  await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
  await expect(page.getByText('Smazané')).toHaveCount(0)
  await page.keyboard.type(' zlutoucky')
  await expect(cards(page)).toHaveCount(1)
  await page.keyboard.type('xyz')
  await expect(page.getByText('Nothing found')).toBeVisible()
  await page.getByRole('button', { name: 'Clear the search' }).click()
  await expect(cards(page)).toHaveCount(2)
  await page.keyboard.type('syr')
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveValue('')
  await expect(cards(page)).toHaveCount(2)
})

test('search combines with a label, a color and the trash', async ({ page, app }) => {
  await prepare(page, app)
  const menu = page.getByRole('navigation')
  await field(page).fill('syr')
  await menu.getByRole('link', { name: 'Work' }).click()
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText('Práce')
  await expect(field(page)).toHaveAttribute('placeholder', 'Search in Work')
  await menu.getByRole('link', { name: 'Red' }).click()
  await expect(cards(page)).toHaveCount(1)
  await field(page).fill('nakup')
  await expect(page.getByText('Nothing found')).toBeVisible()
  await field(page).fill('syr')
  await menu.getByRole('link', { name: 'Trash' }).click()
  await expect(cards(page)).toContainText('Smazané')
  await menu.getByRole('link', { name: 'All notes' }).click()
  await expect(field(page)).toHaveValue('')
  await expect(cards(page)).toHaveCount(2)
})

test('results stay while a found note is edited', async ({ page, app }) => {
  await prepare(page, app)
  await field(page).fill('mleko')
  await cards(page).getByRole('button', { name: 'Nákup' }).click()
  await page.getByRole('dialog').getByLabel('Title').fill('Changed')
  await saved(page)
  await close(page)
  await expect(field(page)).toHaveValue('mleko')
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText('Changed')
})

test('a new note ends the search, settings too', async ({ page, app }) => {
  await prepare(page, app)
  await field(page).fill('mleko')
  await page.keyboard.press('Enter')
  await page.keyboard.press('c')
  await page.keyboard.type('new note')
  await saved(page)
  await close(page)
  await expect(cards(page)).toHaveCount(3)
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByLabel('Appearance')).toBeVisible()
  await field(page).fill('mleko')
  await expect(cards(page)).toHaveCount(1)
})

test('on a phone the search is in the header and a problem still shows', async ({ page, app }) => {
  await page.setViewportSize({ width: 360, height: 700 })
  await setup(page, app)
  await expect(field(page)).toBeInViewport()
  // Nothing is wider than the page.
  const extra = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement
    return scrollWidth - clientWidth
  })
  expect(extra).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: 'Take a note…' }).click()
  await app.stop()
  await page.keyboard.type('text')
  await expect(page.getByRole('dialog').getByText('Offline, waiting to be sent (1)')).toBeVisible()
  await close(page)
  await expect(page.getByText('Offline, waiting to be sent (1)')).toBeInViewport()
  await app.start()
  await saved(page)
})

test('found words are highlighted on cards, not in the open note', async ({ page, app }) => {
  await prepare(page, app)
  const lines = Array.from({ length: 40 }, (_, i) => `- [ ] item ${i}`).join('\n')
  await page.request.put(`${app.url}/api/notes/${newId()}`, {
    data: { content: { title: 'Long', body: `${lines}\n- [ ] sýr niva`, baseHash: null } },
    headers: { Origin: app.url },
  })
  await page.reload()
  await expect(page.locator('mark')).toHaveCount(0)
  await field(page).fill('syr')
  await expect(page.locator('mark')).toHaveText(['sýr', 'sýr', 'sýr', 'Sýr'], { ignoreCase: true })

  // A long note shows the place with the word and its checkbox still works.
  const long = cards(page).filter({ hasText: 'Long' })
  await expect(long).toContainText('sýr niva')
  await expect(long).not.toContainText('item 0')
  await long.getByRole('checkbox', { name: 'sýr niva' }).check()
  await saved(page)
  const files = [...(await app.files()).values()].join()
  expect(files).toContain('- [x] sýr niva')

  await long.getByRole('button', { name: 'Open note Long' }).click()
  await expect(page.getByRole('dialog')).toContainText('sýr niva')
  await expect(page.getByRole('dialog').locator('mark')).toHaveCount(0)
})
