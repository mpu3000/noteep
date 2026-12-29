import { findAttachments } from '../../shared/attachments.ts'
import type { Note } from '../../shared/types.ts'
import type { Block, Doc, InlineNode, ListItem, Paragraph } from './editor/markdown.ts'

/** Lines of text on a card. The rest is in the open note. A phone has less space. */
export const maxLines = (phone: boolean) => (phone ? 8 : 10)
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

/** The dots are right behind the last word, never on their own line. */
const addDots = (paragraph: Paragraph): Paragraph => {
  const content = [...(paragraph.content ?? [])]
  while (content.length > 0) {
    const last = content.pop()!
    const text = last.text?.replace(/[\s.,:;…]+$/, '')
    if (!text) continue
    content.push({ ...last, text })
    break
  }
  return { ...paragraph, content: [...content, { type: 'text', text: '…' }] }
}

/** A checklist says how many items are missing instead. */
const endWithDots = (blocks: Block[]): Block[] => {
  const last = blocks.at(-1)
  if (last?.type === 'paragraph') return [...blocks.slice(0, -1), addDots(last)]
  if (last?.type !== 'bulletList' && last?.type !== 'orderedList') return blocks
  const item = last.content.at(-1)
  if (!item) return blocks
  const content = [...last.content.slice(0, -1), { ...item, content: endWithDots(item.content) }]
  return [...blocks.slice(0, -1), { ...last, content }]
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
      content.push({ ...node, text: start.replace(/\s+\S*$/, '') })
      break
    }
  }
  return addDots({ ...paragraph, content })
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
  lines: number,
): { doc: Doc; isCut: boolean } => {
  if (!isPart && countLines(doc.content, perLine) <= lines + TOLERANCE) {
    return { doc, isCut: false }
  }
  let left = lines
  const cut = (blocks: Block[]): Block[] => {
    const result: Block[] = []
    for (const block of blocks) {
      if (left <= 0) break
      if (block.type === 'image') result.push(block)
      else if (block.type === 'paragraph') {
        const length = linesOf(block, perLine)
        result.push(length <= left ? block : cutParagraph(block, left, perLine))
        left -= length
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
  return { doc: { ...doc, content: endWithDots(cut(doc.content)) }, isCut: true }
}

/** More than a card can ever show. Going through whole long notes would be slow. */
export const MAX_LENGTH = 2000
/** Letters that fit in a line of a card. */
export const perLine = (narrow: boolean) => (narrow ? 19 : 32)

/** The text of a note without its images. */
export const textOf = (body: string) =>
  body.replace(/^[ \t]*!\[[^\]\n]*\]\([^)\n]*\)[ \t]*(\n+|$)/gm, '')

interface Card {
  width: number
  narrow: boolean
  lines: number
  /** The highest image. */
  maxImage: number
  sizeOf: (file: string) => readonly [number, number]
}

/** About how high a card would be, without drawing it. In pixels, but only for comparing cards. */
export const estimateHeight = (
  note: Note,
  { width, narrow, lines: most, maxImage, sizeOf }: Card,
): number => {
  const images = findAttachments(note.body)
  let height = 2
  if (images.length === 1) {
    const [imageWidth, imageHeight] = sizeOf(images[0]!.file)
    height += Math.min(maxImage, (width * imageHeight) / imageWidth)
  } else if (images.length > 1) height += images.length === 2 ? width / 2 : width

  const text = textOf(note.body.slice(0, MAX_LENGTH)).trim()
  const inside = width - 28
  let parts = 0
  if (note.title) {
    height += 22 * Math.min(4, Math.ceil((note.title.length * 8.5) / inside))
    parts++
  }
  if (text) {
    let left = most
    for (const line of text.split('\n')) {
      if (left <= 0) {
        height += 25
        break
      }
      const isTask = /^\s*[-*+] \[[ xX]\] /.test(line)
      const letters = isTask ? line.length - 6 : line.length
      const lines = Math.max(1, Math.ceil(letters / perLine(narrow)))
      const drawn = Math.ceil(
        (Math.min(letters, left * perLine(narrow)) * 7) / (inside - (isTask ? 28 : 0)),
      )
      height += line.trim() ? 21 * Math.max(1, drawn) + (isTask ? 9 : 0) : 8
      if (line.trim()) left -= lines
    }
    parts++
  }
  if (note.labels.length > 0) {
    height += 32
    parts++
  }
  return parts > 0 ? height + 24 + 8 * (parts - 1) : height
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
