import { duration } from './motion.ts'

const MAX = 6
/** Almost the whole image is meant to be the whole image. */
const WHOLE = 1.05
const BACK_MS = 150

interface Fingers {
  x: number
  y: number
  /** Between two of them. */
  distance: number
}

/** One dimension: the image covers the screen, or stays in its middle when it is smaller. */
const fit = (at: number, scale: number, screen: number, size: number) => {
  const margin = (screen - size) / 2
  if (size * scale <= screen) return (screen - screen * scale) / 2
  return Math.min(-margin * scale, Math.max(screen - (margin + size) * scale, at))
}

/**
 * Zooms an image with two fingers and moves it with one. The zoom of the browser would enlarge the
 * whole page, moving would scroll to the next image and the page would stay enlarged after closing.
 */
export const pinch = (
  area: HTMLElement,
  current: () => HTMLImageElement | null,
  onzoom: (zoomed: boolean) => void,
) => {
  let image: HTMLImageElement | null = null
  let [scale, x, y] = [1, 0, 0]
  let from: (Fingers & { scale: number; left: number; top: number }) | null = null

  const read = (touches: TouchList): Fingers => {
    const box = area.getBoundingClientRect()
    const [a, b = a] = [touches[0]!, touches[1]]
    return {
      x: (a.clientX + b.clientX) / 2 - box.left,
      y: (a.clientY + b.clientY) / 2 - box.top,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    }
  }

  const reset = () => {
    from = null
    if (!image) return
    const { transform } = image.style
    image.style.transform = ''
    image.animate([{ transform }, { transform: 'none' }], {
      duration: duration(BACK_MS),
      easing: 'ease-out',
    })
    image = null
    ;[scale, x, y] = [1, 0, 0]
    onzoom(false)
  }

  /** Also when a finger is added or lifted, so that the image does not jump. */
  const begin = (touches: TouchList) => {
    from = { ...read(touches), scale, left: x, top: y }
  }

  const ontouchstart = (event: TouchEvent) => {
    if (event.touches.length > 1 && !image) {
      image = current()
      if (image) onzoom(true)
    }
    if (image) begin(event.touches)
  }

  const ontouchmove = (event: TouchEvent) => {
    if (!image || !from) return
    if (event.cancelable) event.preventDefault()
    const now = read(event.touches)
    if (from.distance > 0 && now.distance > 0) {
      scale = Math.min(MAX, Math.max(1, (from.scale * now.distance) / from.distance))
    }
    const grown = scale / from.scale
    const { clientWidth: width, clientHeight: height } = area
    const { naturalWidth, naturalHeight } = image
    const ratio = Math.min(width / (naturalWidth || 1), height / (naturalHeight || 1))
    // What was under the fingers stays there.
    x = fit(now.x - (from.x - from.left) * grown, scale, width, naturalWidth * ratio)
    y = fit(now.y - (from.y - from.top) * grown, scale, height, naturalHeight * ratio)
    image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
  }

  const ontouchend = (event: TouchEvent) => {
    if (!image) return
    if (event.touches.length > 0) begin(event.touches)
    else if (scale < WHOLE) reset()
    else from = null
  }

  area.addEventListener('touchstart', ontouchstart, { passive: true })
  area.addEventListener('touchmove', ontouchmove, { passive: false })
  area.addEventListener('touchend', ontouchend)
  area.addEventListener('touchcancel', ontouchend)
  return { reset }
}
