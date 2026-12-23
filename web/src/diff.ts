import { diffComm } from 'node-diff3'
import { normalizeBody, normalizeTitle } from '../../shared/normalize.ts'
import { parseMarkdown, type Block, type Doc } from './editor/markdown.ts'

interface Text {
  title: string
  body: string
}

/** One paragraph, image or item of a list. */
interface Line {
  /** Null for the title. */
  doc: Doc | null
  title: string
  /** How deep it is in lists. */
  depth: number
  /** Lines with the same key are the same. The number of an item does not matter. */
  key: string
}

export interface DiffLine extends Line {
  change: 'same' | 'added' | 'removed'
}

const toLines = ({ title, body }: Text): Line[] => {
  const lines: Line[] = []
  const add = (block: Block, depth: number, key: unknown = block) =>
    lines.push({
      doc: { type: 'doc', content: [block] },
      title: '',
      depth,
      key: JSON.stringify([depth, key]),
    })
  const walk = (blocks: Block[], depth: number) => {
    for (const block of blocks) {
      if (block.type === 'image') add(block, depth)
      else if (block.type === 'paragraph') {
        if (block.content) add(block, depth)
      } else {
        block.content.forEach((item, index) => {
          const isNested = (child: Block) => child.type !== 'paragraph'
          const own = item.content.filter((child) => !isNested(child))
          const list = { ...block, content: [{ ...item, content: own }] }
          if (block.attrs) list.attrs = { start: block.attrs.start + index }
          add(list, depth, [block.type, item.attrs, own])
          walk(item.content.filter(isNested), depth + 1)
        })
      }
    }
  }
  const cleanTitle = normalizeTitle(title)
  if (cleanTitle) lines.push({ doc: null, title: cleanTitle, depth: 0, key: cleanTitle })
  walk(parseMarkdown(normalizeBody(body)).content, 0)
  return lines
}

/** What changes when `from` is replaced by `to`. Removed lines come before the added ones. */
export const diffNotes = (from: Text, to: Text): DiffLine[] => {
  const [before, after] = [toLines(from), toLines(to)]
  const result: DiffLine[] = []
  let [i, j] = [0, 0]
  const keys = (lines: Line[]) => lines.map((line) => line.key)
  for (const part of diffComm(keys(before), keys(after))) {
    if (part.common) {
      // Numbers of items may differ, the ones to show are from the new text.
      for (const _ of part.common) result.push({ ...after[j++]!, change: 'same' })
      i += part.common.length
    } else {
      for (const _ of part.buffer1) result.push({ ...before[i++]!, change: 'removed' })
      for (const _ of part.buffer2) result.push({ ...after[j++]!, change: 'added' })
    }
  }
  return result
}
