/** Less than this are only bars of the browser. */
const MIN_HEIGHT = 120

/**
 * A keyboard on a phone covers the page without making it smaller. The browser then moves the whole
 * page, together with windows on it. So they get the size and the place of what is left above it.
 */
class Keyboard {
  /** The visible part of the page while the keyboard is open. */
  area = $state.raw<{ top: number; height: number } | null>(null)

  constructor() {
    const viewport = window.visualViewport
    if (!viewport) return
    const measure = () => {
      const page = document.documentElement
      const { height, offsetTop: top, scale } = viewport
      // It is smaller also for an enlarged page.
      const isOpen = Math.abs(scale - 1) < 0.01 && page.clientHeight - height > MIN_HEIGHT
      if (isOpen) {
        page.style.setProperty('--visible-top', `${top}px`)
        page.style.setProperty('--visible-height', `${height}px`)
        page.style.setProperty('--covered', `${Math.max(0, page.clientHeight - top - height)}px`)
        const window = [...document.querySelectorAll('dialog.window:modal')].at(-1)
        if (window) page.style.setProperty('--window', getComputedStyle(window).backgroundColor)
      } else {
        for (const name of ['top', 'height']) page.style.removeProperty(`--visible-${name}`)
        for (const name of ['--covered', '--window']) page.style.removeProperty(name)
      }
      page.toggleAttribute('data-keyboard', isOpen)
      this.area = isOpen ? { top, height } : null
    }
    viewport.addEventListener('resize', measure)
    viewport.addEventListener('scroll', measure)
  }
}

export const keyboard = new Keyboard()
