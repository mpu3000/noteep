import { Extension } from '@tiptap/core'
import { Plugin, TextSelection, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { isStill } from '../motion.ts'
import { ITEM_MOVED } from './checklist-sink.ts'

/** Shorter than the time after which phones start to select a text. */
const LONG_PRESS_MS = 350
/** A finger that moves sooner is scrolling. */
const TOUCH_TOLERANCE = 8
const SCROLL_EDGE = 48
const SCROLL_STEP = 8
const SLIDE_MS = 150

/** Position of the innermost checklist item with the cursor. */
const currentItem = ({ selection: { $from } }: EditorState): number | null => {
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'taskItem') return $from.before(depth)
  }
  return null
}

/** Moves an item of the list that starts at `listStart` to another place in it. */
const moveItem = (view: EditorView, listStart: number, from: number, to: number) => {
  const { state } = view
  const list = state.doc.resolve(listStart).parent
  const item = list.maybeChild(from)
  if (!item || from === to || to < 0 || to >= list.childCount) return false
  const startOf = (index: number) => {
    let pos = listStart
    for (let i = 0; i < index; i++) pos += list.child(i).nodeSize
    return pos
  }
  const old = startOf(from)
  // Behind the item at `to` when moving down. The moved one is already gone from there.
  const place = to < from ? startOf(to) : startOf(to + 1) - item.nodeSize
  const tr = state.tr
    .setMeta(ITEM_MOVED, true)
    .delete(old, old + item.nodeSize)
    .insert(place, item)
  const { anchor, head } = state.selection
  if (Math.min(anchor, head) > old && Math.max(anchor, head) < old + item.nodeSize) {
    // The cursor travels with the item it is in.
    tr.setSelection(TextSelection.create(tr.doc, anchor + place - old, head + place - old))
  }
  view.dispatch(tr)
  return true
}

const moveByKey = (view: EditorView, step: number) => {
  const pos = currentItem(view.state)
  if (pos === null || !view.editable) return false
  const $item = view.state.doc.resolve(pos)
  moveItem(view, $item.start(), $item.index(), $item.index() + step)
  view.dispatch(view.state.tr.scrollIntoView())
  return true
}

/**
 * Items are moved inside their list by the handle or, when the text is only being read on a touch
 * screen, by a long press anywhere on the item. The others make room while it moves.
 */
const drag = (view: EditorView) => {
  let item: HTMLElement | null = null
  let dragging = false
  let rows: HTMLElement[] = []
  let boxes: { top: number; height: number }[] = []
  let from = 0
  let to = 0
  let start = { x: 0, y: 0 }
  let y = 0
  let startScroll = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let frame = 0
  /** The end of dragging is not a tap. */
  let justDragged = false

  const scroller = () => view.dom.closest<HTMLElement>('.scroller')!
  const isCurrent = () =>
    rows.length === item?.parentElement?.children.length &&
    rows.every((row) => row.parentElement === item?.parentElement)

  const follow = () => {
    // The list was changed meanwhile on another device.
    if (!isCurrent()) return finish()
    const { top, height } = boxes[from]!
    const last = boxes.at(-1)!
    const moved = y - start.y + scroller().scrollTop - startScroll
    const shift = Math.min(
      last.top + last.height - height - top,
      Math.max(boxes[0]!.top - top, moved),
    )
    const middle = (box: { top: number; height: number }) => box.top + box.height / 2
    to = from
    while (to > 0 && top + shift < middle(boxes[to - 1]!)) to--
    while (to < rows.length - 1 && top + shift + height > middle(boxes[to + 1]!)) to++
    rows.forEach((row, index) => {
      if (index === from) row.style.transform = `translateY(${shift}px)`
      else {
        const isBetween = index > from ? index <= to : index >= to
        const room = index > from ? -height : height
        row.style.transform = isBetween ? `translateY(${room}px)` : ''
      }
    })
  }

  const scroll = () => {
    frame = requestAnimationFrame(scroll)
    const { top, bottom } = scroller().getBoundingClientRect()
    const before = scroller().scrollTop
    if (y < top + SCROLL_EDGE) scroller().scrollTop -= SCROLL_STEP
    else if (y > bottom - SCROLL_EDGE) scroller().scrollTop += SCROLL_STEP
    if (scroller().scrollTop !== before) follow()
  }

  const begin = () => {
    rows = [...item!.parentElement!.children] as HTMLElement[]
    boxes = rows.map((row) => {
      const { top, height } = row.getBoundingClientRect()
      return { top, height }
    })
    from = to = rows.indexOf(item!)
    startScroll = scroller().scrollTop
    dragging = true
    // Before the phone starts to select the text under the finger.
    scroller().dataset.dragging = ''
    for (const row of rows) row.dataset.drag = row === item ? 'moved' : 'aside'
    frame = requestAnimationFrame(scroll)
  }

  const finish = () => {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    removeEventListener('pointermove', onpointermove)
    removeEventListener('pointerup', onpointerup)
    removeEventListener('pointercancel', finish)
    removeEventListener('keydown', onescape, true)
    if (dragging) {
      delete scroller().dataset.dragging
      for (const row of rows) {
        delete row.dataset.drag
        row.style.transform = ''
      }
      justDragged = true
      setTimeout(() => (justDragged = false))
    }
    item = null
    dragging = false
  }

  const onpointermove = (event: PointerEvent) => {
    y = event.clientY
    if (dragging) follow()
    else if (Math.hypot(event.clientX - start.x, y - start.y) > TOUCH_TOLERANCE) finish()
  }

  const onpointerup = () => {
    if (!dragging || !isCurrent()) return finish()
    const list = item!.parentElement!
    const before = item!.getBoundingClientRect().top
    const [oldPlace, place] = [from, to]
    finish()
    moveItem(view, view.posAtDOM(list, 0), oldPlace, place)
    const row = list.children[place]
    const shift = before - (row?.getBoundingClientRect().top ?? before)
    if (shift === 0 || isStill()) return
    row!.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], {
      duration: SLIDE_MS,
      easing: 'ease-out',
    })
  }

  /** Escape only puts the item back, the note stays open. */
  const onescape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !dragging) return
    event.preventDefault()
    event.stopPropagation()
    finish()
  }

  const onpointerdown = (event: PointerEvent) => {
    // A second finger means zooming.
    if (item) return finish()
    const place = event.target as HTMLElement
    const isGrip = place.matches('.grip')
    const canPress = event.pointerType !== 'mouse' && !view.hasFocus()
    if (event.button !== 0 || !view.editable || (!isGrip && !canPress)) return
    item = place.closest<HTMLElement>('li[data-checked]')
    if (!item) return
    start = { x: event.clientX, y: event.clientY }
    y = event.clientY
    addEventListener('pointermove', onpointermove)
    addEventListener('pointerup', onpointerup)
    addEventListener('pointercancel', finish)
    addEventListener('keydown', onescape, true)
    if (isGrip) begin()
    else timer = setTimeout(begin, LONG_PRESS_MS)
  }

  // The text would scroll under the finger.
  const ontouchmove = (event: TouchEvent) => {
    if (dragging) event.preventDefault()
  }
  const onend = (event: Event) => {
    if (dragging || justDragged) event.preventDefault()
  }
  /** Pressing the handle must not move the cursor or select anything. */
  const onmousedown = (event: MouseEvent) => {
    if ((event.target as HTMLElement).matches('.grip')) event.preventDefault()
  }

  const { dom } = view
  dom.addEventListener('pointerdown', onpointerdown)
  dom.addEventListener('mousedown', onmousedown)
  dom.addEventListener('touchmove', ontouchmove, { passive: false })
  dom.addEventListener('touchend', onend, { passive: false })
  dom.addEventListener('contextmenu', onend)
  return {
    destroy: () => {
      finish()
      dom.removeEventListener('pointerdown', onpointerdown)
      dom.removeEventListener('mousedown', onmousedown)
      dom.removeEventListener('touchmove', ontouchmove)
      dom.removeEventListener('touchend', onend)
      dom.removeEventListener('contextmenu', onend)
    },
  }
}

export const ChecklistDrag = Extension.create({
  name: 'checklistDrag',

  addKeyboardShortcuts() {
    return {
      'Alt-ArrowUp': () => moveByKey(this.editor.view, -1),
      'Alt-ArrowDown': () => moveByKey(this.editor.view, 1),
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        view: drag,
        props: {
          // A touch screen shows the handle only in the item that is being written.
          decorations: (state) => {
            const pos = currentItem(state)
            const node = pos === null ? null : state.doc.nodeAt(pos)
            if (pos === null || !node) return null
            const current = Decoration.node(pos, pos + node.nodeSize, { class: 'current' })
            return DecorationSet.create(state.doc, [current])
          },
        },
      }),
    ]
  },
})
