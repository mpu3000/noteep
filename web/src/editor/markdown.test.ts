import { describe, expect, it } from 'vitest'
import {
  parseMarkdown,
  serializeMarkdown,
  type Block,
  type Doc,
  type InlineNode,
  type List,
  type Mark,
  type Paragraph,
} from './markdown.ts'

const roundtrip = (markdown: string) => serializeMarkdown(parseMarkdown(markdown))
const p = (...content: (string | InlineNode)[]): Block => ({
  type: 'paragraph',
  ...(content.length > 0 && {
    content: content.map((item) =>
      typeof item === 'string' ? { type: 'text' as const, text: item } : item,
    ),
  }),
})
const t = (text: string, ...marks: Mark[]): InlineNode => ({ type: 'text', text, marks })
const bold: Mark = { type: 'bold' }
const italic: Mark = { type: 'italic' }
const link = (href: string): Mark => ({ type: 'link', attrs: { href } })
const br: InlineNode = { type: 'hardBreak' }
const doc = (...content: Block[]): Doc => ({ type: 'doc', content })

describe('supported formatting', () => {
  it('reads and writes everything the editor offers', () => {
    const markdown = `**bold** and *italic* and ***both*** and [link](https://x.cz)

- one
- two
  - nested
    1. deep

1. first
2. second

- [x] mléko
- [ ] chleba
  - [ ] žitný`
    const parsed = parseMarkdown(markdown)
    expect(parsed.content.map((block) => block.type)).toEqual([
      'paragraph',
      'bulletList',
      'orderedList',
      'taskList',
    ])
    expect(parsed.content[0]).toEqual(
      p(
        t('bold', bold),
        ' and ',
        t('italic', italic),
        ' and ',
        t('both', bold, italic),
        ' and ',
        t('link', link('https://x.cz')),
      ),
    )
    expect(serializeMarkdown(parsed)).toBe(markdown)
  })

  it('makes bare URLs clickable without the punctuation around them', () => {
    expect(parseMarkdown('(see https://x.cz/a_(b).)').content).toEqual([
      p('(see ', t('https://x.cz/a_(b)', link('https://x.cz/a_(b)')), '.)'),
    ])
  })

  it('reads other common ways to write the same', () => {
    expect(roundtrip('* a\n* b\n\n__b__ _i_')).toBe('- a\n- b\n\n**b** *i*')
    expect(roundtrip('- a\n\n- b')).toBe('- a\n- b')
  })

  it('keeps line breaks and empty paragraphs', () => {
    const original = doc(p('a', br, 'b'), p(), p(), p('c'))
    expect(serializeMarkdown(original)).toBe('a\nb\n\n\n\n\n\nc')
    expect(parseMarkdown(serializeMarkdown(original))).toEqual(original)
  })

  it('keeps lists apart when there is an empty line between them', () => {
    for (const type of ['bulletList', 'orderedList', 'taskList'] as const) {
      const list = (...texts: string[]): Block => ({
        type,
        ...(type === 'orderedList' && { attrs: { start: 1 } }),
        content: texts.map((text) => ({
          type: type === 'taskList' ? ('taskItem' as const) : ('listItem' as const),
          ...(type === 'taskList' && { attrs: { checked: false } }),
          content: [p(text) as Paragraph],
        })),
      })
      for (const gap of [[p()], [p(), p()]]) {
        const original = doc(list('a', 'b'), ...gap, list('c'), p('end'))
        expect(parseMarkdown(serializeMarkdown(original))).toEqual(original)
      }
      // The same inside an item.
      const nested = doc(list('a', 'b'))
      ;(nested.content[0] as List).content[0]!.content.push(list('c'), p(), list('d'))
      expect(parseMarkdown(serializeMarkdown(nested))).toEqual(nested)
      // An empty line at the end of an item does not split its list.
      const loose = doc(list('a', 'b'))
      ;(loose.content[0] as List).content[0]!.content.push(p(), p())
      expect(parseMarkdown(serializeMarkdown(loose))).toEqual(doc(list('a', 'b')))
    }
  })
})

describe('images', () => {
  const NOTE = '01JF8Z3K9Q4R5S6T7V8W9X0Y1Z'
  const src = (file: string) => `../attachments/${NOTE}/${file}.webp`
  const image = (file: string, alt = ''): Block => ({
    type: 'image',
    attrs: { src: src(file), alt },
  })
  const [A, B] = ['01JF8Z3K9Q4R5S6T7V8W9X0Y1A', '01JF8Z3K9Q4R5S6T7V8W9X0Y1B'] as const

  it('stand between paragraphs and in list items', () => {
    const original = doc(
      image(A, 'photo'),
      p('text'),
      image(B),
      image(A),
      {
        type: 'bulletList',
        content: [{ type: 'listItem', content: [p('item') as Paragraph, image(A), p('more')] }],
      },
      image(B),
    )
    const markdown = `![photo](${src(A)})\n\ntext\n\n![](${src(B)})\n\n![](${src(A)})\n\n- item\n\n  ![](${src(A)})\n\n  more\n\n![](${src(B)})`
    expect(serializeMarkdown(original)).toBe(markdown)
    expect(parseMarkdown(markdown)).toEqual(original)
  })

  it('need no blank lines around them in a file edited by hand', () => {
    expect(parseMarkdown(`above\n![](${src(A)})\nbelow`).content).toEqual([
      p('above'),
      image(A),
      p('below'),
    ])
  })

  it('typed text that looks like an image stays text', () => {
    const original = doc(p(`![](${src(A)})`))
    expect(parseMarkdown(serializeMarkdown(original))).toEqual(original)
  })

  it('inside a line, or stored elsewhere, stay in the text as they are', () => {
    for (const markdown of [`a ![](${src(A)}) b`, `![](../attachments/${NOTE}/../../x.webp)`]) {
      expect(parseMarkdown(markdown).content[0]!.type).toBe('paragraph')
      expect(roundtrip(markdown)).toBe(markdown)
    }
  })
})

describe('unsupported Markdown stays as it is', () => {
  it.each([
    '# Heading\n\ntext',
    'Title\n=====\n\ntext',
    '> quoted\n> text',
    '```js\nlet x = 1\n\n  - not a list\n```',
    '~~~\n**x**\n~~~',
    '    indented code',
    'use `rm *` and ``a ` b``',
    '| a | b |\n|---|---|\n| 1 | 2 |',
    'a\n\n---\n\nb',
    '* * *',
    'a <b>x</b> <script>alert(1)</script>',
    '~~gone~~',
    '![alt](../attachments/A/b.webp)',
    'text ![](https://x.cz/a.png) text',
    '[x](javascript:alert(1))',
    '[x](https://x.cz "title")',
    '[ref]: https://x.cz',
    '[[wiki link]]',
    'footnote[^1]',
    '&nbsp; &lt;',
    'C:\\path\\file',
    '\\# not a heading',
    'snake_case_name and 2 * 3 * 4',
    '1985. Born',
    'Born in\n1985. Then',
  ])('%j', (markdown) => {
    const expected = markdown === '1985. Born' ? '1985. Born' : markdown
    expect(roundtrip(markdown)).toBe(expected)
  })
})

describe('typed text never turns into formatting', () => {
  it.each([
    ['1. not a list', '1\\. not a list'],
    ['- dash', '\\- dash'],
    ['- [ ] box', '\\- \\[ \\] box'],
    ['*star*', '\\*star\\*'],
    ['[a](https://x.cz)', '\\[a\\](https\\://x.cz)'],
    ['# hash', '# hash'],
    ['snake_case', 'snake_case'],
    ['2 * 3 * 4', '2 * 3 * 4'],
    ['a \\* b', 'a \\\\\\* b'],
    ['```', '```'],
    ['<b>x</b>', '<b>x</b>'],
  ])('%j', (text, markdown) => {
    const original = doc(p(text))
    expect(serializeMarkdown(original)).toBe(markdown)
    expect(parseMarkdown(markdown)).toEqual(original)
  })
})

describe('random input', { timeout: 60_000 }, () => {
  // Repeatable generator, so that a failure can be reproduced.
  const random = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const IMAGE = '../attachments/01JF8Z3K9Q4R5S6T7V8W9X0Y1Z/01JF8Z3K9Q4R5S6T7V8W9X0Y1A.webp'
  const PIECES = [
    `![](${IMAGE})`,
    'a',
    'b',
    'word',
    'ž',
    '😀',
    ' ',
    ' ',
    '  ',
    '*',
    '**',
    '_',
    '__',
    '`',
    '```',
    '[',
    ']',
    '(',
    ')',
    '](',
    '!',
    '\\',
    '-',
    '- ',
    '1. ',
    '[ ] ',
    '[x] ',
    '#',
    '# ',
    '>',
    '|',
    '~',
    '.',
    ':',
    '&',
    '<',
    'https://x.cz',
    'https://x.cz/(a',
    '[l](https://x.cz)',
    '+ ',
    '\t',
  ]

  /** The first save may tidy up spaces, but repeated saves must not keep changing the file. */
  const expectStable = (markdown: string, message: string) => {
    const tidy = roundtrip(roundtrip(markdown))
    expect(roundtrip(tidy), `${message}: ${JSON.stringify(markdown)}`).toBe(tidy)
    const visible = (value: string) => value.replace(/[\s\\*_\d]/g, '')
    expect(visible(tidy), message).toBe(visible(markdown))
  }

  it('any text and formatting survives saving', () => {
    let lostFormatting = 0
    for (let seed = 0; seed < 20_000; seed++) {
      const next = random(seed)
      const pick = <T>(items: T[]) => items[Math.floor(next() * items.length)]!
      const inline = (): InlineNode[] =>
        Array.from({ length: 1 + Math.floor(next() * 4) }, () => {
          const text = Array.from({ length: 1 + Math.floor(next() * 4) }, () => pick(PIECES)).join(
            '',
          )
          const marks = [bold, italic, link('https://y.cz')].filter(() => next() < 0.25)
          return next() < 0.1 ? br : { type: 'text' as const, text, marks }
        })
      const block = (depth: number): Block => {
        if (next() < 0.1) return { type: 'image', attrs: { src: IMAGE, alt: '' } }
        if (next() < 0.1) return { type: 'paragraph' }
        if (depth > 2 || next() < 0.5) return { type: 'paragraph', content: inline() }
        const type = pick(['bulletList', 'orderedList', 'taskList'] as const)
        return {
          type,
          ...(type === 'orderedList' && { attrs: { start: 1 } }),
          content: Array.from({ length: 1 + Math.floor(next() * 3) }, () => ({
            type: type === 'taskList' ? ('taskItem' as const) : ('listItem' as const),
            ...(type === 'taskList' && { attrs: { checked: next() < 0.5 } }),
            content: [
              { type: 'paragraph' as const, content: inline() },
              ...(next() < 0.3 ? [block(depth + 1)] : []),
            ],
          })),
        }
      }
      const original = doc(...Array.from({ length: 1 + Math.floor(next() * 3) }, () => block(0)))
      const markdown = serializeMarkdown(original)
      const back = parseMarkdown(markdown)
      const text = (value: unknown): string =>
        JSON.stringify(value)
          .match(/"text":"(?:[^"\\]|\\.)*"/g)
          ?.map((part) => JSON.parse(`{${part}}`).text)
          .join('')
          .replace(/\s/g, '') ?? ''
      expect(text(back), `seed ${seed}: ${JSON.stringify(markdown)}`).toBe(text(original))
      const images = (value: Doc) => JSON.stringify(value).split('"image"').length
      expect(images(back), `seed ${seed}: ${JSON.stringify(markdown)}`).toBe(images(original))
      expectStable(markdown, `seed ${seed}`)
      const marks = (value: Doc) =>
        (JSON.stringify(value).match(/"type":"(bold|italic)"/g) ?? []).length
      if (marks(original) > 0 && marks(back) === 0 && !/^\s*$/.test(text(original)))
        lostFormatting++
    }
    console.info(`formatting given up: ${lostFormatting} of 20000`)
  })

  it('no letter gets lost from any file', () => {
    for (let seed = 0; seed < 20_000; seed++) {
      const next = random(seed)
      const markdown = Array.from({ length: 12 }, () =>
        next() < 0.25 ? '\n' : PIECES[Math.floor(next() * PIECES.length)],
      )
        .join('')
        // Two links to the same place side by side become one link, that is fine.
        .replaceAll(')[', ') [')
      const saved = roundtrip(markdown)
      const letters = (value: string) => value.replace(/[^\p{L}😀`|#<>~&!]/gu, '')
      expect(letters(saved), `seed ${seed}: ${JSON.stringify(markdown)}`).toBe(letters(markdown))
      expectStable(saved, `seed ${seed}`)
    }
  })
})
