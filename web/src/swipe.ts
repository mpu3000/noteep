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
