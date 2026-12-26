import { parseAttachmentPath } from '../../../shared/attachments.ts'

/**
 * Markdown <-> editor document.
 *
 * The app supports a small part of Markdown: paragraphs, bold, italic, links and three kinds of
 * lists. The important rule is that nothing else gets lost. Headings, tables, code or HTML from a
 * file edited by hand stay in the text as they are, and are saved back the same way.
 */

export interface Mark {
  type: 'bold' | 'italic' | 'link'
  attrs?: { href: string }
}
export interface InlineNode {
  type: 'text' | 'hardBreak'
  text?: string
  marks?: Mark[]
}
export interface Paragraph {
  type: 'paragraph'
  content?: InlineNode[]
}
export interface ListItem {
  type: 'listItem' | 'taskItem'
  attrs?: { checked: boolean }
  content: Block[]
}
export interface List {
  type: 'bulletList' | 'orderedList' | 'taskList'
  attrs?: { start: number }
  content: ListItem[]
}
/** Only images stored in the app. A picture from elsewhere stays in the text as it is. */
export interface ImageBlock {
  type: 'image'
  attrs: { src: string; alt: string }
}
export type Block = Paragraph | List | ImageBlock
export interface Doc {
  type: 'doc'
  content: Block[]
}

/** One character with its formatting. Both directions work with these instead of nested nodes. */
interface Char {
  char: string
  bold: boolean
  italic: boolean
  href: string | null
}

const isSpace = (char: string | undefined) => char === undefined || /\s/.test(char)
const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char)

/** Only these may be opened from a note. Everything else, like `javascript:`, stays plain text. */
export const isSafeUrl = (url: string): boolean => /^(https?:\/\/|mailto:|tel:)[^\s<>]+$/i.test(url)

// ---------------------------------------------------------------------------------------- inline

const ESCAPABLE = /[\\`*_[\]()!:.+~-]/
const BARE_URL = /^https?:\/\/[^\s<>]+/i

export const matchBareUrl = (text: string, at: number): string | null => {
  if (isWord(text[at - 1])) return null
  let url = BARE_URL.exec(text.slice(at, at + 4096))?.[0]
  if (!url) return null
  // Punctuation and formatting after a URL belong to the sentence.
  for (;;) {
    const last = url.at(-1)!
    const unpaired = last === ')' && url.split(')').length > url.split('(').length
    if (!unpaired && !/[.,;:!?'"*_\]\\`]/.test(last)) break
    url = url.slice(0, -1)
  }
  return /^https?:\/\/./i.test(url) ? url : null
}

const matchCode = (text: string, at: number): number | null => {
  const fence = /^`+/.exec(text.slice(at))![0]
  for (let i = at + fence.length; i < text.length; i++) {
    if (text[i] !== '`') continue
    const run = /^`+/.exec(text.slice(i))![0]
    if (run.length === fence.length) return i + run.length
    i += run.length - 1
  }
  return null
}

const matchLink = (
  text: string,
  at: number,
): { label: string; href: string; end: number } | null => {
  let depth = 0
  let close = at
  for (; close < text.length; close++) {
    const char = text[close]
    if (char === '\\') close++
    else if (char === '[') depth++
    else if (char === ']' && --depth === 0) break
  }
  if (close >= text.length || text[close + 1] !== '(') return null
  let end = close + 2
  for (let parens = 1; ; end++) {
    const char = text[end]
    if (isSpace(char)) return null
    if (char === '(') parens++
    else if (char === ')' && --parens === 0) break
  }
  const href = text.slice(close + 2, end)
  const label = text.slice(at + 1, close)
  return label.trim() && !label.includes('\n') && isSafeUrl(href)
    ? { label, href, end: end + 1 }
    : null
}

interface Delimiter {
  char: '*' | '_'
  count: number
  length: number
  opens: boolean
  closes: boolean
}
type Token = Char[] | Delimiter

const plain = (text: string, href: string | null = null): Char[] => {
  const chars: Char[] = []
  for (const char of text) chars.push({ char, bold: false, italic: false, href })
  return chars
}

/** Where something else than ordinary characters can start. */
const SPECIAL = /[\\`[*_!]|https?:\/\//gi

/** Emphasis by the CommonMark algorithm, except that punctuation next to `**` does not matter. */
const parseInline = (text: string, inLink = false): Char[] => {
  const tokens: Token[] = []
  let buffer: Char[] = []
  let imageAt = -1
  const flush = () => {
    if (buffer.length > 0) tokens.push(buffer)
    buffer = []
  }

  for (let i = 0; i < text.length;) {
    const char = text[i]!
    const next = text[i + 1]
    if (char === '\\' && next !== undefined && ESCAPABLE.test(next)) {
      buffer.push(...plain(next))
      i += 2
      continue
    }
    if (char === '`') {
      const end = matchCode(text, i) ?? i + /^`+/.exec(text.slice(i))![0].length
      buffer.push(...plain(text.slice(i, end)))
      i = end
      continue
    }
    if (char === '[' && !inLink) {
      const link = matchLink(text, i)
      if (link) {
        // Images are not editable yet, keep their source as text.
        if (imageAt === i) buffer.push(...plain(text.slice(i, link.end)))
        else {
          flush()
          tokens.push(parseInline(link.label, true).map((c) => ({ ...c, href: link.href })))
        }
        i = link.end
        continue
      }
    }
    if (char.toLowerCase() === 'h' && !inLink) {
      const url = matchBareUrl(text, i)
      if (url) {
        buffer.push(...plain(url, url))
        i += url.length
        continue
      }
    }
    if (char === '*' || char === '_') {
      let end = i
      while (text[end] === char) end++
      const before = text[i - 1]
      const after = text[end]
      const count = end - i
      flush()
      tokens.push({
        char,
        count,
        length: count,
        opens: !isSpace(after) && (char === '*' || !isWord(before)),
        closes: !isSpace(before) && (char === '*' || !isWord(after)),
      })
      i = end
      continue
    }
    if (char === '!') imageAt = i + 1
    SPECIAL.lastIndex = i + 1
    const end = SPECIAL.exec(text)?.index ?? text.length
    for (const item of plain(text.slice(i, end))) buffer.push(item)
    i = end
  }
  flush()

  // Pair up delimiters. Used ones shrink, the rest is printed as ordinary characters.
  for (let c = 0; c < tokens.length; c++) {
    const closer = tokens[c]!
    if (Array.isArray(closer) || !closer.closes) continue
    for (let o = c - 1; o >= 0 && closer.count > 0; o--) {
      const opener = tokens[o]!
      if (Array.isArray(opener) || opener.char !== closer.char) continue
      if (!opener.opens || opener.count === 0) continue
      const ambiguous = opener.closes || closer.opens
      const sum = opener.length + closer.length
      if (ambiguous && sum % 3 === 0 && !(opener.length % 3 === 0 && closer.length % 3 === 0)) {
        continue
      }
      while (opener.count > 0 && closer.count > 0) {
        const strong = opener.count >= 2 && closer.count >= 2
        for (const token of tokens.slice(o + 1, c)) {
          if (!Array.isArray(token)) token.opens = token.closes = false
          else for (const item of token) item[strong ? 'bold' : 'italic'] = true
        }
        opener.count -= strong ? 2 : 1
        closer.count -= strong ? 2 : 1
      }
    }
  }
  return tokens.flatMap((token) =>
    Array.isArray(token) ? token : plain(token.char.repeat(token.count)),
  )
}

const toNodes = (chars: Char[]): InlineNode[] => {
  const nodes: InlineNode[] = []
  let previous: Char | null = null
  for (const item of chars) {
    const { char, bold, italic, href } = item
    if (char === '\n') {
      nodes.push({ type: 'hardBreak' })
      previous = null
      continue
    }
    if (previous?.bold === bold && previous.italic === italic && previous.href === href) {
      nodes.at(-1)!.text += char
      continue
    }
    previous = item
    const marks: Mark[] = []
    if (href) marks.push({ type: 'link', attrs: { href } })
    if (bold) marks.push({ type: 'bold' })
    if (italic) marks.push({ type: 'italic' })
    nodes.push({ type: 'text', text: char, ...(marks.length > 0 && { marks }) })
  }
  return nodes
}

/** Spaces carry no visible bold or italic, so formatting there never has to be written. */
const toChars = (nodes: InlineNode[] = []): Char[] =>
  nodes.flatMap((node) => {
    if (node.type === 'hardBreak') return plain('\n')
    const has = (type: Mark['type']) => node.marks?.find((mark) => mark.type === type)
    const href = has('link')?.attrs?.href ?? null
    return Array.from(node.text ?? '', (char) => ({
      char,
      bold: !!has('bold') && !isSpace(char),
      italic: !!has('italic') && !isSpace(char),
      href: href && isSafeUrl(href) ? href : null,
    }))
  })

interface Style {
  escape: boolean
  italic: '*' | '_' | ''
  bold: '**' | ''
}

const escapeText = (text: string) =>
  text.replace(/[\\`*_[\]]/g, '\\$&').replace(/(https?):(?=\/\/)/gi, '$1\\:')

const writeEmphasis = (chars: Char[], style: Style): string => {
  const wants = (item: Char | undefined) => ({
    bold: !!item?.bold && style.bold !== '',
    italic: !!item?.italic && style.italic !== '',
  })
  let out = ''
  let text = ''
  let spaces = ''
  const open: ('bold' | 'italic')[] = []
  const delimiter = { bold: style.bold, italic: style.italic }
  const flush = () => {
    out += style.escape ? escapeText(text) : text
    text = ''
  }
  const switchTo = (target: { bold: boolean; italic: boolean }) => {
    const keep = open.findIndex((mark) => !target[mark])
    const closing = keep === -1 ? [] : open.splice(keep).reverse()
    const opening = (['bold', 'italic'] as const).filter(
      (mark) => target[mark] && !open.includes(mark),
    )
    if (closing.length + opening.length > 0) flush()
    out += closing.map((mark) => delimiter[mark]).join('')
    // Delimiters stick to words, spaces go between them.
    if (closing.length + opening.length > 0) out += spaces
    else text += spaces
    spaces = ''
    out += opening.map((mark) => delimiter[mark]).join('')
    open.push(...opening)
  }
  for (const item of chars) {
    if (isSpace(item.char)) {
      spaces += item.char
      continue
    }
    switchTo(wants(item))
    text += item.char
  }
  switchTo({ bold: false, italic: false })
  text += spaces
  flush()
  return out
}

/** Parentheses in pairs are fine, a lone one would end the link too early. */
const encodeParens = (href: string) => {
  let depth = 0
  for (const char of href) {
    if (char === '(') depth++
    else if (char === ')' && --depth < 0) break
  }
  return depth === 0 ? href : href.replaceAll('(', '%28').replaceAll(')', '%29')
}

const writeInline = (chars: Char[], style: Style): string => {
  let out = ''
  for (let i = 0; i < chars.length;) {
    const { href } = chars[i]!
    let end = i
    while (end < chars.length && chars[end]!.href === href) end++
    const run = chars.slice(i, end)
    const label = run.map((item) => item.char).join('')
    const text = writeEmphasis(run, style)
    if (!href || !label.trim()) out += text
    else if (label === href) out += text === href ? href : text.replace(escapeText(href), href)
    else {
      // `![text](url)` would be read as an image.
      if (style.escape) out = out.replace(/!$/, '\\!')
      out += `[${text}](${encodeParens(href)})`
    }
    i = end
  }
  return out
}

// ---------------------------------------------------------------------------------------- blocks

interface Marker {
  type: List['type']
  indent: number
  /** Column where the item text starts. */
  offset: number
  number: number
  checked: boolean
  text: string
}

const parseMarker = (line: string): Marker | null => {
  // `* * *` is a horizontal rule, not a list.
  if (/^[ \t]*([-*_])([ \t]*\1){2,}[ \t]*$/.test(line)) return null
  const match = /^([ \t]*)([-*+]|(\d{1,9})[.)])(?:([ \t]+)(.*)|)$/.exec(line)
  if (!match) return null
  const [, space = '', sign = '', number, gap = '', rest = ''] = match
  const indent = space.length
  const task = number === undefined ? /^\[([ xX])\](?:[ \t]+(.*)|)$/.exec(rest) : null
  return {
    type: task ? 'taskList' : number === undefined ? 'bulletList' : 'orderedList',
    indent,
    offset: indent + sign.length + 1,
    number: Number(number ?? 1),
    checked: task !== null && task[1] !== ' ',
    text: task ? (task[2] ?? '') : gap.slice(1) + rest,
  }
}

const isBlank = (line: string | undefined) => line === undefined || line.trim() === ''

const parseImage = (line: string): ImageBlock | null => {
  const match = /^[ \t]*!\[([^\]\\]*)\]\(([^\s()]+)\)[ \t]*$/.exec(line)
  return match && parseAttachmentPath(match[2]!)
    ? { type: 'image', attrs: { src: match[2]!, alt: match[1]! } }
    : null
}

const matchFence = (line: string) => /^[ \t]*(`{3,}|~{3,})[^`]*$/.exec(line)?.[1]

const paragraph = (chars: Char[]): Paragraph =>
  chars.length > 0 ? { type: 'paragraph', content: toNodes(chars) } : { type: 'paragraph' }

/** So many blank lines contain an empty paragraph. One of them separates it from what is above. */
const EMPTY_PARAGRAPH = 3

const parseBlocks = (lines: string[]): Block[] => {
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    if (isBlank(lines[i])) {
      let end = i
      while (end < lines.length && isBlank(lines[end])) end++
      // One blank line separates paragraphs, every two more are an empty paragraph.
      if (blocks.length > 0 && end < lines.length) {
        for (let extra = end - i - 1; extra >= 2; extra -= 2) blocks.push({ type: 'paragraph' })
      }
      i = end
      continue
    }

    const fence = matchFence(lines[i]!)
    if (fence) {
      // Code stays exactly as it is, including blank lines and things that look like lists.
      const close = lines.findIndex(
        (line, at) =>
          at > i && new RegExp(`^[ \\t]*${fence[0]}{${fence.length},}[ \\t]*$`).test(line),
      )
      if (close !== -1) {
        blocks.push(paragraph(plain(lines.slice(i, close + 1).join('\n'))))
        i = close + 1
        continue
      }
    }

    const image = parseImage(lines[i]!)
    if (image) {
      blocks.push(image)
      i++
      continue
    }

    const first = parseMarker(lines[i]!)
    if (first) {
      const list: List = { type: first.type, content: [] }
      if (first.type === 'orderedList') list.attrs = { start: first.number }
      while (i < lines.length) {
        const marker = parseMarker(lines[i]!)
        if (!marker || marker.type !== first.type || marker.indent !== first.indent) break
        const own = [marker.text]
        i++
        for (;;) {
          let end = i
          while (end < lines.length && isBlank(lines[end])) end++
          const line = lines[end]
          if (line === undefined) break
          const indent = /^[ \t]*/.exec(line)![0].length
          if (indent <= marker.indent) break
          while (i < end) own.push(lines[i++]!.trim())
          own.push(line.slice(Math.min(indent, marker.offset)))
          i++
        }
        const [text = '', ...rest] = own
        // The text next to the marker is always a paragraph, even when it looks like a list.
        let split = 0
        while (
          split < rest.length &&
          !isBlank(rest[split]) &&
          !parseMarker(rest[split]!) &&
          !parseImage(rest[split]!)
        ) {
          split++
        }
        const head = parseInline([text, ...rest.slice(0, split)].join('\n'))
        const content: Block[] = [paragraph(head), ...parseBlocks(rest.slice(split))]
        list.content.push(
          marker.type === 'taskList'
            ? { type: 'taskItem', attrs: { checked: marker.checked }, content }
            : { type: 'listItem', content },
        )
        // A blank line between items does not end the list, an empty paragraph does.
        let next = i
        while (next < lines.length && isBlank(lines[next])) next++
        if (next - i >= EMPTY_PARAGRAPH) break
        const following = next < lines.length ? parseMarker(lines[next]!) : null
        if (following?.type === first.type && following.indent === first.indent) i = next
      }
      blocks.push(list)
      continue
    }

    const start = i
    for (i++; i < lines.length && !isBlank(lines[i]); i++) {
      const marker = parseMarker(lines[i]!)
      // "1985. something" in the middle of a paragraph is a sentence, not a list.
      if (marker && (marker.type !== 'orderedList' || marker.number === 1)) break
      if (matchFence(lines[i]!) || parseImage(lines[i]!)) break
    }
    blocks.push(paragraph(parseInline(lines.slice(start, i).join('\n'))))
  }
  return blocks
}

const signature = (chars: Char[]) =>
  JSON.stringify(
    chars.map(({ char, bold, italic, href }) => {
      const visible = !isSpace(char)
      return [char, bold && visible, italic && visible, href && encodeParens(href)]
    }),
  )

/** Tried in order, the most readable first. The last one gives up formatting, never the text. */
const STYLES: Style[] = [
  { escape: false, bold: '**', italic: '*' },
  { escape: false, bold: '**', italic: '_' },
  { escape: true, bold: '**', italic: '*' },
  { escape: true, bold: '**', italic: '_' },
  { escape: true, bold: '**', italic: '' },
  { escape: true, bold: '', italic: '' },
]

const escapeLineStarts = (text: string) =>
  text
    .split('\n')
    .map((line) =>
      parseMarker(line) || matchFence(line) || /^[ \t]*-[- \t]*$/.test(line)
        ? line.replace(/^([ \t]*)(\d*)/, '$1$2\\').replace(/^([ \t]*)\\\\/, '$1\\')
        : line,
    )
    .join('\n')

/**
 * Writes a paragraph the simplest way that reads back as the same text and formatting. Escapes are
 * added only when they are really needed, so that files stay readable.
 */
const findWriting = (node: Paragraph, inItem: boolean, afterList: boolean): string => {
  const chars = toChars(node.content)
  while (chars.length > 0 && isSpace(chars.at(-1)!.char)) chars.pop()
  // An indented line in or after a list would be read as a part of its last item.
  const trimStart = inItem || afterList
  while (chars[0] && (trimStart ? isSpace(chars[0].char) : chars[0].char === '\n')) chars.shift()
  if (chars.length === 0) return ''
  const wanted = signature(chars)
  let text = ''
  for (const style of STYLES) {
    text = writeInline(chars, style)
    if (style.escape) text = escapeLineStarts(text)
    // Inside an item the text follows a marker, so it is read together with it.
    const lines = (inItem ? `- ${indentLines(text, 2)}` : text).split('\n')
    const blocks = parseBlocks(lines)
    const first = blocks[0]
    const back = inItem && first?.type === 'bulletList' ? first.content[0]?.content : blocks
    const only = back?.length === 1 ? back[0] : undefined
    if (only?.type === 'paragraph' && signature(toChars(only.content)) === wanted) break
  }
  return text
}

interface Written {
  inItem: boolean
  afterList: boolean
  text: string
}
/** One key changes one paragraph, the others would be written the same way again. */
const written = new WeakMap<Paragraph, Written>()

const writeParagraph = (node: Paragraph, inItem: boolean, afterList: boolean): string => {
  const last = written.get(node)
  if (last?.inItem === inItem && last.afterList === afterList) return last.text
  const text = findWriting(node, inItem, afterList)
  written.set(node, { inItem, afterList, text })
  return text
}

const indentLines = (text: string, size: number) =>
  text.replace(/\n(?=[^\n])/g, `\n${' '.repeat(size)}`)

const writeBlocks = (blocks: Block[], inItem = false): string => {
  let out = ''
  blocks.forEach((block, index) => {
    const isList = block.type !== 'paragraph' && block.type !== 'image'
    const text =
      block.type === 'paragraph'
        ? writeParagraph(
            block,
            inItem && index === 0,
            index > 0 && blocks[index - 1]!.type.endsWith('List'),
          )
        : block.type === 'image'
          ? `![${block.attrs.alt.replace(/[[\]\\\n]/g, '')}](${block.attrs.src})`
          : block.content
              .map((item, at) => {
                const marker =
                  block.type === 'orderedList' ? `${(block.attrs?.start ?? 1) + at}.` : '-'
                const box = item.attrs ? (item.attrs.checked ? ' [x]' : ' [ ]') : ''
                // Blank lines at its end would split the list.
                const text = writeBlocks(item.content, true).replace(/\n+$/, '')
                const body = indentLines(text, marker.length + 1)
                return `${marker}${box}${body && !body.startsWith('\n') ? ' ' : ''}${body}`
              })
              .join('\n')
    if (index > 0) {
      // Two lists of the same kind in a row would be read as one anyway.
      const sameList = isList && blocks[index - 1]!.type === block.type
      // A nested list directly under its item needs no blank line.
      out += sameList || (inItem && index === 1 && isList) ? '\n' : '\n\n'
    }
    out += text
  })
  return out
}

export const parseMarkdown = (markdown: string): Doc => {
  const content = parseBlocks(markdown.replace(/\r\n?/g, '\n').split('\n'))
  return { type: 'doc', content: content.length > 0 ? content : [{ type: 'paragraph' }] }
}

export const serializeMarkdown = (doc: Doc): string =>
  writeBlocks(doc.content).replace(/^\n+/, '').trimEnd()
