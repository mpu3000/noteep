const MIN_COLUMN = 240
const GAP = 16
const PHONE_GAP = 8

export interface Slot {
  left: number
  top: number
}

interface Grid {
  /** Where the items would be in this order. */
  slots: (items: HTMLElement[]) => Slot[]
  /** Shows the items in another order than they have in the document, null ends it. */
  arrange: (items: HTMLElement[] | null) => void
}
const grids = new WeakMap<HTMLElement, Grid>()
export const gridOf = (container: HTMLElement): Grid | undefined => grids.get(container)

/**
 * Places children into columns, always under the shortest one, so the order reads left to right.
 * The order in the document stays the same, which keeps keyboard navigation natural.
 * Runs again when the width of the page changes.
 */
export const masonry =
  (twoOnPhone: boolean, _width: number, onlayout: () => void) =>
  (container: HTMLElement): (() => void) => {
    let arranged: HTMLElement[] | null = null

    const measure = () => {
      const width = container.clientWidth
      const phone = width < 420
      const gap = phone ? PHONE_GAP : GAP
      const columns = Math.max(
        phone && !twoOnPhone ? 1 : 2,
        Math.floor((width + gap) / (MIN_COLUMN + gap)),
      )
      return { gap, columns, columnWidth: (width - gap * (columns - 1)) / columns }
    }

    const place = (items: HTMLElement[], { gap, columns, columnWidth } = measure()) => {
      const heights = items.map((item) => item.offsetHeight)
      const bottoms = Array<number>(columns).fill(0)
      const slots = heights.map((height): Slot => {
        const column = bottoms.indexOf(Math.min(...bottoms))
        const top = bottoms[column]!
        bottoms[column] = top + height + gap
        return { left: column * (columnWidth + gap), top }
      })
      return { slots, height: Math.max(0, Math.max(...bottoms) - gap) }
    }

    const layout = () => {
      const items = arranged ?? ([...container.children] as HTMLElement[])
      const sizes = measure()
      for (const item of items) {
        item.style.position = 'absolute'
        item.style.width = `${sizes.columnWidth}px`
      }
      const { slots, height } = place(items, sizes)
      items.forEach((item, index) => {
        item.style.left = `${slots[index]!.left}px`
        item.style.top = `${slots[index]!.top}px`
      })
      container.style.height = `${height}px`
      onlayout()
    }
    grids.set(container, {
      slots: (items) => place(items).slots,
      arrange: (items) => {
        arranged = items
        layout()
      },
    })
    // Before the browser draws, so the cards never cover each other. The container is not observed,
    // because its height changes here.
    const sizes = new ResizeObserver(layout)
    const observeAll = () => {
      sizes.disconnect()
      for (const item of container.children) sizes.observe(item)
    }
    const children = new MutationObserver(() => {
      observeAll()
      layout()
    })
    children.observe(container, { childList: true })
    observeAll()
    layout()
    return () => {
      sizes.disconnect()
      children.disconnect()
    }
  }
