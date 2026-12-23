const MIN_COLUMN = 240
const GAP = 16

/**
 * Places children into columns, always under the shortest one, so the order reads left to right.
 * The order in the document stays the same, which keeps keyboard navigation natural.
 */
export const masonry = (container: HTMLElement): (() => void) => {
  let frame = 0
  const layout = () => {
    frame = 0
    const width = container.clientWidth
    const items = [...container.children] as HTMLElement[]
    const columns = Math.max(width < 420 ? 1 : 2, Math.floor((width + GAP) / (MIN_COLUMN + GAP)))
    const columnWidth = (width - GAP * (columns - 1)) / columns
    for (const item of items) {
      item.style.position = 'absolute'
      item.style.width = `${columnWidth}px`
    }
    const itemHeights = items.map((item) => item.offsetHeight)
    const bottoms = Array<number>(columns).fill(0)
    items.forEach((item, index) => {
      const column = bottoms.indexOf(Math.min(...bottoms))
      item.style.left = `${column * (columnWidth + GAP)}px`
      item.style.top = `${bottoms[column]}px`
      bottoms[column]! += itemHeights[index]! + GAP
    })
    container.style.height = `${Math.max(0, Math.max(...bottoms) - GAP)}px`
  }
  const schedule = () => {
    frame ||= requestAnimationFrame(layout)
  }

  const sizes = new ResizeObserver(schedule)
  const observeAll = () => {
    sizes.disconnect()
    sizes.observe(container)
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
    cancelAnimationFrame(frame)
    sizes.disconnect()
    children.disconnect()
  }
}
