import { duration } from './motion.ts'

/** How far a finger has to move before it is clear where it is going. */
const DECIDE = 10
/** Pixels per millisecond. A quick flick is enough, the menu does not have to be pulled half way. */
const FLICK = 0.4

interface Drawer {
  menu: HTMLElement
  shade: HTMLElement
  isOpen: () => boolean
  setOpen: (open: boolean) => void
}

/**
 * Opens the menu by moving a finger to the right and closes it by moving it back. It can start
 * anywhere, because phones use the very edge of the screen for going back.
 */
export const swipeMenu = ({ menu, shade, isOpen, setOpen }: Drawer): (() => void) => {
  const small = matchMedia('(max-width: 899px)')
  let start: { x: number; y: number } | null = null
  let last = { x: 0, time: 0 }
  let speed = 0
  let moving = false

  const position = (x: number) => {
    const width = menu.offsetWidth
    const from = isOpen() ? width : 0
    return Math.min(width, Math.max(0, from + x - start!.x))
  }

  const end = (open: boolean) => {
    start = null
    if (!moving) return
    moving = false
    for (const element of [menu, shade]) delete element.dataset.moving
    menu.style.transform = ''
    shade.style.opacity = ''
    setOpen(open)
  }

  const ontouchstart = (event: TouchEvent) => {
    // A second finger means zooming.
    if (event.touches.length > 1) return end(isOpen())
    const place = event.target as HTMLElement
    if (!small.matches || place.closest('dialog, [popover], input, select, textarea')) return
    if (document.querySelector('dialog[open]')) return
    const { clientX: x, clientY: y } = event.touches[0]!
    start = { x, y }
    last = { x, time: event.timeStamp }
    speed = 0
  }

  const ontouchmove = (event: TouchEvent) => {
    if (!start) return
    const { clientX: x, clientY: y } = event.touches[0]!
    if (!moving) {
      const [right, down] = [x - start.x, y - start.y]
      if (Math.hypot(right, down) < DECIDE) return
      // A pinned card is being dragged, the page is scrolling or there is nothing to pull there.
      const isDrag = document.querySelector('[data-dragging]') !== null
      if (isDrag || Math.abs(right) < Math.abs(down) * 1.5 || right > 0 === isOpen()) {
        start = null
        return
      }
      moving = true
      // The menu starts moving from where it is, without a jump.
      start = { x, y }
      for (const element of [menu, shade]) element.dataset.moving = ''
    }
    // The page must not scroll and the end of the movement is not a tap.
    event.preventDefault()
    const time = event.timeStamp
    if (time > last.time) speed = (x - last.x) / (time - last.time)
    last = { x, time }
    const shown = position(x)
    menu.style.transform = `translateX(${shown - menu.offsetWidth}px)`
    shade.style.opacity = String(shown / menu.offsetWidth)
  }

  const ontouchend = (event: TouchEvent) => {
    if (!moving) return end(isOpen())
    // A finger that stopped before it was lifted is not a flick.
    if (event.timeStamp - last.time > 100) speed = 0
    const isHalf = position(last.x) > menu.offsetWidth / 2
    end(Math.abs(speed) > FLICK ? speed > 0 : isHalf)
  }
  const ontouchcancel = () => end(isOpen())

  addEventListener('touchstart', ontouchstart, { passive: true })
  addEventListener('touchmove', ontouchmove, { passive: false })
  addEventListener('touchend', ontouchend)
  addEventListener('touchcancel', ontouchcancel)
  return () => {
    removeEventListener('touchstart', ontouchstart)
    removeEventListener('touchmove', ontouchmove)
    removeEventListener('touchend', ontouchend)
    removeEventListener('touchcancel', ontouchcancel)
  }
}

/** Part of the width of a card after which it goes away. */
const FAR = 0.4
const MIN_DISTANCE = 40
const LEAVE_MS = 140

export interface SwipedCard {
  id: string
  box: DOMRect
  /** Lifting the finger now moves the note. */
  isFar: boolean
}

interface CardSwipe {
  /** Whether the note can be moved this way right now. */
  canSwipe: (id: string) => boolean
  onchange: (card: SwipedCard | null) => void
  ondone: (id: string) => void
}

/** Lets a card be pulled to the left. What happens to the note is shown under it. */
export const swipeCards =
  ({ canSwipe, onchange, ondone }: CardSwipe) =>
  (page: HTMLElement): (() => void) => {
    let card: HTMLElement | null = null
    let box = new DOMRect()
    let start = { x: 0, y: 0 }
    let last = { x: 0, time: 0 }
    let speed = 0
    let moving = false

    const isFar = () => last.x - start.x < -box.width * FAR

    const slide = async (to: number) => {
      const { transform } = card!.style
      const frames = [{ transform }, { transform: `translateX(${to}px)` }]
      await card!
        .animate(frames, { duration: duration(LEAVE_MS), easing: 'ease-out' })
        .finished.catch(() => {})
    }

    const finish = async (done: boolean) => {
      const swiped = card
      if (!moving || !swiped) {
        card = null
        return
      }
      moving = false
      const { id } = swiped.dataset
      await slide(done ? -box.width - box.left : 0)
      card = null
      swiped.style.transform = ''
      delete swiped.dataset.swiped
      onchange(null)
      if (done && canSwipe(id!)) ondone(id!)
    }

    const ontouchstart = (event: TouchEvent) => {
      if (event.touches.length > 1) return void finish(false)
      if (card) return
      const touched = (event.target as Element).closest<HTMLElement>('article[data-id]')
      if (!touched || !canSwipe(touched.dataset.id!)) return
      const { clientX: x, clientY: y } = event.touches[0]!
      card = touched
      start = { x, y }
      last = { x, time: event.timeStamp }
      speed = 0
    }

    const ontouchmove = (event: TouchEvent) => {
      if (!card) return
      const { clientX: x, clientY: y } = event.touches[0]!
      if (!moving) {
        const [right, down] = [x - start.x, y - start.y]
        if (Math.hypot(right, down) < DECIDE) return
        const isDrag = page.querySelector('[data-dragging]') !== null
        // To the right it is the menu, see `swipeMenu`.
        if (isDrag || right > 0 || -right < Math.abs(down) * 1.5) {
          card = null
          return
        }
        moving = true
        start = { x, y }
        box = card.getBoundingClientRect()
        card.dataset.swiped = ''
      } else if (!event.cancelable) return
      event.preventDefault()
      const time = event.timeStamp
      if (time > last.time) speed = (x - last.x) / (time - last.time)
      last = { x, time }
      card.style.transform = `translateX(${Math.min(0, x - start.x)}px)`
      onchange({ id: card.dataset.id!, box, isFar: isFar() })
    }

    const ontouchend = (event: TouchEvent) => {
      if (event.timeStamp - last.time > 100) speed = 0
      const isFlick = speed < -FLICK && last.x - start.x < -MIN_DISTANCE
      void finish(speed < FLICK && (isFar() || isFlick))
    }
    const ontouchcancel = () => void finish(false)

    page.addEventListener('touchstart', ontouchstart, { passive: true })
    page.addEventListener('touchmove', ontouchmove, { passive: false })
    page.addEventListener('touchend', ontouchend)
    page.addEventListener('touchcancel', ontouchcancel)
    return () => {
      page.removeEventListener('touchstart', ontouchstart)
      page.removeEventListener('touchmove', ontouchmove)
      page.removeEventListener('touchend', ontouchend)
      page.removeEventListener('touchcancel', ontouchcancel)
    }
  }
