import type { Page } from '@playwright/test'
import sharp from 'sharp'
import { newId } from '../shared/ids.ts'
import { COLORS } from '../shared/types.ts'
import { close, editor, expect, saved, setup, signIn, test } from './app.ts'

const write = async (page: Page, text: string) => {
  await page.getByRole('button', { name: 'Take a note…' }).click()
  await page.keyboard.type(text)
  await saved(page)
  await close(page)
}
const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text })
const cards = (page: Page) => page.getByRole('article')
const dialog = (page: Page) => page.getByRole('dialog')
const menu = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('link', { name, exact: true }).click()

test('the back button closes only what is on top', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'first')
  await menu(page, 'Archive')
  await menu(page, 'All notes')
  await card(page, 'first').click()
  await dialog(page)
    .getByRole('button', { name: /^Saved/ })
    .click()
  await expect(dialog(page)).toHaveCount(2)
  await page.goBack()
  await expect(dialog(page)).toHaveCount(1)
  await dialog(page).getByRole('button', { name: 'Color' }).click()
  await expect(dialog(page).getByRole('button', { name: 'Blue' })).toBeVisible()
  await page.goBack()
  await expect(dialog(page).getByRole('button', { name: 'Blue' })).toHaveCount(0)
  await expect(dialog(page)).toBeVisible()
  await page.goBack()
  await expect(dialog(page)).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Archive')

  // A closed menu does not leave a step behind.
  await page.setViewportSize({ width: 390, height: 800 })
  const hamburger = page.getByRole('button', { name: 'Menu', exact: true })
  await hamburger.click()
  await expect(page.getByRole('navigation')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Archive')
  await hamburger.click()
  await menu(page, 'Trash')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trash')
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Archive')
})

test('selecting a text up to the outside does not close the note', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'some words')
  await card(page, 'some words').click()
  const box = (await editor(page).locator('p').boundingBox())!
  await page.mouse.move(box.x + 60, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(20, box.y + 10, { steps: 5 })
  await page.mouse.up()
  await expect(dialog(page)).toBeVisible()
  await page.mouse.click(20, 300)
  await expect(dialog(page)).toHaveCount(0)
})

test('the search and the field for a new note line up', async ({ page, app }) => {
  await setup(page, app)
  const search = (await page.getByRole('search').boundingBox())!
  const add = (await page.locator('.new').boundingBox())!
  expect([add.x, add.width, add.height]).toEqual([search.x, search.width, search.height])
  const icon = async (place: string) =>
    (await page.locator(`${place} svg`).first().boundingBox())!.x
  expect(await icon('.new')).toBe(await icon('.search'))
})

test('the page under an open note stands still', async ({ page, app }) => {
  await page.setViewportSize({ width: 1000, height: 400 })
  await setup(page, app)
  for (let i = 1; i <= 9; i++) await write(page, `note ${i}\nline\nline\nline`)
  await card(page, 'note 9').click()
  const blur = await dialog(page).evaluate(
    (element) => getComputedStyle(element, '::backdrop').backdropFilter,
  )
  expect(blur).toBe('blur(4px)')
  await page.mouse.move(40, 200)
  await page.mouse.wheel(0, 300)
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.keyboard.press('Escape')
  await page.mouse.wheel(0, 300)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
})

test('every place opens at the top and a note returns to where it was', async ({ page, app }) => {
  await page.setViewportSize({ width: 390, height: 500 })
  await setup(page, app)
  for (let i = 1; i <= 6; i++) await write(page, `note ${i}\nline\nline\nline`)
  await page.mouse.wheel(0, 400)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300)
  const before = await page.evaluate(() => scrollY)
  await card(page, 'note 3').click()
  await close(page)
  expect(await page.evaluate(() => scrollY)).toBe(before)
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await menu(page, 'Settings')
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.goBack()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(before)
})

test('writing goes from the title to the text and Ctrl+Enter closes it', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  await dialog(page).getByPlaceholder('Title').click()
  for (const key of ['Enter', 'ArrowDown']) {
    await dialog(page).getByPlaceholder('Title').focus()
    await page.keyboard.type('T')
    await page.keyboard.press(key)
    await page.keyboard.type('x')
  }
  await expect(dialog(page).getByPlaceholder('Title')).toHaveValue('TT')
  await expect(editor(page)).toHaveText('xx')
  await page.keyboard.press('Control+Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect.poll(() => app.onlyBody()).toBe('xx\n')
})

test('several notes can be changed at once', async ({ page, app }) => {
  await setup(page, app)
  for (const text of ['one', 'two', 'three', 'four']) await write(page, text)
  const bar = page.getByRole('toolbar', { name: 'selected' })

  await card(page, 'four').click({ modifiers: ['Control'] })
  await expect(bar).toHaveAccessibleName('1 selected')
  // The mouse is over the card, but there are no actions under it to join.
  await expect(card(page, 'four')).toHaveCSS('border-radius', '10px')
  await expect(card(page, 'four').locator('.actions').first()).toHaveCSS('opacity', '0')
  await card(page, 'two').click({ modifiers: ['Shift'] })
  await expect(bar).toHaveAccessibleName('3 selected')
  // A click no longer opens a note.
  await card(page, 'three').click()
  await expect(bar).toHaveAccessibleName('2 selected')
  await expect(dialog(page)).toHaveCount(0)

  await bar.getByRole('button', { name: 'Labels' }).click()
  await bar.getByRole('textbox', { name: 'New label' }).fill('Home')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(bar).toBeVisible()
  await expect(card(page, 'Home')).toHaveCount(2)
  await card(page, 'three').click()
  await bar.getByRole('button', { name: 'Labels' }).click()
  const home = bar.getByRole('checkbox', { name: 'Home' })
  await expect(home).toBeChecked({ indeterminate: true })
  await home.click()
  await expect(home).toBeChecked()
  await expect(card(page, 'Home')).toHaveCount(3)
  await page.keyboard.press('Escape')

  await bar.getByRole('button', { name: 'Color' }).click()
  await bar.getByRole('button', { name: 'Blue' }).click()
  await expect(page.locator('article[data-color=blue]')).toHaveCount(3)
  await bar.getByRole('button', { name: 'Archive' }).click()
  await expect(bar).toHaveCount(0)
  await expect(cards(page)).toHaveCount(1)
  await expect(page.getByText('3 notes archived')).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(cards(page)).toHaveCount(4)

  // Escape and the back button only end the selection.
  for (const end of [() => page.keyboard.press('Escape'), () => page.goBack()]) {
    await card(page, 'one').hover()
    await card(page, 'one').getByRole('button', { name: 'Select note one' }).click()
    await expect(bar).toBeVisible()
    await end()
    await expect(bar).toHaveCount(0)
    await expect(cards(page)).toHaveCount(4)
  }
})

test('the trash can be emptied', async ({ page, app }) => {
  await setup(page, app)
  for (const text of ['one', 'two', 'kept']) await write(page, text)
  for (const text of ['one', 'two']) {
    await card(page, text).hover()
    await card(page, text).getByRole('button', { name: 'Delete' }).click()
  }
  await expect(cards(page)).toHaveCount(1)
  await menu(page, 'Trash')
  await expect(cards(page)).toHaveCount(2)
  await page.getByRole('button', { name: 'Empty trash' }).click()
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('(2)')
  await question.getByRole('button', { name: 'Empty trash' }).click()
  await expect(cards(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Empty trash' })).toHaveCount(0)
  await expect.poll(async () => (await app.files()).size).toBe(1)
})

test('closed menus are not in the page', async ({ page, app }) => {
  await setup(page, app)
  for (const text of ['one', 'two', 'three']) await write(page, text)
  for (const text of ['one', 'two', 'three']) await card(page, text).hover()
  await card(page, 'one').click()
  // Bitwarden turns its menu off where there are many of them.
  const menus = page.locator('[popover]')
  await expect(menus).toHaveCount(0)
  const button = dialog(page).getByRole('button', { name: 'Color', exact: true })
  for (let i = 0; i < 2; i++) {
    await button.click()
    await expect(dialog(page).getByRole('button', { name: 'Blue' })).toBeVisible()
    await expect(menus).toHaveCount(1)
    await button.click()
    await expect(menus).toHaveCount(0)
  }
  await button.press('Enter')
  await expect(menus).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(menus).toHaveCount(0)
  await expect(button).toBeFocused()
})

test('shortcuts are listed after a question mark', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await page.getByRole('searchbox').click()
  await page.keyboard.type('?')
  await expect(page.getByRole('searchbox')).toHaveValue('?')
  await expect(dialog(page)).toHaveCount(0)
})

test('images of a note can be browsed', async ({ page, app }) => {
  await setup(page, app)
  await page.keyboard.press('c')
  const files = await Promise.all(
    ['red', 'green', 'blue'].map(async (background) => ({
      name: `${background}.png`,
      mimeType: 'image/png',
      buffer: await sharp({ create: { width: 300, height: 200, channels: 3, background } })
        .png()
        .toBuffer(),
    })),
  )
  await page.getByLabel('Add image').setInputFiles(files)
  const images = editor(page).locator('img:not(.ProseMirror-separator)')
  await expect(images).toHaveCount(3)
  const urls = await images.evaluateAll((all) => all.map((img) => (img as HTMLImageElement).src))
  await images.nth(1).click()
  const viewer = page.getByRole('dialog', { name: 'Image' })
  await expect(viewer.getByText('2 / 3')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(viewer.getByText('3 / 3')).toBeVisible()
  await expect(viewer.getByRole('button', { name: 'Next image' })).toHaveCount(0)
  await viewer.getByRole('button', { name: 'Previous image' }).click()
  await viewer.getByRole('button', { name: 'Previous image' }).click()
  await expect(viewer.getByText('1 / 3')).toBeVisible()
  // The one that is shown is removed, not the one that was opened.
  await viewer.getByRole('button', { name: 'Remove image' }).click()
  await expect(images).toHaveCount(2)
  const left = await images.evaluateAll((all) => all.map((img) => (img as HTMLImageElement).src))
  expect(left).toEqual(urls.slice(1))
})

test('black is kept and everything is readable', async ({ page, app }) => {
  await setup(page, app)
  await write(page, 'note')
  const background = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor)
  await page.getByRole('button', { name: 'admin' }).click()
  const panel = page.getByRole('group', { name: 'admin' })
  await panel.getByRole('radio', { name: 'Black' }).check()
  expect(await background('body')).toBe('rgb(0, 0, 0)')
  await page.reload()
  await expect(card(page, 'note')).toBeVisible()
  expect(await background('body')).toBe('rgb(0, 0, 0)')
  expect(await background('article')).not.toBe('rgb(0, 0, 0)')
  await menu(page, 'Settings')
  const theme = page.getByRole('radiogroup', { name: 'Appearance' })
  await expect(theme.getByRole('radio', { name: 'Black' })).toBeChecked()

  /** Contrast of the text and its background, both as the browser draws them. */
  const contrasts = () =>
    page.evaluate((colors) => {
      const canvas = document.createElement('canvas').getContext('2d')!
      const light = (...colors: string[]) => {
        // Some colors only darken what is under them.
        for (const layer of [getComputedStyle(document.body).backgroundColor, ...colors]) {
          canvas.fillStyle = layer
          canvas.fillRect(0, 0, 1, 1)
        }
        const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => {
          const part = value / 255
          return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
      }
      const probe = document.body.appendChild(document.createElement('span'))
      const value = (name: string) => {
        probe.style.color = `var(${name})`
        return getComputedStyle(probe).color
      }
      const contrast = (a: string, b: string) => {
        const [high, low] = [light(value(b), value(a)), light(value(b))].toSorted((x, y) => y - x)
        return (high! + 0.05) / (low! + 0.05)
      }
      const pairs = [
        ['--text', '--background'],
        ['--text-muted', '--background'],
        ['--text-muted', '--page'],
        ['--text-muted', '--hover'],
        ['--on-accent', '--accent'],
        ['--accent', '--page'],
        ['--on-current', '--current'],
        ['--page', '--danger'],
        ['--danger', '--page'],
        ['--link', '--page'],
      ].map(([a, b]) => [`${a} on ${b}`, contrast(a!, b!)] as const)
      const notes = colors.map((color) => {
        probe.dataset.color = color
        return [`--placeholder on ${color}`, contrast('--placeholder', '--surface')] as const
      })
      probe.remove()
      return [...pairs, ...notes]
    }, COLORS)
  const check = async () => {
    for (const name of ['Light', 'Black']) {
      await theme.getByRole('radio', { name }).check()
      for (const [pair, contrast] of await contrasts()) {
        expect(contrast, `${pair}, ${name}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  }
  await check()
  await page.getByLabel('Select color').fill('#ffe14d')
  await check()
})

test('the color of the app belongs to the account', async ({ page, app, browser }) => {
  await setup(page, app)
  const button = (page: Page) => page.getByRole('button', { name: 'Take a note…' }).last()
  await write(page, 'note')
  await menu(page, 'Settings')
  const restore = page.getByRole('button', { name: 'Restore default' })
  await expect(restore).toHaveCount(0)
  await page.getByLabel('Select color').fill('#0b4f96')
  const current = page.getByRole('link', { name: 'General' })
  await expect(current).not.toHaveCSS('color', 'rgb(135, 58, 4)')

  const context = await browser.newContext({ viewport: { width: 390, height: 800 } })
  const other = await context.newPage()
  await other.goto(app.url)
  await signIn(other)
  await expect(button(other)).toHaveCSS('background-color', 'rgb(11, 79, 150)')
  // Right from the start, before the app asks for anything.
  await other.route('**/api/**', () => {})
  await other.reload()
  const accent = () =>
    other.evaluate(() => document.documentElement.style.getPropertyValue('--accent'))
  expect(await accent()).toContain('#0b4f96')
  await other.unrouteAll({ behavior: 'ignoreErrors' })
  await other.reload()

  await restore.click()
  await expect(restore).toHaveCount(0)
  await expect(button(other)).toHaveCSS('background-color', 'rgb(168, 74, 8)')
  await context.close()
})

test('animations hold nothing back and leave nothing behind', async ({ page, app }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await setup(page, app)
  for (const text of ['one', 'two', 'three']) await write(page, text)
  await page.evaluate(() => {
    const seen = new Set<string>()
    const watch = () => {
      for (const animation of document.getAnimations()) {
        const target = (animation.effect as KeyframeEffect).target!
        if (target.matches('dialog.note:not(.leaving)')) seen.add('open')
        if (target.matches('dialog.leaving')) seen.add('close')
        if (target.matches('article') && animation.id === 'glide') seen.add('glide')
        if (target.matches('article p')) seen.add('strike')
      }
      document.body.dataset.seen = [...seen].toSorted().join(' ')
      requestAnimationFrame(watch)
    }
    watch()
  })
  await card(page, 'two').click()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('dialog')).toHaveCount(0)
  await card(page, 'three').hover()
  await card(page, 'three').getByRole('button', { name: 'Archive' }).click()
  await expect(cards(page)).toHaveCount(2)
  await page.getByRole('button', { name: 'New checklist' }).click()
  await page.keyboard.type('milk')
  await close(page)
  await card(page, 'milk').getByRole('checkbox').check()
  await expect(page.locator('body')).toHaveAttribute('data-seen', 'close glide open strike')
})

test('cards with photos stand in their places from the start', async ({ page, app }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await setup(page, app)
  await page.getByRole('button', { name: 'Two cards in a row' }).click()
  for (const [index, height] of [900, 200, 500, 700].entries()) {
    await page.getByRole('button', { name: 'Take a note…' }).click()
    const picture = sharp({ create: { width: 600, height, channels: 3, background: 'teal' } })
    const buffer = await picture.png().toBuffer()
    await page
      .getByLabel('Add image')
      .setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer })
    await expect(editor(page).locator('img:not(.ProseMirror-separator)')).toHaveCount(1)
    await editor(page).locator('p').last().click()
    await page.keyboard.type(`photo ${index}`)
    await saved(page)
    await close(page)
  }
  const loaded = () =>
    page
      .locator('article img')
      .evaluateAll(
        (all) => all.length === 4 && all.every((img) => (img as HTMLImageElement).naturalWidth > 0),
      )
  await expect.poll(loaded).toBe(true)
  // The sizes are written with a small delay.
  await page.waitForTimeout(1500)

  await page.context().route('**/attachments/**', async (route) => {
    await new Promise((done) => setTimeout(done, 400))
    await route.continue()
  })
  await page.addInitScript(() => {
    const seen: string[] = []
    Object.assign(globalThis, { seen })
    const watch = () => {
      const places = [...document.querySelectorAll('article')].map((card) => {
        const { left, top, width, height } = card.getBoundingClientRect()
        return [left, top, width, height].map(Math.round).join()
      })
      const text = places.join(' ')
      if (text && seen.at(-1) !== text) seen.push(text)
      requestAnimationFrame(watch)
    }
    requestAnimationFrame(watch)
  })
  await page.reload()
  await expect.poll(loaded).toBe(true)
  expect(
    await page.evaluate(() => (globalThis as unknown as { seen: string[] }).seen),
  ).toHaveLength(1)
})

test('the top bar does not move with a page pulled over its end', async ({ page, app }) => {
  await setup(page, app)
  await page.evaluate(() => {
    document.body.style.marginTop = '80px'
  })
  const bar = (await page.getByRole('banner').boundingBox())!
  const menu = (await page.locator('#menu').boundingBox())!
  expect([bar.y, menu.y]).toEqual([0, bar.height])
})

test('a new note does not jump when its actions appear', async ({ page, app }) => {
  await setup(page, app)
  await page.getByRole('button', { name: 'Take a note' }).click()
  const box = await dialog(page).boundingBox()
  await editor(page).pressSequentially('a')
  await expect(dialog(page).getByRole('button', { name: 'Color' })).toBeVisible()
  expect(await dialog(page).boundingBox()).toEqual(box)
})

test.describe('with a finger', () => {
  test.use({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true })

  const finger = async (page: Page) => {
    const client = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      })
    return {
      touches: (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) =>
        client.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: points.map(([x, y], id) => ({ x, y, id })),
        }),
      swipe: async (from: number, to: number, y: number, pause = 150) => {
        await touch('touchStart', from, y)
        for (let step = 1; step <= 8; step++) {
          await touch('touchMove', from + ((to - from) * step) / 8, y)
          if (pause > 0) await page.waitForTimeout(16)
        }
        await page.waitForTimeout(pause)
        await touch('touchEnd')
      },
      pull: async (from: number, to: number, pause = 150) => {
        await touch('touchStart', 200, from)
        for (let step = 1; step <= 8; step++) {
          await touch('touchMove', 200, from + ((to - from) * step) / 8)
          if (pause > 0) await page.waitForTimeout(16)
        }
        await page.waitForTimeout(pause)
        await touch('touchEnd')
      },
      hold: async (x: number, y: number) => {
        await touch('touchStart', x, y)
        await page.waitForTimeout(550)
        await touch('touchEnd')
      },
    }
  }
  const middle = async (page: Page, text: string) => {
    const box = (await card(page, text).boundingBox())!
    return box.y + box.height / 2
  }

  test('labels of a card can be hit with a finger', async ({ page, app }) => {
    await setup(page, app)
    await write(page, 'note')
    await card(page, 'note').getByRole('button', { name: /^Open/ }).tap()
    await dialog(page).getByRole('button', { name: 'Labels' }).tap()
    const field = page.getByRole('textbox', { name: 'New label' })
    for (const label of ['Home', 'Work']) {
      await field.fill(label)
      await field.press('Enter')
    }
    await page.keyboard.press('Escape')
    await close(page)
    const box = (await card(page, 'note').getByText('Work').boundingBox())!
    // Not exactly on the label, but just under it.
    await page.touchscreen.tap(box.x + 10, box.y + box.height + 9)
    await expect(page.getByRole('heading', { name: 'Work', level: 1 })).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)
  })

  test('gestures are listed in the settings', async ({ page, app }) => {
    await setup(page, app)
    await page.goto(`${app.url}/#/settings`)
    await page.getByRole('button', { name: 'Show' }).tap()
    await expect(page.getByRole('dialog', { name: 'Gestures' })).toContainText('Archives the note')
  })

  test('a card pulled to the left is archived or deleted', async ({ page, app }) => {
    await setup(page, app)
    for (const text of ['one', 'two', 'three']) await write(page, text)
    const { swipe } = await finger(page)
    await swipe(300, 240, await middle(page, 'two'))
    await expect(cards(page)).toHaveCount(3)
    await expect(dialog(page)).toHaveCount(0)
    await swipe(300, 100, await middle(page, 'two'))
    await expect(card(page, 'two')).toHaveCount(0)
    await expect(page.getByText('Note archived')).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).tap()
    await expect(cards(page)).toHaveCount(3)

    // The message does not stay over a note opened meanwhile.
    await swipe(300, 100, await middle(page, 'two'))
    await expect(page.getByText('Note archived')).toBeVisible()
    await card(page, 'one').tap()
    await expect(editor(page)).toBeVisible()
    await expect(page.getByText('Note archived')).toHaveCount(0)
    await close(page)
    await page.keyboard.press('Control+z')
    await expect(cards(page)).toHaveCount(3)

    await page.getByRole('button', { name: 'Menu', exact: true }).tap()
    await page.getByRole('button', { name: 'admin' }).tap()
    const choice = page.getByRole('radiogroup', { name: 'Swipe a card left to' })
    await choice.getByRole('radio', { name: 'Delete' }).tap()
    await page.goBack()
    await page.goBack()
    await expect(page.getByRole('navigation')).toHaveCount(0)
    await saved(page)
    await page.reload()
    await expect(cards(page)).toHaveCount(3)
    // A quick flick is enough.
    await swipe(300, 160, await middle(page, 'two'), 0)
    await expect(page.getByText('Note moved to the trash')).toBeVisible()
    await expect(cards(page)).toHaveCount(2)
  })

  test('an open note is closed by pulling it down', async ({ page, app }) => {
    await setup(page, app)
    for (let i = 1; i <= 7; i++) await write(page, `note ${i}\nline\nline\nline`)
    const lines = Array.from({ length: 60 }, (_, i) => `row ${i}`).join('\n')
    await write(page, lines)
    const { pull } = await finger(page)
    const top = () => page.evaluate(() => scrollY)

    await expect(card(page, 'note 7').locator('.body')).toHaveCSS('font-size', '14px')
    await card(page, 'note 7').getByRole('button', { name: /^Open/ }).tap()
    // Smaller text would make an iPhone zoom in.
    await expect(dialog(page).locator('.ProseMirror')).toHaveCSS('font-size', '16px')
    // Up there is nothing to scroll to and the page underneath stays.
    await pull(600, 200)
    await expect(dialog(page)).toBeVisible()
    expect(await top()).toBe(0)
    // Too short, so it returns.
    await pull(300, 380)
    await expect(dialog(page)).toBeVisible()
    expect((await dialog(page).boundingBox())!.y).toBe(0)
    await pull(300, 600)
    await expect(dialog(page)).toHaveCount(0)
    expect(await top()).toBe(0)

    // While somebody is writing, a finger moves the text or the cursor.
    await card(page, 'note 7').getByRole('button', { name: /^Open/ }).tap()
    await editor(page).getByText('note 7').tap()
    await pull(300, 600)
    await expect(dialog(page)).toBeVisible()
    expect((await dialog(page).boundingBox())!.y).toBe(0)
    await pull(30, 330)
    await expect(dialog(page)).toHaveCount(0)

    // In a long note a finger only scrolls. The bar at the top does not, so it closes the note.
    await card(page, 'row 0').getByRole('button', { name: /^Open/ }).tap()
    const scroller = dialog(page).locator('.scroller')
    await pull(600, 200)
    await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(100)
    // The title scrolls with the text.
    await expect(dialog(page).getByRole('textbox', { name: 'Title' })).not.toBeInViewport()
    await pull(300, 420)
    await expect(dialog(page)).toBeVisible()
    await scroller.evaluate((element) => element.scrollTo(0, 0))
    await pull(300, 600)
    await expect(dialog(page)).toBeVisible()
    await pull(30, 330)
    await expect(dialog(page)).toHaveCount(0)

    // An empty note goes away without a trace, and a flick is enough.
    await page.getByRole('button', { name: 'Take a note…' }).tap()
    await expect(dialog(page)).toBeVisible()
    await pull(30, 170, 0)
    await expect(dialog(page)).toHaveCount(0)
    await expect(cards(page)).toHaveCount(8)
  })

  test('controls stay away from round corners and are big enough', async ({ page, app }) => {
    await setup(page, app)
    await write(page, 'note\nline')
    const cdp = await page.context().newCDPSession(page)
    const insets = { top: 0, right: 0, bottom: 34, left: 0 }
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets })
    const text = card(page, 'note').locator('.body')
    await expect(text).toHaveCSS('font-size', '14px')
    await page.getByRole('button', { name: 'Two cards in a row' }).tap()
    await expect(text).toHaveCSS('font-size', '14px')
    for (const name of ['Take a note…', 'New checklist']) {
      const box = (await page.getByRole('button', { name }).boundingBox())!
      expect(box.y + box.height).toBeLessThanOrEqual(800 - 20)
    }

    await card(page, 'note').getByRole('button', { name: /^Open/ }).tap()
    const note = dialog(page)
    for (const icon of await note.locator('button.icon, label.icon').all()) {
      const box = (await icon.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      expect(box.x).toBeGreaterThanOrEqual(8)
      expect(box.x + box.width).toBeLessThanOrEqual(382)
      expect(box.y + box.height).toBeLessThanOrEqual(800 - 20)
      expect((await icon.locator('svg').boundingBox())!.width).toBe(24)
    }

    // The tools for text take the place of the others and return it.
    await editor(page).getByText('note').tap()
    await page.keyboard.press('Control+A')
    await expect(note.getByRole('button', { name: 'Bold' })).toHaveCount(0)
    await note.getByRole('button', { name: 'Text format' }).tap()
    await note.getByRole('button', { name: 'Bold' }).tap()
    await expect(note.getByRole('button', { name: 'Checklist' })).toHaveCount(0)
    await expect.poll(() => app.onlyBody()).toContain('**note')
    await note.getByRole('button', { name: 'Text format' }).tap()
    await expect(note.getByRole('button', { name: 'Checklist' })).toBeVisible()
  })

  test('a second tap on a button closes its menu', async ({ page, app }) => {
    await setup(page, app)
    await write(page, 'one')
    await card(page, 'one').getByRole('button', { name: /^Open/ }).tap()
    for (const name of ['Color', 'Labels']) {
      const button = dialog(page).getByRole('button', { name, exact: true })
      const menu = dialog(page).getByRole('group', { name, exact: true })
      await button.tap()
      await expect(menu).toBeVisible()
      // Whole on the screen and above the button.
      const below = (await button.boundingBox())!
      await expect
        .poll(async () => {
          const box = (await menu.boundingBox())!
          return [box.x, box.width, box.y + box.height <= below.y - 14]
        })
        .toEqual([8, 374, true])
      await button.tap()
      await expect(menu).toBeHidden()
      await page.waitForTimeout(100)
      await expect(menu).toBeHidden()
    }
    await expect(dialog(page)).toBeVisible()
  })

  test('text tools slide in and nothing waits for them', async ({ page, app }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await setup(page, app)
    await page.getByRole('button', { name: 'Take a note…' }).tap()
    // They do not move while the note opens.
    const moving = () =>
      dialog(page)
        .locator('.toolbar')
        .evaluate(
          (tools) =>
            [...tools.children].flatMap((tool) =>
              tool.getAnimations().filter((animation) => !(animation instanceof CSSTransition)),
            ).length,
        )
    await expect(dialog(page)).toBeVisible()
    expect(await moving()).toBe(0)
    const started = await dialog(page)
      .getByRole('button', { name: 'Text format' })
      .evaluate(async (button: HTMLElement) => {
        button.click()
        await new Promise(requestAnimationFrame)
        return button.parentElement!.getAnimations({ subtree: true }).map((animation) => {
          const { duration, delay } = animation.effect!.getTiming()
          return Number(duration) + (delay ?? 0)
        })
      })
    expect(started.length).toBeGreaterThanOrEqual(5)
    expect(Math.max(...started)).toBeLessThanOrEqual(200)
    await dialog(page).getByRole('button', { name: 'Bold' }).tap()
    await page.keyboard.type('fat')
    await expect.poll(() => app.onlyBody()).toBe('**fat**\n')
  })

  test('a line being written is not in the faded edge', async ({ page, app }) => {
    await setup(page, app)
    await page.getByRole('button', { name: 'Take a note…' }).tap()
    for (let i = 0; i < 40; i++) await page.keyboard.type(`${i}\n`)
    await page.keyboard.type('last')
    const line = (await editor(page).getByText('last').boundingBox())!
    const box = (await dialog(page).locator('.scroller').boundingBox())!
    expect(box.y + box.height - line.y - line.height).toBeGreaterThanOrEqual(30)
  })

  test('a note takes only the place above a keyboard', async ({ page, app }) => {
    await setup(page, app)
    await page.getByRole('button', { name: 'Take a note…' }).tap()
    for (let i = 0; i < 40; i++) await page.keyboard.type(`${i}\n`)
    await page.keyboard.type('last')
    const whole = (await dialog(page).boundingBox())!
    // The browser of the tests has no keyboard, so only what it would report is changed.
    const keyboard = (height: number, top: number) =>
      page.evaluate(
        ([height, top]) => {
          Object.defineProperty(visualViewport!, 'height', { value: height, configurable: true })
          Object.defineProperty(visualViewport!, 'offsetTop', { value: top, configurable: true })
          visualViewport!.dispatchEvent(new Event('resize'))
        },
        [height, top] as const,
      )
    const visible = whole.height - 300
    // Safari shows a part of the page between the window and the keyboard, so no notes can be there.
    const behind = () =>
      page.evaluate(() => {
        const color = (element: Element) => getComputedStyle(element).backgroundColor
        const window = color(document.querySelector('dialog')!)
        return {
          isHidden: [...document.querySelectorAll('main, button')]
            .filter((element) => !element.closest('dialog'))
            .every((element) => getComputedStyle(element).visibility === 'hidden'),
          sameColor: [document.documentElement, document.body].every((e) => color(e) === window),
        }
      })
    expect(await behind()).toEqual({ isHidden: false, sameColor: false })
    for (const top of [0, 120]) {
      await keyboard(visible, top)
      await expect
        .poll(async () => {
          const { y, height } = (await dialog(page).boundingBox())!
          return [y, height]
        })
        .toEqual([top, visible])
      const tools = (await dialog(page).getByRole('button', { name: 'Text format' }).boundingBox())!
      expect(tools.y).toBeGreaterThanOrEqual(top)
      // While writing, there are no actions and the line that is being written is in sight.
      await expect(dialog(page).getByRole('button', { name: 'Color' })).toBeHidden()
      await expect
        .poll(async () => {
          const line = (await editor(page).getByText('last').boundingBox())!
          return line.y > top && line.y + line.height < top + visible
        })
        .toBe(true)
    }

    expect(await behind()).toEqual({ isHidden: true, sameColor: true })

    // A field for a new label opens the keyboard too, the menu then fits above it.
    await editor(page).blur()
    await dialog(page).getByRole('button', { name: 'Labels' }).tap()
    const menu = dialog(page).getByRole('group', { name: 'Labels' })
    await menu.getByRole('textbox').tap()
    await expect
      .poll(async () => {
        const { y, height } = (await menu.boundingBox())!
        return y >= 120 && y + height <= 120 + visible
      })
      .toBe(true)
    await page.goBack()

    await keyboard(whole.height, 0)
    await expect.poll(() => dialog(page).boundingBox()).toEqual(whole)
    expect(await behind()).toEqual({ isHidden: false, sameColor: false })
  })

  test('an app on the home screen of an iPhone has no pages to slide between', async ({
    page,
    app,
  }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
    await setup(page, app)
    const steps = await page.evaluate(() => history.length)
    await write(page, 'one')
    await card(page, 'one').getByRole('button', { name: /^Open/ }).tap()
    await expect(page).toHaveURL(/\?note=/)
    await dialog(page).getByRole('button', { name: 'Color', exact: true }).tap()
    const colors = dialog(page).getByRole('group', { name: 'Color', exact: true })
    await expect(colors).toBeVisible()
    await dialog(page).getByRole('button', { name: 'Color', exact: true }).tap()
    await expect(colors).toBeHidden()

    // The open note survives a reload and can be closed.
    await page.reload()
    await expect(editor(page)).toHaveText('one')
    await close(page)
    await expect(page).not.toHaveURL(/note=/)

    await page.getByRole('button', { name: 'Menu', exact: true }).tap()
    await menu(page, 'Archive')
    await expect(page).toHaveURL(/#\/archive$/)
    await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
    await page.getByRole('button', { name: 'Menu', exact: true }).tap()
    await menu(page, 'Settings')
    await expect(page).toHaveURL(/#\/settings$/)
    expect(await page.evaluate(() => history.length)).toBe(steps)
  })

  test('holding a card starts a selection', async ({ page, app }) => {
    await setup(page, app)
    for (const text of ['one', 'two', 'three']) await write(page, text)
    const { hold } = await finger(page)
    await hold(200, await middle(page, 'two'))
    const bar = page.getByRole('toolbar', { name: 'selected' })
    await expect(bar).toHaveAccessibleName('1 selected')
    await card(page, 'three').tap()
    await expect(bar).toHaveAccessibleName('2 selected')
    await expect(dialog(page)).toHaveCount(0)
    await bar.getByRole('button', { name: 'Pin' }).tap()
    await expect(page.getByRole('heading', { name: 'Pinned' })).toBeVisible()
    await page.goBack()
    await expect(bar).toHaveCount(0)
    // A pinned card can be moved after the same time, without moving it is selected.
    await hold(200, await middle(page, 'two'))
    await expect(bar).toHaveAccessibleName('1 selected')
    await bar.getByRole('button', { name: 'Delete' }).tap()
    await expect(cards(page)).toHaveCount(2)
  })

  test('images are browsed by moving a finger', async ({ page, app }) => {
    await setup(page, app)
    await page.getByRole('button', { name: 'Take a note…' }).tap()
    const buffer = await sharp({
      create: { width: 300, height: 200, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer()
    const file = (name: string) => ({ name, mimeType: 'image/png', buffer })
    await page.getByLabel('Add image').setInputFiles([file('a.png'), file('b.png')])
    const images = editor(page).locator('img:not(.ProseMirror-separator)')
    await expect(images).toHaveCount(2)
    await images.first().tap()
    const viewer = page.getByRole('dialog', { name: 'Image' })
    await expect(viewer.getByText('1 / 2')).toBeVisible()
    await expect(viewer.getByRole('button', { name: 'Remove image' })).not.toBeFocused()

    // Two fingers enlarge only the image.
    const { swipe, touches } = await finger(page)
    const image = viewer.locator('img').first()
    const width = async () => Math.round((await image.boundingBox())!.width)
    const left = async () => Math.round((await image.boundingBox())!.x)
    const pinch = async (from: number, to: number) => {
      const both = (half: number): [number, number][] => [
        [195 - half, 400],
        [195 + half, 400],
      ]
      await touches('touchStart', both(from))
      for (let i = 1; i <= 6; i++) await touches('touchMove', both(from + ((to - from) * i) / 6))
      await touches('touchEnd', [])
    }
    await pinch(40, 120)
    expect(await width()).toBe(1170)
    expect(await page.evaluate(() => visualViewport!.scale)).toBe(1)
    // One finger moves it, up to its edge and never to the next one.
    const before = await left()
    await swipe(300, 200, 400)
    expect(await left()).toBe(before - 100)
    for (let i = 0; i < 4; i++) await swipe(350, 30, 400, 0)
    expect(await left()).toBe(390 - 1170)
    await expect(viewer.getByText('1 / 2')).toBeVisible()
    // A tap or two fingers bring back the whole one and browsing works again.
    await viewer.tap({ position: { x: 200, y: 400 } })
    await expect.poll(width).toBe(390)
    await pinch(40, 120)
    await pinch(120, 30)
    await expect.poll(width).toBe(390)
    await swipe(330, 60, 400, 0)
    await expect(viewer.getByText('2 / 2')).toBeVisible()
    await page.goBack()
    await expect(viewer).toHaveCount(0)
    await expect(dialog(page)).toBeVisible()
  })
})

test('notes get lost in the bar only when they go under it', async ({ page, app }) => {
  await setup(page, app)
  await page.setViewportSize({ width: 390, height: 300 })
  for (const name of ['one', 'two', 'three', 'four']) await write(page, name)
  const fade = () =>
    page.evaluate(() =>
      Number(getComputedStyle(document.querySelector('header')!, '::after').opacity),
    )
  const scroll = (y: number) => page.evaluate((y) => scrollTo(0, y), y)
  await scroll(0)
  await expect.poll(fade).toBe(0)
  await scroll(20)
  await expect.poll(fade).toBe(0.5)
  await scroll(60)
  await expect.poll(fade).toBe(1)
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await expect.poll(fade).toBe(0)
})

test('a long title is shown whole and stays one line', async ({ page, app }) => {
  await setup(page, app)
  await page.setViewportSize({ width: 390, height: 700 })
  await write(page, 'text')
  await card(page, 'text').getByRole('button', { name: /^Open/ }).click()
  const title = dialog(page).getByRole('textbox', { name: 'Title' })
  const height = async () => (await title.boundingBox())!.height
  await title.fill('Short')
  const line = await height()
  // From one line the arrow goes to the text at once.
  await title.press('Home')
  await title.press('ArrowDown')
  await expect(editor(page)).toBeFocused()

  const long = 'A title that does not fit in one line of a phone '.repeat(3).trim()
  await title.fill(long)
  await expect.poll(height).toBeGreaterThanOrEqual(3 * line)
  expect(await title.evaluate((field) => field.scrollHeight - field.clientHeight)).toBe(0)
  // Between its lines the arrow moves the cursor.
  await title.press('Control+Home')
  await title.press('ArrowDown')
  await expect(title).toBeFocused()
  await title.press('Control+End')
  await title.evaluate((field: HTMLTextAreaElement) => {
    field.setRangeText('\nend', field.value.length, field.value.length, 'end')
    field.dispatchEvent(new InputEvent('input', { bubbles: true }))
  })
  await expect(title).toHaveValue(`${long} end`)
  await title.press('Enter')
  await expect(editor(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(card(page, 'text').getByRole('heading')).toHaveText(`${long} end`)
})

test('an image has its place in the open note before it loads', async ({ page, app }) => {
  await setup(page, app)
  await page.setViewportSize({ width: 390, height: 800 })
  await page.getByRole('button', { name: 'Take a note…' }).click()
  for (const [width, height] of [
    [900, 1200],
    [120, 60],
  ] as const) {
    const buffer = await sharp({ create: { width, height, channels: 3, background: 'teal' } })
      .png()
      .toBuffer()
    await dialog(page)
      .getByLabel('Add image')
      .setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer })
  }
  await expect(editor(page).locator('img:not(.upload)')).toHaveCount(2)
  await page.keyboard.type('under')
  await saved(page)
  await page.keyboard.press('Escape')
  await expect(page.locator('article img')).toHaveCount(2)

  // Another visit, where the full images take long.
  let send = () => {}
  const wait = new Promise<void>((resolve) => (send = resolve))
  await page.route(/attachments\/(?!thumb_)/, async (route) => {
    await wait
    await route.continue()
  })
  await page.reload()
  await expect(page.locator('article img')).toHaveCount(2)
  await card(page, 'under').getByRole('button', { name: /^Open/ }).click()
  const places = () =>
    editor(page)
      .locator('img, p')
      .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().top))
  await expect(editor(page).locator('img.loading')).toHaveCount(2)
  const before = await places()
  send()
  await expect(editor(page).locator('img.loading')).toHaveCount(0)
  // A thumbnail has whole pixels, so its shape is a bit different.
  const after = await places()
  after.forEach((top, index) => expect(Math.abs(top - before[index]!)).toBeLessThan(1))
})

test('cards on a phone are close together and dots follow the text', async ({ page, app }) => {
  await setup(page, app)
  await page.setViewportSize({ width: 390, height: 800 })
  await write(page, Array.from({ length: 20 }, (_, index) => `line ${index + 1}`).join('\n'))
  await expect(cards(page).getByText('line 8…', { exact: true })).toBeVisible()
  await expect(cards(page).locator('p').filter({ hasText: /^…$/ })).toHaveCount(0)
  await write(page, 'short')
  const [first, second] = [
    (await cards(page).nth(0).boundingBox())!,
    (await cards(page).nth(1).boundingBox())!,
  ]
  expect(second.y - first.y - first.height).toBe(8)
})

test('the app speaks the language of the browser or the chosen one', async ({ browser, app }) => {
  const context = await browser.newContext({ locale: 'cs-CZ' })
  const page = await context.newPage()
  await page.goto(app.url)
  await expect(page.getByRole('heading', { name: 'Vytvořte si účet' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'cs')
  await page.getByLabel('Uživatelské jméno').fill('admin')
  await page.getByLabel('Heslo', { exact: true }).fill('correct horse battery')
  await page.getByLabel('Heslo znovu').fill('correct horse battery')
  await page.getByRole('button', { name: 'Vytvořit účet' }).click()
  await expect(page.getByRole('button', { name: 'Napsat poznámku…' })).toBeVisible()

  // Czech has different words for two notes and for five.
  const ids = Array.from({ length: 5 }, () => newId())
  for (const [index, id] of ids.entries()) {
    await page.request.put(`${app.url}/api/notes/${id}`, {
      data: { content: { title: `Note ${index}`, body: '', baseHash: null }, meta: {} },
      headers: { Origin: app.url },
    })
  }
  await page.reload()
  await expect(page.getByRole('article')).toHaveCount(5)
  const archive = async (count: number) => {
    const cards = page.getByRole('article')
    for (let index = 0; index < count; index++) {
      await cards.nth(index).click({ modifiers: ['Control'] })
    }
    await page.getByRole('toolbar').getByRole('button', { name: 'Archivovat' }).click()
  }
  await archive(2)
  await expect(page.getByText('2 poznámky archivovány')).toBeVisible()
  await page.getByRole('button', { name: 'Zpět' }).click()
  await expect(page.getByRole('article')).toHaveCount(5)
  await archive(5)
  await expect(page.getByText('5 poznámek archivováno')).toBeVisible()

  await page.goto(`${app.url}/#/settings`)
  await page.getByLabel('Jazyk').selectOption('Deutsch')
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await page.getByLabel('Sprache').selectOption('English')
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await context.close()
})
