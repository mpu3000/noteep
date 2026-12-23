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

/** Moves the items at the given indexes to the ends of their lists, in the given order. */
export const sinkTasks = (body: string, indexes: number[]): string => {
  const doc = parseMarkdown(body)
  const all = taskItems(doc)
  const moved = indexes.map((index) => all[index]).filter((item) => item !== undefined)
  const walk = (blocks: Block[]) => {
    for (const block of blocks) {
      if (block.type === 'paragraph' || block.type === 'image') continue
      const ending = moved.filter((item) => block.content.includes(item))
      block.content = [...block.content.filter((item) => !ending.includes(item)), ...ending]
      for (const item of block.content) walk(item.content)
    }
  }
  walk(doc.content)
  return serializeMarkdown(doc)
}
