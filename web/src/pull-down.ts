import { duration } from './motion.ts'

/** How far a finger has to move before it is clear where it is going. */
const DECIDE = 10
/** Before the browser takes the movement for scrolling. */
const HOLD = 4
const FAR = 120
/** Pixels per millisecond. A quick flick is enough. */
const FLICK = 0.5
const MIN_DISTANCE = 40
const BACK_MS = 150

/**
 * Closes a window by pulling it down with a finger. It never starts where a finger can scroll, and
 * while somebody is writing it starts only outside of the text, such as on the bar at the top.
 */
export const pullDown =
  (close: () => void) =>
  (dialog: HTMLDialogElement): (() => void) => {
    let start: { x: number; y: number } | null = null
    let last = { y: 0, time: 0 }
    let speed = 0
    let moving = false

    const isWriting = () => {
      const focused = document.activeElement
      return (
        dialog.contains(focused) && focused!.matches('.ProseMirror, input:not([type=checkbox])')
      )
    }

    const canStart = (target: Element) => {
      // Above a keyboard the whole page can be moved, back down too.
      if ((visualViewport?.offsetTop ?? 0) > 0) return false
      for (let at: Element | null = target; at && at !== dialog; at = at.parentElement) {
        if (!/auto|scroll/.test(getComputedStyle(at).overflowY)) continue
        if (at.scrollHeight > at.clientHeight || isWriting()) return false
      }
      return true
    }

    const finish = (done: boolean) => {
      start = null
      if (!moving) return
      moving = false
      // It leaves from where the finger let it go.
      if (done) return close()
      const { transform } = dialog.style
      dialog.style.transform = ''
      delete dialog.dataset.pulled
      dialog.animate([{ transform }, { transform: 'none' }], {
        duration: duration(BACK_MS),
        easing: 'ease-out',
      })
    }

    const ontouchstart = (event: TouchEvent) => {
      // A second finger means zooming.
      if (event.touches.length > 1) return finish(false)
      const target = event.target as Element
      // Other windows and menus can be inside of this one.
      if (target.closest('dialog, [popover]') !== dialog || !canStart(target)) return
      const { clientX: x, clientY: y } = event.touches[0]!
      start = { x, y }
      last = { y, time: event.timeStamp }
      speed = 0
    }

    const ontouchmove = (event: TouchEvent) => {
      if (!start) return
      const { clientX: x, clientY: y } = event.touches[0]!
      if (!moving) {
        const [right, down] = [x - start.x, y - start.y]
        const isDown = down > Math.abs(right) * 1.5
        if (isDown && down > HOLD && event.cancelable) event.preventDefault()
        if (Math.hypot(right, down) < DECIDE) return
        // An item of a checklist is being moved, or the text is scrolling.
        const isDrag = dialog.querySelector('[data-dragging]') !== null
        if (isDrag || !isDown || !event.cancelable) {
          start = null
          return
        }
        moving = true
        start = { x, y }
        dialog.dataset.pulled = ''
      }
      if (event.cancelable) event.preventDefault()
      const time = event.timeStamp
      if (time > last.time) speed = (y - last.y) / (time - last.time)
      last = { y, time }
      dialog.style.transform = `translateY(${Math.max(0, y - start.y)}px)`
    }

    const ontouchend = (event: TouchEvent) => {
      if (!start) return
      // A finger that stopped before it was lifted is not a flick.
      if (event.timeStamp - last.time > 100) speed = 0
      const distance = last.y - start.y
      finish(speed > -FLICK && (distance > FAR || (speed > FLICK && distance > MIN_DISTANCE)))
    }
    const ontouchcancel = () => finish(false)

    dialog.addEventListener('touchstart', ontouchstart, { passive: true })
    dialog.addEventListener('touchmove', ontouchmove, { passive: false })
    dialog.addEventListener('touchend', ontouchend)
    dialog.addEventListener('touchcancel', ontouchcancel)
    return () => {
      dialog.removeEventListener('touchstart', ontouchstart)
      dialog.removeEventListener('touchmove', ontouchmove)
      dialog.removeEventListener('touchend', ontouchend)
      dialog.removeEventListener('touchcancel', ontouchcancel)
    }
  }
