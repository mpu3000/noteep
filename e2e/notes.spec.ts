import { close, editor, expect, saved, setup, test } from './app.ts'

test('a formatted note ends up in a readable file and survives a restart', async ({
  page,
  app,
}) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.getByLabel('Title').fill('Nákup: víkend')
  await editor(page).click()
  await page.getByRole('button', { name: 'Bold' }).click()
  await page.keyboard.type('Důležité')
  await page.getByRole('button', { name: 'Bold' }).click()
  await page.keyboard.type(' viz ')
  await page.getByRole('button', { name: 'Link' }).click()
  await page.getByLabel('Web address').fill('example.com')
  await page.getByRole('button', { name: 'Apply' }).click()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Checklist', exact: true }).click()
  await page.keyboard.type('mléko')
  await page.keyboard.press('Enter')
  await page.keyboard.type('chleba')
  await saved(page)

  const body = '**Důležité** viz [example.com](https://example.com)\n\n- [ ] mléko\n- [ ] chleba\n'
  await expect.poll(() => app.onlyBody()).toBe(body)
  expect([...(await app.files()).values()][0]).toContain('title: "Nákup: víkend"')

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await app.stop()
  await app.start()
  await page.reload()
  const card = page.getByRole('article')
  await expect(card.getByRole('heading')).toHaveText('Nákup: víkend')
  await expect(card.locator('.bold')).toHaveText('Důležité')
  await expect(card.getByRole('link')).toHaveAttribute('href', 'https://example.com')
  await expect(card.getByRole('checkbox')).toHaveCount(2)
  expect(await app.onlyBody()).toBe(body)
})

test('a manual edit on the disk shows up after a restart', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('original')
  await saved(page)
  await close(page)
  await app.stop()
  await app.editOnlyFile((source) => source.replace('original', 'edited by hand'))
  await app.start()
  await page.reload()
  await expect(page.getByRole('article')).toContainText('edited by hand')
})

test('a checked item is crossed out and moves to the end after three seconds', async ({
  page,
  app,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await setup(page, app)
  await page.keyboard.press('c')
  await page.getByRole('button', { name: 'Checklist', exact: true }).click()
  await page.keyboard.type('one')
  await page.keyboard.press('Enter')
  await page.keyboard.type('two')
  await page.keyboard.press('Enter')
  await page.keyboard.type('three')

  const items = editor(page).locator('li')
  await items.nth(0).getByRole('checkbox').check()
  await expect(items.nth(0).locator('p')).toHaveCSS('text-decoration-line', 'line-through')
  // Remember whether the move was animated, it is too short to catch otherwise.
  await page.evaluate(() => {
    const watch = () => {
      if (document.querySelectorAll('.ProseMirror li').length > 0) {
        const rows = document.querySelectorAll('.ProseMirror li')
        const moving = [...rows].flatMap((row) => row.getAnimations()).length
        document.body.dataset.moving = String(
          Math.max(moving, Number(document.body.dataset.moving ?? 0)),
        )
      }
      requestAnimationFrame(watch)
    }
    watch()
  })
  await page.waitForTimeout(2000)
  await expect(items.locator('p')).toHaveText(['one', 'two', 'three'])
  await expect(items.locator('p')).toHaveText(['two', 'three', 'one'])
  await expect(page.locator('body')).toHaveAttribute('data-moving', '3')

  // Unchecked again, it returns above the checked ones.
  await items.nth(1).getByRole('checkbox').check()
  await expect(items.locator('p')).toHaveText(['two', 'one', 'three'], { timeout: 6000 })
  await items.nth(2).getByRole('checkbox').uncheck()
  await expect(items.locator('p')).toHaveText(['two', 'three', 'one'], { timeout: 6000 })

  // Closing the note does not wait.
  await items.nth(0).getByRole('checkbox').check()
  await close(page)
  await expect.poll(() => app.onlyBody()).toBe('- [ ] three\n- [x] one\n- [x] two\n')
})

test('Markdown the editor does not know is never lost', async ({ page, app }) => {
  const source = [
    '# Heading',
    '| a | b |\n|---|---|\n| 1 | 2 |',
    '```js\nif (a) {\n\n  run()\n}\n```',
    'use `code` and <b>html</b>',
    '![photo](../attachments/x/y.webp)',
  ].join('\n\n')
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('x')
  await saved(page)
  await close(page)
  await app.stop()
  await app.editOnlyFile((file) => file.replace(/x\n$/, `${source}\n`))
  await app.start()
  await page.reload()

  const before = await app.files()
  await page.getByRole('button', { name: /^Open note/ }).click({ position: { x: 40, y: 4 } })
  await expect(editor(page)).toContainText('# Heading')
  await page.waitForTimeout(1500)
  await close(page)
  expect(await app.files()).toEqual(before)

  await page.getByRole('button', { name: /^Open note/ }).click({ position: { x: 40, y: 4 } })
  await editor(page).press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('added')
  await saved(page)
  await expect.poll(() => app.onlyBody()).toBe(`${source}\n\nadded\n`)
})

test('dangerous content stays harmless', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('x')
  await saved(page)
  await close(page)
  await app.stop()
  await app.editOnlyFile((file) =>
    file.replace(
      /x\n$/,
      '<img src=x onerror="window.hacked=1"> [a](javascript:window.hacked=1) ![](https://tracker.example/a.png)\n',
    ),
  )
  await app.start()
  await page.reload()
  const outside: string[] = []
  page.on('request', (request) => {
    if (!request.url().startsWith(app.url)) outside.push(request.url())
  })
  await expect(page.getByRole('article')).toContainText('onerror')
  await page.getByRole('button', { name: /^Open note/ }).click({ position: { x: 40, y: 4 } })
  await expect(editor(page)).toContainText('onerror')
  await expect(page.locator('img, a[href^="javascript"]')).toHaveCount(0)
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false)
  expect(outside).toEqual([])
})

test('a file with damaged frontmatter is shown with a warning, read-only', async ({
  page,
  app,
}) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('important text')
  await saved(page)
  await close(page)
  await app.stop()
  await app.editOnlyFile((source) => source.replace('title:', 'title: [broken'))
  const before = await app.files()
  await app.start()
  await page.reload()
  await expect(page.getByRole('article')).toContainText('damaged frontmatter')
  await page.getByRole('button', { name: /^Open note/ }).click({ position: { x: 40, y: 4 } })
  await expect(page.getByRole('dialog')).toContainText('important text')
  await expect(editor(page)).toHaveCount(0)
  expect(await app.files()).toEqual(before)
})

test('deleting, the back button and empty notes', async ({ page, app }) => {
  await setup(page, app)
  await page.getByRole('button', { name: 'Take a note…' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await app.files()).size).toBe(0)

  await page.keyboard.press('c')
  await page.keyboard.type('to delete')
  await close(page)
  await page.getByRole('article').hover()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByRole('article')).toHaveCount(0)
  // The file stays, marked as deleted.
  await expect.poll(async () => [...(await app.files()).values()][0]).toMatch(/trashed_at: \d{4}-/)
})

test('a new line starts without bold and italic', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.press('Control+b')
  await page.keyboard.type('bold')
  await page.keyboard.press('Enter')
  await page.keyboard.type('plain')
  await page.keyboard.press('Control+i')
  await page.keyboard.type('italic')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('plain')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Checklist', exact: true }).click()
  await page.keyboard.press('Control+b')
  await page.keyboard.type('bold')
  await page.keyboard.press('Enter')
  await page.keyboard.type('plain')
  await expect
    .poll(() => app.onlyBody())
    .toBe('**bold**\n\nplain*italic*\nplain\n\n- [ ] **bold**\n- [ ] plain\n')
})

test('notes in the background stand still while one is edited', async ({ page, app }) => {
  await setup(page, app)
  for (const name of ['first', 'second', 'third']) {
    await page.keyboard.press('c')
    await page.keyboard.type(name)
    await close(page)
    await expect(page.getByRole('article').first()).toHaveText(new RegExp(name))
  }
  const places = () =>
    page
      .locator('article')
      .evaluateAll((cards) =>
        cards.map((card) => [card.textContent!.trim(), card.getBoundingClientRect().toJSON()]),
      )
  await page.getByRole('button', { name: 'Open note first' }).click()
  const before = await places()
  await editor(page).press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('more text')
  await saved(page)
  expect(await places()).toEqual(before)
  await close(page)
  await expect(page.locator('article').first()).toContainText('more text')
})

test('links show a hand cursor', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('https://example.com ')
  await expect(editor(page).getByRole('link')).toHaveCSS('cursor', 'pointer')
  await close(page)
  await expect(page.getByRole('article').getByRole('link')).toHaveCSS('cursor', 'pointer')
})

test('checklist items can be moved by the handle and by keyboard', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await editor(page).click()
  await page.getByRole('button', { name: 'Checklist', exact: true }).click()
  await page.keyboard.type('one')
  await page.keyboard.press('Enter')
  await page.keyboard.type('two')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.type('under')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.type('three')

  const items = () =>
    editor(page)
      .locator('li')
      .evaluateAll((all) => all.map((item) => item.querySelector('p')!.textContent))
  const item = (name: string) => editor(page).locator('li', { hasText: name }).last()
  const pick = async (name: string) => {
    await item(name).hover({ position: { x: 60, y: 10 } })
    const grip = item(name).locator('> .grip')
    await expect(grip).toHaveCSS('opacity', '1')
    const box = (await grip.boundingBox())!
    await page.mouse.move(box.x + 9, box.y + 10)
    await page.mouse.down()
  }
  const drag = async (name: string, by: number) => {
    await pick(name)
    const box = (await item(name).boundingBox())!
    await page.mouse.move(box.x, box.y + 10 + by, { steps: 8 })
  }

  await drag('one', 60)
  await page.mouse.up()
  expect(await items()).toEqual(['two', 'under', 'one', 'three'])
  await page.keyboard.press('ControlOrMeta+z')
  expect(await items()).toEqual(['one', 'two', 'under', 'three'])

  // Escape puts it back and the note stays open.
  await drag('three', -100)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await items()).toEqual(['one', 'two', 'under', 'three'])
  await expect(page.getByRole('dialog')).toBeVisible()

  // A nested item goes with the one above it.
  await item('three').getByText('three').click()
  await page.keyboard.press('Alt+ArrowUp')
  await page.keyboard.press('Alt+ArrowUp')
  await page.keyboard.type('!')
  expect(await items()).toEqual(['three!', 'one', 'two', 'under'])

  // An item that was checked and then moved stays where the user has put it.
  await item('one').getByRole('checkbox').check()
  await drag('one', -60)
  await page.mouse.up()
  expect(await items()).toEqual(['one', 'three!', 'two', 'under'])
  await page.waitForTimeout(3500)
  expect(await items()).toEqual(['one', 'three!', 'two', 'under'])
  await saved(page)
  await close(page)
  const boxes = page.getByRole('article').getByRole('checkbox')
  expect(
    await boxes.evaluateAll((all) => all.map((box) => box.getAttribute('aria-label'))),
  ).toEqual(['one', 'three!', 'two', 'under'])
})

test('a card shows only the start of a long note', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await editor(page).click()
  await page.getByRole('button', { name: 'Checklist', exact: true }).click()
  await page.keyboard.insertText('item 1')
  for (let index = 2; index <= 14; index++) {
    await page.keyboard.press('Enter')
    await page.keyboard.insertText(`item ${index}`)
  }
  await close(page)
  const card = page.getByRole('article')
  await expect(card.getByRole('checkbox')).toHaveCount(10)
  await expect(card.getByText('+ 4', { exact: true })).toBeVisible()
  // A word from the hidden part is still found and shown.
  await page.getByRole('searchbox').fill('item 13')
  await expect(card.getByText('item 13')).toBeVisible()
  await card.getByRole('checkbox', { name: 'item 13' }).check()
  await page.getByRole('searchbox').fill('')
  await card.click({ position: { x: 150, y: 10 } })
  await expect(page.getByRole('dialog').getByRole('checkbox', { name: 'item 13' })).toBeChecked()
})

test('an empty line keeps two lists apart', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('- [ ] milk')
  await page.keyboard.press('Enter')
  await page.keyboard.type('bread')
  // The first Enter makes an item, the second one leaves the list, the third one adds a line.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter')
  await page.keyboard.type('- [ ] nails')
  const lists = editor(page).locator('ul')
  await expect(lists).toHaveCount(2)
  await saved(page)
  await close(page)

  await expect(page.getByRole('article').locator('ul')).toHaveCount(2)
  await page.reload()
  await page.getByRole('button', { name: /^Open note/ }).click()
  await expect(lists).toHaveCount(2)
  await expect(lists.first().getByRole('listitem')).toHaveCount(2)
})
