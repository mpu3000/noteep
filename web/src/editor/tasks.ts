import {
  parseMarkdown,
  serializeMarkdown,
  type Block,
  type Doc,
  type ListItem,
} from './markdown.ts'

/** All checklist items in the order they are read, nested ones right after their parent. */
export const taskItems = (doc: Doc): ListItem[] => {
  const found: ListItem[] = []
  const walk = (blocks: Block[]) => {
    for (const block of blocks) {
      if (block.type === 'paragraph' || block.type === 'image') continue
      for (const item of block.content) {
        if (item.type === 'taskItem') found.push(item)
        walk(item.content)
      }
    }
  }
  walk(doc.content)
  return found
}

/** Plain text of the first line of an item. */
export const taskText = (item: ListItem): string => {
  const [first] = item.content
  if (first?.type !== 'paragraph') return ''
  return (first.content ?? []).map((node) => node.text ?? '').join('')
}

/**
 * Checks or unchecks the item at an index. A card shows only the start of a note, so the text of the
 * item, possibly cut off, has to match too. Returns null when it does not.
 */
export const toggleTask = (
  body: string,
  index: number,
  text: string,
): { body: string; checked: boolean } | null => {
  const doc = parseMarkdown(body)
  const item = taskItems(doc)[index]
  if (!item || !taskText(item).startsWith(text)) return null
  const checked = !item.attrs?.checked
  item.attrs = { checked }
  return { body: serializeMarkdown(doc), checked }
}

/**
 * Puts the items at the given indexes where they belong: checked ones to the ends of their lists, in
 * the given order, unchecked ones above the first checked one.
 */
export const settleTasks = (body: string, indexes: number[]): string => {
  const doc = parseMarkdown(body)
  const all = taskItems(doc)
  const moved = indexes.map((index) => all[index]).filter((item) => item !== undefined)
  const walk = (blocks: Block[]) => {
    for (const block of blocks) {
      if (block.type === 'paragraph' || block.type === 'image') continue
      const ending = moved.filter((item) => item.attrs?.checked && block.content.includes(item))
      const others = block.content.filter((item) => !ending.includes(item))
      const first = others.findIndex((item) => item.attrs?.checked)
      const isRising = (item: ListItem, index: number) =>
        first >= 0 && index > first && !item.attrs?.checked && moved.includes(item)
      const rising = others.filter(isRising)
      const rest = others.filter((item, index) => !isRising(item, index))
      if (rising.length > 0) rest.splice(first, 0, ...rising)
      block.content = [...rest, ...ending]
      for (const item of block.content) walk(item.content)
    }
  }
  walk(doc.content)
  return serializeMarkdown(doc)
}

/** A checked item with something unchecked under it stays, nothing unfinished may disappear. */
const isDone = (item: ListItem): boolean =>
  item.attrs?.checked === true &&
  item.content.every(
    (block) => block.type === 'paragraph' || block.type === 'image' || block.content.every(isDone),
  )

/** The same text without checked items. */
export const withoutDone = (doc: Doc): Doc => {
  const clean = (blocks: Block[]): Block[] =>
    blocks.flatMap((block): Block[] => {
      if (block.type === 'paragraph' || block.type === 'image') return [block]
      const content = block.content
        .filter((item) => !isDone(item))
        .map((item) => ({ ...item, content: clean(item.content) }))
      return content.length > 0 ? [{ ...block, content }] : []
    })
  return { ...doc, content: clean(doc.content) }
}

/** The same text with nothing checked. */
export const withoutChecks = (doc: Doc): Doc => {
  const copy = structuredClone(doc)
  for (const item of taskItems(copy)) item.attrs = { checked: false }
  return copy
}
