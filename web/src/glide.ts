import { gridOf } from './masonry.ts'
import { isStill } from './motion.ts'

const MOVE = { duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
const NOTE = { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
const FADE_MS = 100

const cards = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>('article[data-id]')]
const cardOf = (page: ParentNode, id: string) =>
  page.querySelector<HTMLElement>(`article[data-id="${id}"]`)
const isVisible = ({ top, bottom }: DOMRect) => bottom > 0 && top < innerHeight

/** The frame in which an open note looks like its card. */
const asCard = (note: DOMRect, card: DOMRect, radius: string): Keyframe => {
  const scale = card.width / note.width
  const hidden = Math.max(0, note.height - card.height / scale)
  return {
    transform: `translate(${card.left - note.left}px, ${card.top - note.top}px) scale(${scale})`,
    clipPath: `inset(0 0 ${hidden}px round ${radius})`,
  }
}
/** With the shadow around it. */
const asNote = (radius: string): Keyframe => ({
  transform: 'none',
  clipPath: `inset(-64px round ${radius})`,
})

/** An opened note grows from its card. */
export const growFromCard = (dialog: HTMLElement, id: string) => {
  const card = cardOf(document, id)?.getBoundingClientRect()
  if (isStill() || !card || !isVisible(card)) return
  const { borderRadius } = getComputedStyle(dialog)
  dialog.style.transformOrigin = '0 0'
  dialog.animate(
    [
      { ...asCard(dialog.getBoundingClientRect(), card, borderRadius), opacity: 0 },
      { opacity: 1, offset: 0.4 },
      { ...asNote(borderRadius), opacity: 1 },
    ],
    NOTE,
  )
}

/** A picture of the open note. The note itself is closed at once and nothing waits for this. */
const copyOf = (dialog: HTMLElement) => {
  const box = dialog.getBoundingClientRect()
  const { borderRadius } = getComputedStyle(dialog)
  const copy = dialog.cloneNode(true) as HTMLElement
  copy.inert = true
  copy.ariaHidden = 'true'
  copy.classList.add('leaving')
  copy.removeAttribute('aria-label')
  Object.assign(copy.style, {
    top: `${box.top}px`,
    left: `${box.left}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    // The note may have been pulled down, `box` counts with that.
    transform: 'none',
  })
  // A copy has only what is written in the page, not what was typed or scrolled.
  const fields = copy.querySelectorAll('input')
  dialog.querySelectorAll('input').forEach((field, index) => {
    if (field.type === 'checkbox') fields[index]!.checked = field.checked
    else if (field.type !== 'file') fields[index]!.value = field.value
  })
  const title = dialog.querySelector('textarea')
  if (title) copy.querySelector('textarea')!.value = title.value
  const scroll = dialog.querySelector('.scroller')?.scrollTop ?? 0
  return (target: DOMRect | undefined) => {
    document.body.append(copy)
    copy.querySelector('.scroller')?.scrollTo(0, scroll)
    const frames =
      target && isVisible(target)
        ? [
            asNote(borderRadius),
            { opacity: 1, offset: 0.9 },
            { ...asCard(box, target, borderRadius), opacity: 0 },
          ]
        : [{ opacity: 1 }, { opacity: 0 }]
    const animation = copy.animate(frames, target ? NOTE : { duration: FADE_MS })
    animation.finished.catch(() => {}).finally(() => copy.remove())
  }
}

/**
 * Remembers where the cards are before the page changes. The returned function is called after the
 * change: it lets them glide to their new places and sends a note that was just closed to its card.
 */
export const watchCards = (page: HTMLElement, closed: string | null): (() => void) | null => {
  if (isStill() || page.querySelector('[data-dragging], [data-sliding]')) return null
  const before = new Map(cards(page).map((card) => [card, card.getBoundingClientRect()]))
  const places = new Map([...before].map(([card, box]) => [card.dataset.id, box]))
  const dialog = closed && document.querySelector<HTMLElement>('dialog.note:not(.leaving)')
  const leave = dialog ? copyOf(dialog) : null
  return () => {
    for (const grid of page.querySelectorAll<HTMLElement>('.grid')) gridOf(grid)?.arrange(null)
    const all = cards(page)
    for (const card of all) {
      for (const animation of card.getAnimations()) if (animation.id === 'glide') animation.cancel()
    }
    const after = all.map((card) => ({ card, box: card.getBoundingClientRect() }))
    leave?.(after.find(({ card }) => card.dataset.id === closed)?.box)
    for (const { card, box } of after) {
      const old = places.get(card.dataset.id)
      if (!isVisible(box) && !(old && isVisible(old))) continue
      const [x, y] = old ? [old.left - box.left, old.top - box.top] : [0, 0]
      if (old && Math.hypot(x, y) < 1) continue
      const from = old ? { transform: `translate(${x}px, ${y}px)` } : { opacity: 0 }
      card.animate([from, {}], { ...MOVE, id: 'glide' })
    }
  }
}
