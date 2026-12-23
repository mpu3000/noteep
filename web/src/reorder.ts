import { tick } from 'svelte'

const MOUSE_DISTANCE = 6
/** A finger that moves sooner is scrolling. */
const LONG_PRESS_MS = 400
const TOUCH_TOLERANCE = 8
const SCROLL_EDGE = 60
const SCROLL_STEP = 10
const HEADER = 56

type Side = 'left' | 'right' | 'top' | 'bottom'

/**
 * Lets children be dragged to another place, with a mouse or after a long press with a finger, or
 * moved by Shift and arrows. It only reports where, the owner of the data changes the order.
 */
export const reorder =
  (onmove: (from: number, to: number, after: boolean) => void) =>
  (container: HTMLElement): (() => void) => {
    let item: HTMLElement | null = null
    let dragging = false
    let start = { x: 0, y: 0, scroll: 0 }
    let point = { x: 0, y: 0 }
    let target: { element: HTMLElement; side: Side } | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let frame = 0

    const items = () => [...container.children] as HTMLElement[]

    const setTarget = (next: typeof target) => {
      if (next?.element === target?.element && next?.side === target?.side) return
      delete target?.element.dataset.drop
      target = next
      if (next) next.element.dataset.drop = next.side
    }

    const follow = () => {
      const { x, y } = point
      item!.style.transform = `translate(${x - start.x}px, ${y - start.y + scrollY - start.scroll}px)`
      const element = items().find((other) => {
        const { left, right, top, bottom } = other.getBoundingClientRect()
        return other !== item && x >= left && x <= right && y >= top && y <= bottom
      })
      if (!element) return
      const { left, top, width, height } = element.getBoundingClientRect()
      const oneColumn = width > container.clientWidth * 0.6
      if (oneColumn) setTarget({ element, side: y < top + height / 2 ? 'top' : 'bottom' })
      else setTarget({ element, side: x < left + width / 2 ? 'left' : 'right' })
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
      container.dataset.dragging = ''
      item!.dataset.dragged = ''
      frame = requestAnimationFrame(scroll)
    }

    const end = () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      removeEventListener('pointermove', onpointermove)
      removeEventListener('pointerup', onpointerup)
      removeEventListener('pointercancel', end)
      removeEventListener('keydown', onescape, true)
      setTarget(null)
      if (item) {
        item.style.transform = ''
        delete item.dataset.dragged
      }
      delete container.dataset.dragging
      item = null
      dragging = false
    }

    const onpointermove = (event: PointerEvent) => {
      point = { x: event.clientX, y: event.clientY }
      const distance = Math.hypot(point.x - start.x, point.y - start.y)
      if (!dragging) {
        if (event.pointerType === 'mouse') {
          if (distance < MOUSE_DISTANCE) return
          begin()
        } else {
          if (distance > TOUCH_TOLERANCE) end()
          return
        }
      }
      follow()
    }

    const onpointerup = () => {
      const [from, to] = [item, target]
      const moved = dragging
      const list = items()
      end()
      if (!moved) return
      // The card must not open.
      const ignore = (event: MouseEvent) => {
        event.preventDefault()
        event.stopPropagation()
      }
      addEventListener('click', ignore, { capture: true, once: true })
      setTimeout(() => removeEventListener('click', ignore, true))
      if (!to) return
      const after = to.side === 'right' || to.side === 'bottom'
      onmove(list.indexOf(from!), list.indexOf(to.element), after)
    }

    const onescape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !dragging) return
      event.preventDefault()
      event.stopPropagation()
      end()
    }

    const onpointerdown = (event: PointerEvent) => {
      // A second finger means zooming.
      if (item) return end()
      const place = event.target as HTMLElement
      if (event.button !== 0 || place.closest('a, input, .actions')) return
      item = items().find((element) => element.contains(place)) ?? null
      if (!item) return
      point = { x: event.clientX, y: event.clientY }
      start = { ...point, scroll: scrollY }
      if (event.pointerType !== 'mouse') timer = setTimeout(begin, LONG_PRESS_MS)
      addEventListener('pointermove', onpointermove)
      addEventListener('pointerup', onpointerup)
      addEventListener('pointercancel', end)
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
      end()
      container.removeEventListener('pointerdown', onpointerdown)
      container.removeEventListener('touchmove', ontouchmove)
      container.removeEventListener('contextmenu', oncontextmenu)
      container.removeEventListener('keydown', onkeydown)
    }
  }
