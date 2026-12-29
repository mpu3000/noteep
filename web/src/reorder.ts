import { tick } from 'svelte'
import { gridOf } from './masonry.ts'
import { duration } from './motion.ts'

const MOUSE_DISTANCE = 6
/** A finger that moves sooner is scrolling. */
const LONG_PRESS_MS = 400
const TOUCH_TOLERANCE = 8
const SCROLL_EDGE = 60
const SCROLL_STEP = 10
const HEADER = 56

const SLIDE_MS = 200
/** Pixels by which another place has to be closer, so that cards do not jump there and back. */
const STICKINESS = 12

/**
 * Lets children of a `masonry` container be dragged to another place, with a mouse or after a long
 * press with a finger, or moved by Shift and arrows. The others make room while it moves. At the end
 * it only reports the new place, the owner of the data changes the order.
 */
export const reorder =
  (onmove: (from: number, to: number, after: boolean) => void, canStart = () => true) =>
  (container: HTMLElement): (() => void) => {
    let item: HTMLElement | null = null
    let dragging = false
    let start = { x: 0, y: 0 }
    let point = { x: 0, y: 0 }
    /** Where on the card it is held. */
    let grip = { x: 0, y: 0 }
    let order: HTMLElement[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    let frame = 0

    const items = () => [...container.children] as HTMLElement[]

    const follow = () => {
      const grid = gridOf(container)
      // Notes can come and go meanwhile, for example from another device.
      const isCurrent = order.length === container.children.length
      if (!grid || !isCurrent || order.some((element) => element.parentElement !== container)) {
        return finish()
      }
      const box = container.getBoundingClientRect()
      const left = point.x - grip.x - box.left
      const top = point.y - grip.y - box.top
      const others = order.filter((element) => element !== item)
      const current = order.indexOf(item!)
      // Tries every place and takes the one closest to where the card is held.
      const distances = order.map((_, index) => {
        const slot = grid.slots(others.toSpliced(index, 0, item!))[index]!
        return Math.hypot(slot.left - left, slot.top - top) - (index === current ? STICKINESS : 0)
      })
      const best = distances.indexOf(Math.min(...distances))
      if (best !== current) {
        order = others.toSpliced(best, 0, item!)
        grid.arrange(order)
      }
      const slot = grid.slots(order)[best]!
      item!.style.transform = `translate(${left - slot.left}px, ${top - slot.top}px)`
    }

    const scroll = () => {
      frame = requestAnimationFrame(scroll)
      const before = scrollY
      if (point.y < HEADER + SCROLL_EDGE) scrollBy(0, -SCROLL_STEP)
      else if (point.y > innerHeight - SCROLL_EDGE) scrollBy(0, SCROLL_STEP)
      if (scrollY !== before) follow()
    }

    const begin = () => {
      dragging = true
      order = items()
      container.dataset.dragging = ''
      container.dataset.sliding = ''
      item!.dataset.dragged = ''
      frame = requestAnimationFrame(scroll)
    }

    /** Stops listening. Whatever was dragged slides to its place. */
    const finish = () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      removeEventListener('pointermove', onpointermove)
      removeEventListener('pointerup', onpointerup)
      removeEventListener('pointercancel', finish)
      removeEventListener('keydown', onescape, true)
      const card = item
      const wasDragging = dragging
      item = null
      dragging = false
      if (!card || !wasDragging) return
      delete container.dataset.dragging
      const from = card.getBoundingClientRect()
      // The order in the document changes first, until then the cards stay as they are.
      void tick().then(() => {
        gridOf(container)?.arrange(null)
        card.style.transform = ''
        const to = card.getBoundingClientRect()
        const shift = `translate(${from.left - to.left}px, ${from.top - to.top}px)`
        card.animate([{ transform: shift }, { transform: 'none' }], {
          duration: duration(SLIDE_MS),
          easing: 'ease-out',
        })
        setTimeout(() => {
          // It may have been picked up again.
          if (item !== card || !dragging) delete card.dataset.dragged
          if (!dragging) delete container.dataset.sliding
        }, SLIDE_MS)
      })
    }

    /** The end of dragging is not a click, the card must not open. */
    const ignore = (event: MouseEvent) => {
      event.preventDefault()
      event.stopPropagation()
    }
    const ignoreClick = () => addEventListener('click', ignore, true)
    const allowClick = () => removeEventListener('click', ignore, true)

    const onpointermove = (event: PointerEvent) => {
      point = { x: event.clientX, y: event.clientY }
      const distance = Math.hypot(point.x - start.x, point.y - start.y)
      if (!dragging) {
        if (event.pointerType === 'mouse') {
          if (distance < MOUSE_DISTANCE) return
          begin()
        } else {
          if (distance > TOUCH_TOLERANCE) finish()
          return
        }
      }
      follow()
    }

    const onpointerup = () => {
      if (dragging) {
        ignoreClick()
        setTimeout(allowClick)
        const list = items()
        const from = list.indexOf(item!)
        const place = order.indexOf(item!)
        const neighbor = order[place - 1] ?? order[place + 1]!
        if (place !== from) onmove(from, list.indexOf(neighbor), place > 0)
      }
      finish()
    }

    const onescape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !dragging) return
      event.preventDefault()
      event.stopPropagation()
      ignoreClick()
      addEventListener('pointerup', () => setTimeout(allowClick), { once: true })
      finish()
    }

    const onpointerdown = (event: PointerEvent) => {
      // A second finger means zooming.
      if (item) return finish()
      const place = event.target as HTMLElement
      if (event.button !== 0 || !canStart() || place.closest('.body a, input, .actions, .select'))
        return
      item = items().find((element) => element.contains(place)) ?? null
      if (!item) return
      const { left, top } = item.getBoundingClientRect()
      start = point = { x: event.clientX, y: event.clientY }
      grip = { x: point.x - left, y: point.y - top }
      if (event.pointerType !== 'mouse') timer = setTimeout(begin, LONG_PRESS_MS)
      addEventListener('pointermove', onpointermove)
      addEventListener('pointerup', onpointerup)
      addEventListener('pointercancel', finish)
      addEventListener('keydown', onescape, true)
    }

    // The page would scroll under the finger.
    const ontouchmove = (event: TouchEvent) => {
      if (dragging) event.preventDefault()
    }
    const oncontextmenu = (event: Event) => {
      if (dragging) event.preventDefault()
    }

    const onkeydown = (event: KeyboardEvent) => {
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
      const focused = event.target as HTMLElement
      if (!step || !event.shiftKey || !focused.matches('.open')) return
      event.preventDefault()
      const list = items()
      const from = list.findIndex((element) => element.contains(focused))
      if (!list[from + step]) return
      onmove(from, from + step, step > 0)
      // Moving an element in the page takes the focus away.
      void tick().then(() => focused.focus())
    }

    container.addEventListener('pointerdown', onpointerdown)
    container.addEventListener('touchmove', ontouchmove, { passive: false })
    container.addEventListener('contextmenu', oncontextmenu)
    container.addEventListener('keydown', onkeydown)
    return () => {
      finish()
      container.removeEventListener('pointerdown', onpointerdown)
      container.removeEventListener('touchmove', ontouchmove)
      container.removeEventListener('contextmenu', oncontextmenu)
      container.removeEventListener('keydown', onkeydown)
    }
  }
