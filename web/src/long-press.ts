const LONG_PRESS_MS = 400
/** A finger that moves sooner is scrolling. */
const TOLERANCE = 8

/**
 * Selects a card held by a finger. A pinned one can be moved at the same moment, see `reorder.ts`, so
 * when the finger then moves, the card is not selected after all.
 */
export const longPress =
  (onselect: (id: string, on: boolean) => void) =>
  (page: HTMLElement): (() => void) => {
    let id: string | undefined
    let start = { x: 0, y: 0 }
    let timer: ReturnType<typeof setTimeout> | undefined
    let selected = false

    const ignore = (event: Event) => {
      event.preventDefault()
      event.stopPropagation()
    }

    const allowClick = () => removeEventListener('click', ignore, true)

    const stop = () => {
      clearTimeout(timer)
      id = undefined
      // Lifting the finger is not a tap.
      if (selected) {
        setTimeout(allowClick, 50)
        addEventListener('pointerdown', allowClick, { capture: true, once: true })
      }
      selected = false
    }

    const onpointerdown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return
      if (id || !event.isPrimary) return stop()
      const target = event.target as Element
      if (target.closest('.body a, input')) return
      id = target.closest<HTMLElement>('article[data-id]')?.dataset.id
      if (!id) return
      start = { x: event.clientX, y: event.clientY }
      timer = setTimeout(() => {
        selected = true
        addEventListener('click', ignore, true)
        onselect(id!, true)
      }, LONG_PRESS_MS)
    }

    const onpointermove = (event: PointerEvent) => {
      if (!id || Math.hypot(event.clientX - start.x, event.clientY - start.y) < TOLERANCE) return
      if (selected && page.querySelector('[data-dragging]')) onselect(id, false)
      stop()
    }

    const oncontextmenu = (event: Event) => {
      if (id) event.preventDefault()
    }

    page.addEventListener('pointerdown', onpointerdown)
    page.addEventListener('contextmenu', oncontextmenu)
    addEventListener('pointermove', onpointermove)
    addEventListener('pointerup', stop)
    addEventListener('pointercancel', stop)
    return () => {
      stop()
      page.removeEventListener('pointerdown', onpointerdown)
      page.removeEventListener('contextmenu', oncontextmenu)
      removeEventListener('pointermove', onpointermove)
      removeEventListener('pointerup', stop)
      removeEventListener('pointercancel', stop)
    }
  }
