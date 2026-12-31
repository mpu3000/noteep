import type { Page } from '@playwright/test'
import { close, editor, expect, saved, setup, signIn, test } from './app.ts'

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
const answer = (page: Page, name: string) =>
  page.getByRole('alertdialog').getByRole('button', { name }).click()
const menu = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('link', { name, exact: true }).click()
const file = async (app: { files(): Promise<Map<string, string>> }, text: string) =>
  [...(await app.files()).values()].find((source) => source.includes(text)) ?? ''

test('an empty app says where notes can come from', async ({ page, app }) => {
  await setup(page, app)
  await page.getByRole('link', { name: 'Import from Google Keep' }).click()
  await expect(page.getByRole('button', { name: 'Choose ZIP' })).toBeVisible()
  await menu(page, 'All notes')
  await write(page, 'note')
  await expect(page.getByRole('link', { name: 'Import from Google Keep' })).toHaveCount(0)
})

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
  await expect(page.getByText('Notes you archive will be here')).toBeVisible()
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

  await page.getByRole('button', { name: 'Edit label' }).click()
  const name = page.getByRole('textbox', { name: 'Name of the label' })
  await expect(name).toHaveValue('Shop / <b>50%</b>')
  await page.keyboard.type('Nothing')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shop / <b>50%</b>')
  // The name and the icon start it too.
  await page.locator('.title .mark').click()
  await expect(name).toBeFocused()
  await page.keyboard.press('Escape')
  await page.getByRole('heading', { level: 1 }).click()
  await expect(name).toBeFocused()
  await page.keyboard.type('Groceries')
  // Leaving the field saves it.
  await page.mouse.click(700, 600)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Groceries')
  await expect(page.getByRole('article')).toHaveCount(2)
  await expect.poll(() => file(app, 'bread')).toContain('Groceries')

  await page.getByRole('button', { name: 'Edit label' }).click()
  await page.getByRole('button', { name: 'Delete label' }).click()
  await answer(page, 'Cancel')
  await expect(name).toBeVisible()
  await page.getByRole('button', { name: 'Delete label' }).click()
  await answer(page, 'Delete label')
  await expect(page.getByRole('article')).toHaveCount(3)
  await expect.poll(() => file(app, 'bread')).not.toContain('Groceries')
})

test('a label can be made in the menu without a note', async ({ page, app }) => {
  await setup(page, app)
  const link = (name: string) =>
    page.getByRole('navigation').getByRole('link', { name, exact: true })
  const add = page.getByRole('navigation').getByRole('button', { name: 'New label' })
  const field = page.getByRole('navigation').getByRole('textbox', { name: 'New label' })
  // Until there is a label, the line is always seen. Later only under the mouse.
  await expect(add).toHaveCSS('opacity', '1')
  await add.click()
  await expect(field).toBeFocused()
  await page.keyboard.type('Trips')
  await page.keyboard.press('Enter')
  await expect(link('Trips')).toBeFocused()
  await page.mouse.move(600, 400)
  await expect(add).toHaveCSS('opacity', '0')
  await add.hover()
  await expect(add).toHaveCSS('opacity', '1')

  // Escape throws the text away, leaving the field saves it.
  await add.click()
  await page.keyboard.type('Nothing')
  await page.keyboard.press('Escape')
  await expect(add).toBeFocused()
  await add.click()
  await expect(field).toHaveValue('')
  await page.keyboard.type('Bills')
  await link('All notes').click()
  await expect(link('Bills')).toBeVisible()
  await expect(link('Nothing')).toHaveCount(0)
  // Without the server the text stays for another try.
  await page.context().setOffline(true)
  await add.click()
  await page.keyboard.type('Later')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status').filter({ hasText: /./ }).first()).toBeVisible()
  await expect(field).toHaveValue('Later')
  await page.context().setOffline(false)
  await page.keyboard.press('Escape')

  await page.reload()
  await link('Trips').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trips')

  // A note written there has it, and the label stays without the note too.
  await write(page, 'pack')
  await expect.poll(() => file(app, 'pack')).toContain('labels: [Trips]')
  await act(page, 'pack', 'Delete')
  await expect(page.getByRole('article')).toHaveCount(0)
  await expect(link('Trips')).toBeVisible()

  await page.getByRole('button', { name: 'Edit label' }).click()
  const name = page.getByRole('textbox', { name: 'Name of the label' })
  await name.fill('Travel')
  // The server keeps the list of such labels, so without it nothing changes.
  await page.context().setOffline(true)
  await page.keyboard.press('Enter')
  await expect(page.getByText('Cannot reach the server')).toBeVisible()
  await expect(name).toHaveValue('Travel')
  await expect(link('Trips')).toBeVisible()
  await page.context().setOffline(false)
  await page.keyboard.press('Enter')
  await expect(link('Travel')).toBeVisible()
  await expect(link('Trips')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Edit label' })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Delete label' }).click()
  await answer(page, 'Delete label')
  await expect(link('Travel')).toHaveCount(0)
  await page.reload()
  await expect(link('All notes')).toBeVisible()
  await expect(link('Travel')).toHaveCount(0)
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
  await expect(page.getByRole('button', { name: 'Edit label' })).toHaveCount(0)
  await menu(page, 'Work')
  await page.getByRole('button', { name: 'Edit label' }).click()
  const field = page.getByRole('textbox', { name: 'Name of the label' })
  await field.fill('home')
  await page.keyboard.press('Enter')
  await answer(page, 'Cancel')
  await expect(field).toHaveValue('Work')
  await field.fill('home')
  await page.keyboard.press('Enter')
  await answer(page, 'Join labels')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home')
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Work' })).toHaveCount(0)
  await expect.poll(() => file(app, 'note Work')).toContain('Home')
})

test('an open note shows when it was saved, the list only a problem', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.keyboard.type('text')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Saving…')).toBeVisible()
  await expect(dialog.getByText(/^Saved \d+:\d\d/)).toBeVisible()
  await expect(page.locator('header')).toHaveText('noteep')
  await app.stop()
  await page.keyboard.type(' more')
  await expect(page.getByRole('dialog').getByText('Offline, waiting to be sent (1)')).toBeVisible()
  await app.start()
  await saved(page)
})

test('the new note button is in the middle of a wide screen', async ({ page, app }) => {
  await page.setViewportSize({ width: 2560, height: 900 })
  await setup(page, app)
  const middle = await page.getByRole('button', { name: 'Take a note…' }).evaluate((button) => {
    // The whole field, with the button for a checklist.
    const { left, right } = button.parentElement!.getBoundingClientRect()
    const page = document.querySelector('main')!.getBoundingClientRect()
    return (left + right - page.left - page.right) / 2
  })
  expect(Math.abs(middle)).toBeLessThan(1)
  // The search is right above it and equally wide.
  const box = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const { left, width } = element.getBoundingClientRect()
      return [Math.round(left), Math.round(width)]
    })
  expect(await box('[role=search]')).toEqual(await box('main .new'))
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
  // The same color again removes it.
  await act(page, 'colored', 'Color')
  await page.getByRole('group', { name: 'Color' }).getByRole('button', { name: 'Teal' }).click()
  await expect.poll(() => file(app, 'colored')).toContain('color: default')
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'noteep' }).click()
  await expect(page.getByRole('article')).toHaveCount(2)
  // The menu offers only colors in use.
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Red' })).toHaveCount(0)
})

test('a color can have a name', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'colored')
  await act(page, 'colored', 'Color')
  const picker = page.getByRole('group', { name: 'Color', exact: true })
  await picker.getByRole('button', { name: 'Teal' }).click()
  await page.keyboard.press('Escape')
  await menu(page, 'Teal')
  const rename = async (name: string) => {
    await page.getByRole('heading', { level: 1 }).click()
    await page.getByRole('textbox', { name: 'Name of the color' }).fill(name)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name.trim())
  }
  await rename('  Urgent ')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Urgent' })).toBeVisible()
  await expect(page.getByRole('navigation').getByText('Urgent')).toBeVisible()
  await act(page, 'colored', 'Color')
  await expect(picker.getByRole('button', { name: 'Urgent' })).toHaveText('Urgent')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Name color' }).click()
  await page.getByRole('button', { name: 'Remove name' }).click()
  await expect(page.getByRole('heading', { name: 'Teal' })).toBeVisible()
  await page.getByRole('button', { name: 'Name color' }).click()
  await expect(page.getByRole('textbox', { name: 'Name of the color' })).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Remove name' })).toHaveCount(0)
})

test('pinned notes can be put in order', async ({ page, app, browser }) => {
  await setup(page, app)
  for (const name of ['one', 'two', 'three']) {
    await write(page, name)
    await act(page, name, 'Pin')
  }
  await write(page, 'other')
  const order = (...names: string[]) => expect(page.getByRole('article')).toHaveText(names)
  await order('three', 'two', 'one', 'other')

  const center = async (name: string, on = page) => {
    const { x, y, width, height } = (await card(on, name).boundingBox())!
    return { x: x + width / 2, y: y + height / 2, left: x + 20 }
  }
  const drag = async (from: string, to: string) => {
    const [a, b] = [await center(from), await center(to)]
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    await page.mouse.move(b.left, b.y, { steps: 5 })
  }
  await drag('one', 'three')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await order('three', 'two', 'one', 'other')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // The card has to slide back first.
  await expect(page.locator('[data-sliding]')).toHaveCount(0)
  const place = (await card(page, 'three').boundingBox())!
  await drag('one', 'three')
  // The others make room before it is dropped.
  await expect
    .poll(async () => (await card(page, 'three').boundingBox())!.x)
    .toBeGreaterThan(place.x + place.width)
  await page.mouse.up()
  await order('one', 'three', 'two', 'other')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // An edit does not move a note that has its place.
  await card(page, 'two').click()
  await page.getByLabel('Title').fill('2')
  await saved(page)
  await close(page)
  await order('one', 'three', '2 two', 'other')

  await card(page, 'one').getByRole('button', { name: /^Open/ }).focus()
  await page.keyboard.press('Shift+ArrowRight')
  await order('three', 'one', '2 two', 'other')
  await page.keyboard.press('Shift+ArrowRight')
  await order('three', '2 two', 'one', 'other')
  await expect.poll(() => file(app, 'one')).toContain('pin_order: 2')
  await page.reload()
  await order('three', '2 two', 'one', 'other')

  // With a finger after a long press, otherwise the page scrolls.
  const context = await browser.newContext({
    baseURL: app.url,
    viewport: { width: 390, height: 700 },
    hasTouch: true,
    isMobile: true,
    storageState: await page.context().storageState(),
  })
  const phone = await context.newPage()
  await phone.goto('/')
  const [a, b] = [await center('one', phone), await center('three', phone)]
  const client = await context.newCDPSession(phone)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: y === undefined ? [] : [{ x: a.x, y }],
    })
  await touch('touchStart', a.y)
  await phone.waitForTimeout(600)
  for (let i = 1; i <= 5; i++) await touch('touchMove', a.y + ((b.y - 20 - a.y) * i) / 5)
  await touch('touchEnd')
  await expect(phone.getByRole('article')).toHaveText(['one', 'three', '2 two', 'other'])
  await expect(phone.getByRole('dialog')).toHaveCount(0)
  // Holding a card also selects it, but not when it is moved.
  await expect(phone.getByRole('toolbar')).toHaveCount(0)
  await context.close()

  // Pinned again, it starts at the top.
  await act(page, 'three', 'Unpin')
  await expect.poll(() => file(app, 'three')).not.toContain('pin_order')
  await act(page, 'three', 'Pin')
  await expect(page.getByRole('article').first()).toHaveText('three')
})

test('a label can be taken off in an open note', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'milk')
  await act(page, 'milk', 'Labels')
  for (const label of ['Home', 'Shop']) {
    await page.getByRole('textbox', { name: 'New label' }).fill(label)
    await page.keyboard.press('Enter')
  }
  await page.keyboard.press('Escape')
  await card(page, 'milk').click({ position: { x: 20, y: 10 } })
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Remove the label Home' }).click()
  await expect(dialog.getByRole('listitem')).toHaveText(['Shop'])
  await expect.poll(() => file(app, 'milk')).toContain('labels: [Shop]')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('a label in an open note leads to its notes', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'other')
  await write(page, 'milk')
  await act(page, 'milk', 'Labels')
  await page.getByRole('textbox', { name: 'New label' }).fill('Home')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  const dialog = page.getByRole('dialog')
  const label = dialog.getByRole('link', { name: 'Home' })
  const isFiltered = async () => {
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible()
    await expect(page.getByRole('article')).toHaveCount(1)
    await expect(page).toHaveURL(/#\/label\/Home$/)
  }

  // What was just written is saved.
  await card(page, 'milk').click({ position: { x: 20, y: 10 } })
  await page.locator('.ProseMirror').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' and bread')
  await label.click()
  await isFiltered()
  await expect.poll(() => file(app, 'milk')).toContain('milk and bread')
  await page.goBack()
  await expect(page.getByRole('article')).toHaveCount(2)
  await expect(dialog).toHaveCount(0)

  // Also from its own view and from a note opened by its address.
  await page.goForward()
  await card(page, 'milk').click({ position: { x: 20, y: 10 } })
  await label.click()
  await isFiltered()
  await card(page, 'milk').click({ position: { x: 20, y: 10 } })
  await expect(dialog).toBeVisible()
  await page.reload()
  await label.click()
  await isFiltered()
})

test('only one card at a time shows its actions', async ({ page, app }) => {
  await setup(page, app)
  await page.setViewportSize({ width: 600, height: 700 })
  for (const name of ['four', 'three', 'two', 'one']) await write(page, name)
  const visible = () =>
    page
      .locator('article > .actions')
      .evaluateAll((all) => all.filter((item) => getComputedStyle(item).opacity === '1').length)
  // The focus returns to the card that was open, the other one is right above it.
  await card(page, 'three').click()
  await page.keyboard.press('Escape')
  await card(page, 'one').hover()
  await expect.poll(visible).toBe(1)
  await card(page, 'one').getByRole('button', { name: 'Color' }).click()
  await page.mouse.move(5, 690)
  await expect.poll(visible).toBe(1)
  await expect(card(page, 'one').locator('> .actions')).toHaveCSS('opacity', '1')
})

test('a label can have an icon, which stays when it is renamed', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'milk')
  await act(page, 'milk', 'Labels')
  await page.getByRole('textbox', { name: 'New label' }).fill('constructor')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  const icon = (name: string) =>
    page.getByRole('navigation').getByRole('link', { name }).locator('path').getAttribute('d')
  const usual = await icon('constructor')
  await menu(page, 'constructor')
  await page.getByRole('button', { name: 'Edit label' }).click()
  await page.getByRole('button', { name: 'Icon of the label constructor' }).click()
  await page.getByRole('button', { name: 'Shopping' }).click()
  await expect.poll(() => icon('constructor')).not.toBe(usual)
  const cart = await icon('constructor')
  // The menu with icons closes by itself and the name can be written.
  await expect(page.getByRole('textbox', { name: 'Name of the label' })).toBeFocused()
  await page.keyboard.type('Shop')
  await page.keyboard.press('Enter')
  await expect.poll(() => icon('Shop')).toBe(cart)
  await saved(page).catch(() => {})
  await expect.poll(() => file(app, 'milk')).toContain('Shop')
  await page.reload()
  await expect.poll(() => icon('Shop')).toBe(cart)
})

test('buttons for a new note appear on a wide screen after scrolling', async ({ page, app }) => {
  await setup(page, app)
  await page.setViewportSize({ width: 1200, height: 400 })
  await page.evaluate(async () => {
    const body = JSON.stringify({
      content: { title: '', body: 'line\n'.repeat(40), baseHash: null },
    })
    await fetch('/api/notes/01JF8Z3K9Q4R5S6T7V8W9X1004', { method: 'PUT', body })
  })
  await page.reload()
  await expect(card(page, 'line')).toBeVisible()
  const buttons = page.getByRole('button', { name: /Take a note|New checklist/ })
  await expect(buttons).toHaveCount(2)
  await page.mouse.move(700, 300)
  await page.mouse.wheel(0, 300)
  await expect(buttons).toHaveCount(4)
  await page.getByRole('button', { name: 'New checklist' }).last().click()
  await expect(editor(page).getByRole('checkbox')).toBeVisible()
})

test('buttons for a new note come and go smoothly', async ({ page, app }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1000, height: 400 })
  await setup(page, app)
  for (let i = 0; i < 12; i++) await write(page, `note ${i}\nsecond line`)
  const button = page.locator('.add.checklist')
  // Every value of opacity on the way.
  const during = (y: number) =>
    button.evaluate(async (element, y) => {
      scrollTo(0, y)
      const seen: number[] = []
      for (const start = performance.now(); performance.now() - start < 400;) {
        await new Promise(requestAnimationFrame)
        seen.push(Number(getComputedStyle(element).opacity))
      }
      return seen
    }, y)
  await expect(button).toBeHidden()
  for (const [y, end] of [
    [300, 1],
    [0, 0],
  ] as const) {
    const seen = await during(y)
    expect(seen.some((value) => value > 0 && value < 1)).toBe(true)
    expect(seen.at(-1)).toBe(end)
  }
  await expect(button).toBeHidden()
})

test('an open note has formatting above the text and its actions below', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'note')
  for (const width of [1200, 360]) {
    await page.setViewportSize({ width, height: 700 })
    await card(page, 'note').click()
    const dialog = page.getByRole('dialog')
    const top = async (name: string) =>
      (await dialog.getByRole('button', { name, exact: true }).boundingBox())!.y
    const text = (await editor(page).boundingBox())!.y
    expect(await top('Bold')).toBeLessThan(text)
    expect(await top('Close')).toBeLessThan(text)
    expect(await top('Archive')).toBeGreaterThan(text)
    await page.keyboard.press('Escape')
  }
})

test('Escape in a menu of an open note closes only the menu', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'note')
  await page.setViewportSize({ width: 500, height: 400 })
  await card(page, 'note').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Labels' }).click()
  // The button is there only when there is something to add.
  const add = dialog.getByRole('button', { name: 'Add', exact: true })
  await expect(add).toHaveCount(0)
  await dialog.getByRole('textbox', { name: 'New label' }).fill('Home')
  await expect(add).toBeInViewport({
    ratio: 1,
  })
  await page.keyboard.press('Escape')
  await dialog.getByRole('button', { name: 'Color' }).click()
  await dialog.getByRole('button', { name: 'Blue' }).click()
  await expect(dialog.getByRole('button', { name: 'Blue' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Color' }).click()
  await expect(dialog.getByRole('button', { name: 'Blue' })).toBeVisible()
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
  await expect(page.getByRole('dialog')).toContainText('Will be deleted in 30 days')
  await page.getByRole('dialog').getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByRole('article')).toHaveCount(1)

  await act(page, 'two', 'Delete forever')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByRole('article')).toHaveCount(1)
  await act(page, 'two', 'Delete forever')
  await answer(page, 'Delete forever')
  await expect(page.getByText('The trash is empty')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0)
  expect((await app.files()).size).toBe(1)
  await menu(page, 'All notes')
  await expect(card(page, 'one')).toBeVisible()
})

test('changes of labels and colors survive an outage', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'note')
  await app.stop()
  await act(page, 'note', 'Pin')
  await expect(page.getByText('Offline, waiting to be sent (1)')).toBeVisible()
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
  await background('rgb(0, 0, 0)')
  await menu(page, 'Settings')
  await page.getByRole('radio', { name: 'Light' }).check()
  await background('rgb(253, 252, 250)')
  await page.reload()
  await background('rgb(253, 252, 250)')
  // There is nothing to choose from yet.
  await expect(page.getByLabel('Language')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Source code' })).toBeVisible()
})

test('on a phone the menu hides behind a button', async ({ page, app }) => {
  await page.setViewportSize({ width: 360, height: 700 })
  await setup(page, app)
  await write(page, 'a long note that has to fit on a small screen')
  await expect(page.getByRole('navigation')).toHaveCount(0)
  const button = page.getByRole('button', { name: 'Menu' })
  await button.click()
  await expect(page.getByRole('navigation')).toBeVisible()
  // The bar with the button is not covered, so the same button closes the menu.
  await button.click()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await button.click()
  await page.mouse.click(340, 400)
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button.click()
  await menu(page, 'Archive')
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(page.getByText('Notes you archive will be here')).toBeVisible()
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

test('archiving and deleting can be undone', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'note')
  await act(page, 'note', 'Pin')
  await act(page, 'note', 'Archive')
  await expect(page.getByRole('article')).toHaveCount(0)
  await expect(page.getByText('Note archived')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('heading', { name: 'Pinned' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0)

  await card(page, 'note').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('article')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(card(page, 'note')).toBeVisible()
  await saved(page)
  expect(await file(app, 'note')).toContain('pinned: true')
  expect(await file(app, 'note')).not.toMatch(/trashed_at: \d/)
})

test('a checklist can be checked on the card, which stays in place', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await page.getByRole('button', { name: 'Checklist', exact: true }).click()
  await page.keyboard.type('milk')
  await page.keyboard.press('Enter')
  await page.keyboard.type('bread')
  await page.keyboard.press('Enter')
  await page.keyboard.type('eggs')
  await saved(page)
  await close(page)
  await write(page, 'newer')
  const list = card(page, 'milk')
  await list.getByRole('checkbox', { name: 'milk' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await list.getByRole('checkbox', { name: 'bread' }).click()
  await list.getByRole('checkbox', { name: 'bread' }).click()
  await expect.poll(() => file(app, 'milk')).toContain('- [x] milk\n- [ ] bread\n- [ ] eggs')
  await expect(list.locator('li')).toHaveText(['bread', 'eggs', 'milk'])
  await expect.poll(() => file(app, 'milk')).toContain('- [ ] bread\n- [ ] eggs\n- [x] milk')
  await expect(page.getByRole('article').first()).toContainText('newer')

  // The order catches up once the user looks elsewhere.
  await list.locator('.open').click({ position: { x: 40, y: 4 } })
  await close(page)
  await expect(page.getByRole('article').first()).toContainText('milk')
})

test('a label on a card filters', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'one')
  await write(page, 'two')
  await act(page, 'one', 'Labels')
  await page.getByRole('textbox', { name: 'New label' }).fill('Home')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await card(page, 'one').getByRole('link', { name: 'Home' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home')
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('the window of a note stays in place while the note grows', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  const top = async () => (await page.getByRole('dialog').boundingBox())!.y
  const before = await top()
  for (let i = 0; i < 8; i++) await page.keyboard.type('line\n')
  expect(await top()).toBe(before)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true })

  test('cards have no buttons and can stand two in a row', async ({ page, app, browser }) => {
    await setup(page, app)
    for (const text of ['one', 'two']) {
      await page.getByRole('button', { name: 'Take a note…' }).tap()
      await page.keyboard.type(text)
      await saved(page)
      await close(page)
    }
    await expect(page.getByRole('article')).toHaveCount(2)
    await expect(page.getByRole('article').getByRole('button', { name: 'Pin' })).toHaveCount(0)
    const lefts = () =>
      page
        .getByRole('article')
        .evaluateAll((cards) => cards.map((card) => (card as HTMLElement).offsetLeft))
    expect(new Set(await lefts()).size).toBe(1)
    await page.getByRole('button', { name: 'Two cards in a row' }).tap()
    await expect.poll(async () => new Set(await lefts()).size).toBe(2)
    await page.reload()
    await expect.poll(async () => new Set(await lefts()).size).toBe(2)

    // Another phone of the same user shows it too, at once.
    const context = await browser.newContext({
      baseURL: app.url,
      viewport: { width: 390, height: 800 },
      isMobile: true,
      hasTouch: true,
    })
    const other = await context.newPage()
    await other.goto('/')
    await signIn(other)
    await expect(other.getByRole('button', { name: 'One card in a row' })).toBeVisible()
    // Without a connection it changes here and is sent later.
    await page.context().setOffline(true)
    await page.getByRole('button', { name: 'One card in a row' }).tap()
    await expect.poll(async () => new Set(await lefts()).size).toBe(1)
    await page.context().setOffline(false)
    await expect(other.getByRole('button', { name: 'Two cards in a row' })).toBeVisible()
    await context.close()
    await expect.poll(async () => new Set(await lefts()).size).toBe(1)

    await card(page, 'one').tap()
    await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).tap()
    await expect(page.getByRole('article')).toHaveCount(1)
    await page.getByRole('button', { name: 'Undo' }).tap()
    await expect(page.getByRole('article')).toHaveCount(2)
  })

  test('checklists are easy to use with a finger', async ({ page, app }) => {
    await setup(page, app)
    await write(page, 'above')
    await page.getByRole('button', { name: 'New checklist' }).tap()
    for (const name of ['one', 'two', 'three']) {
      await page.keyboard.type(name)
      if (name !== 'three') await page.keyboard.press('Enter')
    }
    await close(page)
    await card(page, 'one').tap({ position: { x: 200, y: 20 } })
    const dialog = page.getByRole('dialog')
    const items = dialog.getByRole('listitem')
    await expect(items).toHaveText(['one', 'two', 'three'])
    const isWriting = () => page.evaluate(() => document.activeElement!.matches('.ProseMirror'))

    // The keyboard stays closed, and a finger does not have to hit the box exactly.
    const box = (await items.nth(1).boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(37)
    await page.touchscreen.tap(8, box.y + 6)
    await expect(dialog.getByRole('checkbox', { name: 'two' })).toBeChecked()
    expect(await isWriting()).toBe(false)
    await page.touchscreen.tap(8, box.y + 6)

    const client = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: y === undefined ? [] : [{ x: 150, y }],
      })
    const drag = async (from: number, to: number, hold: number) => {
      await touch('touchStart', from)
      await page.waitForTimeout(hold)
      for (let step = 1; step <= 6; step++)
        await touch('touchMove', from + ((to - from) * step) / 6)
      await touch('touchEnd')
    }
    const middle = box.y + box.height / 2
    // Without holding it first, it would be scrolling.
    await drag(middle, middle + 60, 0)
    await expect(items).toHaveText(['one', 'two', 'three'])
    await drag(middle, middle + 60, 500)
    await expect(items).toHaveText(['one', 'three', 'two'])
    expect(await isWriting()).toBe(false)
    // A tap still starts writing, and the item gets a handle.
    await items.first().getByText('one').tap()
    await expect.poll(isWriting).toBe(true)
    await expect(items.first().getByTitle('Drag to move')).toBeVisible()
    await expect(items.last().getByTitle('Drag to move')).toBeHidden()
  })

  test('the menu opens and closes by moving a finger', async ({ page, app }) => {
    await setup(page, app)
    await write(page, 'a note under the finger')
    const client = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      })
    const swipe = async (from: [number, number], to: [number, number], pause = 0) => {
      await touch('touchStart', ...from)
      for (let step = 1; step <= 10; step++) {
        const at = (axis: 0 | 1) => from[axis] + ((to[axis] - from[axis]) * step) / 10
        await touch('touchMove', at(0), at(1))
        await page.waitForTimeout(16)
      }
      await page.waitForTimeout(pause)
      await touch('touchEnd')
    }
    const menu = page.getByRole('navigation')
    const box = (await page.getByRole('article').boundingBox())!
    const y = box.y + 10

    await swipe([60, y], [320, y])
    await expect(menu).toBeVisible()
    // It is not a tap on the note.
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(menu).toBeInViewport({ ratio: 0.99 })
    await swipe([280, 400], [40, 400])
    await expect(menu).toHaveCount(0)

    // Up and down is scrolling, and a short slow movement does not count.
    await swipe([60, 600], [110, 300])
    await swipe([60, y], [130, y], 200)
    await expect(menu).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await card(page, 'a note').tap()
    await expect(page.getByRole('dialog')).toBeVisible()
    await swipe([60, 400], [320, 400])
    await expect(menu).toHaveCount(0)
  })
})

test('a phone has a button for a new checklist', async ({ page, app }) => {
  await page.setViewportSize({ width: 360, height: 700 })
  await setup(page, app)
  await page.getByRole('button', { name: 'New checklist' }).click()
  await page.keyboard.type('milk')
  await expect.poll(() => app.onlyBody()).toBe('- [ ] milk\n')
})

test('a new note can start as a checklist', async ({ page, app }) => {
  await setup(page, app)
  await page.getByRole('button', { name: 'New checklist' }).click()
  await expect(editor(page).getByRole('checkbox')).toHaveCount(1)
  await close(page)
  // Nothing was written, so nothing is saved.
  await expect(page.getByText('Your notes will be here')).toBeVisible()
  expect((await app.files()).size).toBe(0)

  await page.getByRole('button', { name: 'New checklist' }).click()
  await page.keyboard.type('milk\nbread')
  await expect.poll(() => app.onlyBody()).toBe('- [ ] milk\n- [ ] bread\n')
  await close(page)

  // Other new notes are not affected.
  await page.keyboard.press('c')
  await expect(editor(page).getByRole('checkbox')).toHaveCount(0)
})

test('hundreds of notes are drawn as the page is scrolled', async ({ page, app }) => {
  await setup(page, app)
  await page.evaluate(async () => {
    for (let i = 1; i <= 150; i++) {
      const id = `01J${String(i).padStart(23, '0')}`
      const updated = new Date(Date.UTC(2024, 0, 1, 0, i)).toISOString()
      await fetch(`/api/notes/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: { title: `Note ${i}.`, body: 'text\n\ntext', baseHash: null },
          updated,
        }),
      })
    }
  })
  await page.reload()
  await expect(card(page, 'Note 150.')).toBeVisible()
  const drawn = () => page.getByRole('article').count()
  await expect.poll(drawn).toBeGreaterThan(20)
  expect(await drawn()).toBeLessThan(150)
  // The page has its whole length from the start, so the scrollbar does not jump.
  const length = () => page.evaluate(() => document.documentElement.scrollHeight)
  const estimated = await length()

  // Also those that are not drawn can be found.
  await page.getByRole('searchbox').fill('note 1.')
  await expect(card(page, 'Note 1.').first()).toBeVisible()
  await page.getByRole('searchbox').fill('')
  await expect(card(page, 'Note 150.')).toBeVisible()

  await expect
    .poll(async () => {
      await page.mouse.wheel(0, 3000)
      return card(page, 'Note 1.').count()
    })
    .toBeGreaterThan(0)
  await expect(page.getByRole('article')).toHaveCount(150)
  expect(Math.abs((await length()) / estimated - 1)).toBeLessThan(0.05)

  // A jump far down does not end at an empty place.
  await page.reload()
  await expect(card(page, 'Note 150.')).toBeVisible()
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * 0.7))
  const isCardSeen = () =>
    [...document.querySelectorAll('article')].some((card) => {
      const { top, bottom } = card.getBoundingClientRect()
      return bottom > 100 && top < innerHeight
    })
  await expect.poll(() => page.evaluate(isCardSeen)).toBe(true)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await expect(page.getByRole('article')).toHaveCount(150)

  // Coming back shows the same place.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  const place = await page.evaluate(() => scrollY)
  expect(place).toBeGreaterThan(1000)
  await menu(page, 'Archive')
  await expect(page.getByText('Notes you archive will be here')).toBeVisible()
  await page.goBack()
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(place - 5)
  await expect(card(page, 'Note 1.').last()).toBeInViewport()
})
