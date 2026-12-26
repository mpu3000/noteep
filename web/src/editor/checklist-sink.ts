import { Extension } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { isStill } from '../motion.ts'

const DELAY_MS = 3000
const MOVE_MS = 350

/** An item that was checked or unchecked and soon goes to its place. */
interface Pending {
  pos: number
  checked: boolean
  due: number
}

/** Set by a transaction that only moves an item. The user has chosen the place, so it stays there. */
export const ITEM_MOVED = 'checklistItemMoved'

const key = new PluginKey<Pending[]>('checklistSink')

/** Slides list items from their old places to the new ones after `move` changes their order. */
const animateMove = (
  view: EditorView,
  listPos: number,
  index: number,
  target: number,
  move: () => void,
) => {
  const rows = () => [...((view.nodeDOM(listPos) as HTMLElement | null)?.children ?? [])]
  const top = (row: Element) => row.getBoundingClientRect().top
  const before = rows().map(top)
  move()
  if (isStill()) return
  const after = rows()
  for (const row of after) for (const animation of row.getAnimations()) animation.cancel()
  before.splice(target, 0, ...before.splice(index, 1))
  after.forEach((row, at) => {
    const shift = (before[at] ?? top(row)) - top(row)
    if (shift === 0) return
    // Rows pass over each other, the background keeps their texts apart.
    const background = 'var(--surface)'
    row.animate(
      [
        { transform: `translateY(${shift}px)`, background },
        { transform: 'none', background },
      ],
      { duration: MOVE_MS, easing: 'ease-in-out' },
    )
  })
}

/** Where an item belongs in its list. Null when it is there already. */
const placeOf = (list: Node, index: number): number | null => {
  if (list.child(index).attrs.checked)
    return index < list.childCount - 1 ? list.childCount - 1 : null
  for (let i = 0; i < index; i++) if (list.child(i).attrs.checked) return i
  return null
}

/**
 * Moves checked items to the end of their list and unchecked ones above the first checked one. By
 * default also those that still wait.
 */
export const settleItems = (view: EditorView, now = Infinity) => {
  for (;;) {
    const { state } = view
    const next = key.getState(state)?.find((item) => item.due <= now)
    if (!next) return
    const tr = state.tr.setMeta(key, next)
    const item = state.doc.nodeAt(next.pos)
    let move = () => view.dispatch(tr)
    if (item?.type.name === 'taskItem') {
      const start = state.doc.resolve(next.pos)
      const [index, place] = [start.index(), placeOf(start.parent, start.index())]
      if (place !== null) {
        let target = start.start()
        for (let i = 0; i < place; i++) target += start.parent.child(i).nodeSize
        // Behind the last one. The moved one is already gone from there.
        if (place > index) target = start.end() - item.nodeSize
        tr.delete(next.pos, next.pos + item.nodeSize).insert(target, item)
        const { from, to } = state.selection
        // The cursor travels with the item it is in.
        if (from > next.pos && to < next.pos + item.nodeSize) {
          const shift = target - next.pos
          tr.setSelection(TextSelection.create(tr.doc, from + shift, to + shift))
        }
        // When the note is closing, nobody would see it.
        if (now !== Infinity) {
          move = () => animateMove(view, start.before(), index, place, () => view.dispatch(tr))
        }
      }
    }
    move()
  }
}

export const ChecklistSink = Extension.create({
  name: 'checklistSink',

  addProseMirrorPlugins() {
    return [
      new Plugin<Pending[]>({
        key,
        state: {
          init: () => [],
          apply(tr, pending, _, state) {
            const done = tr.getMeta(key) as Pending | undefined
            let result = pending.filter((item) => item !== done)
            if (!tr.docChanged) return result
            const isMove = tr.getMeta(ITEM_MOVED) !== undefined
            // Positions shift with every edit in front of the item.
            result = result
              .map((item) => ({ ...item, mapped: tr.mapping.mapResult(item.pos) }))
              .filter(({ mapped }) => !(isMove && mapped.deletedAfter))
              .filter(
                ({ mapped, checked }) => state.doc.nodeAt(mapped.pos)?.attrs.checked === checked,
              )
              .map(({ mapped, checked, due }) => ({ pos: mapped.pos, checked, due }))
            if (
              done ||
              isMove ||
              tr.getMeta('preventUpdate') !== undefined ||
              tr.getMeta('history$')
            ) {
              return result
            }
            const back = tr.mapping.invert()
            state.doc.descendants((node, pos) => {
              if (node.type.name !== 'taskItem') return
              const { checked } = node.attrs
              const before = tr.before.nodeAt(back.map(pos, -1))
              const isChanged = before?.type.name === 'taskItem' && before.attrs.checked !== checked
              if (isChanged) result.push({ pos, checked, due: Date.now() + DELAY_MS })
            })
            return result
          },
        },
        view: () => {
          let timer: ReturnType<typeof setTimeout> | undefined
          return {
            update(view) {
              clearTimeout(timer)
              const dues = key.getState(view.state)!.map((item) => item.due)
              if (dues.length === 0) return
              const run = () => {
                // Moving things during IME input would break the composition.
                if (view.composing) timer = setTimeout(run, 500)
                else settleItems(view, Date.now())
              }
              timer = setTimeout(run, Math.max(0, Math.min(...dues) - Date.now()))
            },
            destroy: () => clearTimeout(timer),
          }
        },
      }),
    ]
  },
})
