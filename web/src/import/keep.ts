import { attachmentPath, type AttachmentRef } from '../../../shared/attachments.ts'
import { normalizeTitle } from '../../../shared/normalize.ts'
import { MAX_TITLE_LENGTH, type Color } from '../../../shared/types.ts'
import {
  matchBareUrl,
  serializeMarkdown,
  type Block,
  type InlineNode,
  type ListItem,
  type Mark,
} from '../editor/markdown.ts'

/** A note from Google Takeout, already checked and without everything the app does not use. */
export interface KeepNote {
  title: string
  text: string
  /** The same text with formatting. */
  html: string
  list: { text: string; html: string; checked: boolean }[]
  /** Pages from link previews. */
  links: { url: string; title: string }[]
  attachments: { name: string; isImage: boolean }[]
  color: Color
  labels: string[]
  pinned: boolean
  archived: boolean
  trashed: boolean
  created: number
  updated: number
}

const COLORS: Record<string, Color> = {
  RED: 'red',
  ORANGE: 'orange',
  YELLOW: 'yellow',
  GREEN: 'green',
  TEAL: 'teal',
  BLUE: 'blue',
  // Dark blue. There is only one blue here.
  CERULEAN: 'blue',
  PURPLE: 'purple',
  PINK: 'pink',
  BROWN: 'brown',
  GRAY: 'gray',
}

const LAST_TIME = Date.UTC(9999, 0)

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const objects = (value: unknown) => (Array.isArray(value) ? value.filter(isObject) : [])
const time = (usec: unknown): number | null => {
  const ms = Math.floor(Number(usec) / 1000)
  return ms > 0 && ms < LAST_TIME ? ms : null
}

/** Returns null for a file that is not a note from Keep. The name of the folder depends on language. */
export const parseKeepNote = (source: string): KeepNote | null => {
  let data: unknown
  try {
    data = JSON.parse(source.replace(/^\uFEFF/, ''))
  } catch {
    return null
  }
  if (!isObject(data) || typeof data.isTrashed !== 'boolean') return null
  if (!('userEditedTimestampUsec' in data || 'isPinned' in data)) return null
  const created = time(data.createdTimestampUsec)
  const updated = time(data.userEditedTimestampUsec)
  return {
    title: text(data.title),
    text: text(data.textContent),
    html: text(data.textContentHtml),
    list: objects(data.listContent).map((item) => ({
      text: text(item.text),
      html: text(item.textHtml),
      checked: item.isChecked === true,
    })),
    links: objects(data.annotations)
      .map((item) => ({ url: text(item.url), title: text(item.title) }))
      .filter(({ url }) => url),
    attachments: objects(data.attachments)
      .map((item) => ({ name: text(item.filePath), type: text(item.mimetype) }))
      .filter(({ name }) => name)
      .map(({ name, type }) => ({ name, isImage: !type || type.startsWith('image/') })),
    color: COLORS[text(data.color)] ?? 'default',
    labels: objects(data.labels)
      .map((label) => text(label.name))
      .filter(Boolean),
    pinned: data.isPinned === true,
    archived: data.isArchived === true,
    trashed: data.isTrashed,
    created: created ?? updated ?? 0,
    updated: updated ?? created ?? 0,
  }
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}
const decode = (html: string) =>
  html.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (match, dec, hex, name: string) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? match
    const code = dec ? Number(dec) : parseInt(hex as string, 16)
    return code <= 0x10ffff ? String.fromCodePoint(code) : match
  })

interface Style {
  bold: boolean
  italic: boolean
}
const PLAIN: Style = { bold: false, italic: false }

/**
 * Formatting of each visible character. The plain text decides what the note says: when the HTML
 * says anything else, its formatting is not used.
 */
const readStyles = (plain: string, html: string): Style[] => {
  const none = Array.from(plain.replace(/\s/g, ''), () => PLAIN)
  const styles: Style[] = []
  let found = ''
  const open: { tag: string; style: Style }[] = []
  for (const [part, closing, tagName, attributes = ''] of html.matchAll(
    /<(\/?)([a-z][a-z\d]*)([^>]*)>|<|[^<]+/gi,
  )) {
    const tag = tagName?.toLowerCase()
    const outer = open.at(-1)?.style ?? PLAIN
    if (!tag) {
      const chars = Array.from(decode(part).replace(/\s/g, ''))
      found += chars.join('')
      styles.push(...chars.map(() => outer))
    } else if (closing) {
      const at = open.findLastIndex((item) => item.tag === tag)
      if (at !== -1) open.length = at
    } else if (tag !== 'br' && !attributes.endsWith('/')) {
      const weight = /font-weight:\s*(\w+)/.exec(attributes)?.[1]
      const slant = /font-style:\s*(\w+)/.exec(attributes)?.[1]
      open.push({
        tag,
        style: {
          bold: weight
            ? weight === 'bold' || Number(weight) >= 600
            : outer.bold || /^(?:b|strong|h\d)$/.test(tag),
          italic: slant ? slant === 'italic' : outer.italic || /^(?:i|em)$/.test(tag),
        },
      })
    }
  }
  return found === plain.replace(/\s/g, '') ? styles : none
}

/** Lines of a text. An address becomes a link, like when it is typed in the app. */
const toLines = (plain: string, html: string): InlineNode[][] => {
  const styles = readStyles(plain, html)
  let at = 0
  return plain.split(/\r\n?|\n|\u2028/).map((line) => {
    const nodes: InlineNode[] = []
    let link: { href: string; end: number } | null = null
    let position = 0
    for (const char of line) {
      if (link && position >= link.end) link = null
      if (!link && /h/i.test(char)) {
        const href = matchBareUrl(line, position)
        if (href) link = { href, end: position + href.length }
      }
      const { bold, italic } = /\s/.test(char) ? PLAIN : (styles[at++] ?? PLAIN)
      const marks: Mark[] = [
        ...(link ? [{ type: 'link', attrs: { href: link.href } } as const] : []),
        ...(bold ? [{ type: 'bold' } as const] : []),
        ...(italic ? [{ type: 'italic' } as const] : []),
      ]
      nodes.push({ type: 'text', text: char, ...(marks.length > 0 && { marks }) })
      position += char.length
    }
    return nodes
  })
}

const joinLines = (lines: InlineNode[][]): Block => ({
  type: 'paragraph',
  content: lines.flatMap((line, i) => (i > 0 ? [{ type: 'hardBreak' } as const, ...line] : line)),
})

const isBlank = (line: InlineNode[]) => line.every((node) => !node.text?.trim())

const toParagraphs = (plain: string, html: string): Block[] => {
  const blocks: Block[] = []
  let lines: InlineNode[][] = []
  let blank = 0
  const flush = () => {
    if (lines.length > 0) blocks.push(joinLines(lines))
    lines = []
  }
  for (const line of toLines(plain, html)) {
    if (isBlank(line)) {
      flush()
      blank += 1
      continue
    }
    // One blank line separates paragraphs, the others are kept as empty ones.
    if (blocks.length > 0) for (; blank > 1; blank--) blocks.push({ type: 'paragraph' })
    blank = 0
    lines.push(line)
  }
  flush()
  return blocks
}

const toItem = ({ text, html, checked }: KeepNote['list'][number]): ListItem => ({
  type: 'taskItem',
  attrs: { checked },
  content: [joinLines(toLines(text.trim(), html))],
})

export const titleOf = (note: KeepNote): string =>
  normalizeTitle(note.title).slice(0, MAX_TITLE_LENGTH)

/** Images go first, Keep shows them above the text. */
export const bodyOf = (note: KeepNote, images: AttachmentRef[]): string => {
  const items = note.list.filter((item) => item.text.trim())
  const written = [note.text, ...items.map((item) => item.text)].join('\n')
  // Usually the address is in the text too. A page shared to Keep may have it only here.
  const links = note.links.filter(({ url }) => !written.includes(url))
  return serializeMarkdown({
    type: 'doc',
    content: [
      ...images.map((ref) => ({
        type: 'image' as const,
        attrs: { src: attachmentPath(ref), alt: '' },
      })),
      ...toParagraphs(note.text, note.html),
      ...(items.length > 0
        ? [
            {
              type: 'taskList' as const,
              // Checked items are at the end, the same as in the app.
              content: [
                ...items.filter((item) => !item.checked),
                ...items.filter((item) => item.checked),
              ].map(toItem),
            },
          ]
        : []),
      ...links.map(({ url, title }): Block => {
        const label = title.replace(/\s+/g, ' ').trim() || url
        return {
          type: 'paragraph',
          content: [{ type: 'text', text: label, marks: [{ type: 'link', attrs: { href: url } }] }],
        }
      }),
    ],
  })
}
