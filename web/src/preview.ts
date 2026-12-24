import type { Block, Doc, InlineNode, ListItem, Paragraph } from './editor/markdown.ts'

/** Lines of text on a card. The rest is in the open note. */
const MAX_LINES = 10
/** Hiding just a line or two would only make people open the note. */
const TOLERANCE = 2

const lengthOf = (node: InlineNode) => node.text?.length ?? 0

/** Estimated from the number of letters. It only decides where to end, so it can be a little off. */
const linesOf = ({ content = [] }: Paragraph, perLine: number): number => {
  const lengths = [0]
  for (const node of content) {
    if (node.type === 'hardBreak') lengths.push(0)
    else lengths[lengths.length - 1]! += lengthOf(node)
  }
  return lengths.reduce((sum, length) => sum + Math.max(1, Math.ceil(length / perLine)), 0)
}

/** The start of a paragraph, ending between words. */
const cutParagraph = (paragraph: Paragraph, lines: number, perLine: number): Paragraph => {
  const content: InlineNode[] = []
  let left = lines * perLine
  for (const node of paragraph.content ?? []) {
    if (node.type === 'hardBreak') {
      // The rest of the line stays empty.
      left = (Math.ceil(left / perLine) - 1) * perLine
      if (left <= 0) break
      content.push(node)
    } else if (lengthOf(node) <= left) {
      content.push(node)
      left -= lengthOf(node)
    } else {
      const start = node.text!.slice(0, left)
      content.push({ ...node, text: start.replace(/\s+\S*$/, '').replace(/[\s.,:;]+$/, '') })
      break
    }
  }
  return { ...paragraph, content: [...content, { type: 'text', text: '…' }] }
}

const countLines = (blocks: Block[], perLine: number): number =>
  blocks.reduce((sum, block) => {
    if (block.type === 'image') return sum
    if (block.type === 'paragraph') return sum + linesOf(block, perLine)
    return sum + block.content.reduce((all, item) => all + countLines(item.content, perLine), 0)
  }, 0)

/**
 * The start of a note that fits on a card. `isCut` is true when something is missing. `isPart` says
 * that the document itself is only a part of the note.
 */
export const shorten = (
  doc: Doc,
  perLine: number,
  isPart: boolean,
): { doc: Doc; isCut: boolean } => {
  if (!isPart && countLines(doc.content, perLine) <= MAX_LINES + TOLERANCE) {
    return { doc, isCut: false }
  }
  let left = MAX_LINES
  const cut = (blocks: Block[]): Block[] => {
    const result: Block[] = []
    for (const block of blocks) {
      if (left <= 0) break
      if (block.type === 'image') result.push(block)
      else if (block.type === 'paragraph') {
        const lines = linesOf(block, perLine)
        result.push(lines <= left ? block : cutParagraph(block, left, perLine))
        left -= lines
      } else {
        const items: ListItem[] = []
        for (const item of block.content) {
          if (left <= 0) break
          items.push({ ...item, content: cut(item.content) })
        }
        result.push({ ...block, content: items })
      }
    }
    return result
  }
  return { doc: { ...doc, content: cut(doc.content) }, isCut: true }
}

/** Plain text, to find out whether a word is seen on the card. */
export const plainText = (blocks: Block[]): string =>
  blocks
    .map((block) => {
      if (block.type === 'image') return ''
      if (block.type === 'paragraph') {
        return (block.content ?? []).map((node) => node.text ?? '\n').join('')
      }
      return block.content.map((item) => plainText(item.content)).join('\n')
    })
    .join('\n')
