import { describe, expect, it } from 'vitest'
import { isId } from '../../../shared/ids.ts'
import { parseMarkdown, serializeMarkdown } from '../editor/markdown.ts'
import { bodyOf, parseKeepNote, titleOf } from './keep.ts'
import { stableId } from './stable-id.ts'

const BASE = {
  color: 'DEFAULT',
  isTrashed: false,
  isPinned: false,
  isArchived: false,
  title: '',
  userEditedTimestampUsec: 1700000000123456,
  createdTimestampUsec: 1600000000000000,
}
const note = (data: object) => parseKeepNote(JSON.stringify({ ...BASE, ...data }))!
const body = (data: object) => {
  const markdown = bodyOf(note(data), [])
  // The editor must read it the same way, otherwise the first edit would change it.
  expect(serializeMarkdown(parseMarkdown(markdown))).toBe(markdown)
  return markdown
}
const visible = (markdown: string): string => {
  const read = (node: unknown): string => {
    const {
      type,
      text,
      content = [],
    } = node as { type: string; text?: string; content?: unknown[] }
    if (type === 'hardBreak') return '\n'
    return text ?? content.map(read).join(type === 'doc' ? '\n\n' : '')
  }
  return read(parseMarkdown(markdown))
}

describe('reading', () => {
  it('reads what the app uses', () => {
    const parsed = note({
      title: ' Trip\nplan ',
      color: 'CERULEAN',
      isPinned: true,
      isArchived: true,
      labels: [{ name: 'Travel' }, {}, 'x'],
      attachments: [
        { filePath: 'a.jpeg', mimetype: 'image/jpeg' },
        { filePath: 'b.3gp', mimetype: 'audio/3gpp' },
      ],
    })
    expect(parsed).toMatchObject({
      color: 'blue',
      pinned: true,
      archived: true,
      trashed: false,
      labels: ['Travel'],
      created: 1600000000000,
      updated: 1700000000123,
      attachments: [
        { name: 'a.jpeg', isImage: true },
        { name: 'b.3gp', isImage: false },
      ],
    })
    expect(titleOf(parsed)).toBe('Trip plan')
  })

  it.each(['', '[]', 'null', '{}', '{"title":"x"}', '{"isTrashed":"no"}', '{"photoTakenTime":{}}'])(
    'refuses other files: %s',
    (source) => expect(parseKeepNote(source)).toBeNull(),
  )

  it('survives missing and wrong fields', () => {
    const odd = { textContent: 5, listContent: {}, labels: 'x', attachments: [null], color: 'NEW' }
    expect(note({ ...odd, createdTimestampUsec: undefined })).toMatchObject({
      text: '',
      list: [],
      color: 'default',
      created: 1700000000123,
    })
    expect(note({ createdTimestampUsec: 'x', userEditedTimestampUsec: -1 }).updated).toBe(0)
  })
})

describe('text', () => {
  it('keeps lines and blank lines', () => {
    expect(body({ textContent: 'one\ntwo\n\nthree\n\n\nfour\n' })).toBe(
      'one\ntwo\n\nthree\n\n\n\nfour',
    )
  })

  it.each([
    '# not a heading\n- not a list\n1. nor this\n* or this',
    '**stars** _under_ `code` [a](b) <b>html</b> \\ back',
    '- [ ] typed by hand\n---\n> quote',
    '2 * 3 * 4 = 24, snake_case_name, C:\\dir\\*.txt',
    'emoji 👩‍👩‍👧 žluťoučký kůň',
  ])('shows the same characters: %s', (textContent) => {
    expect(visible(body({ textContent }))).toBe(textContent)
  })

  it('makes links from addresses', () => {
    expect(body({ textContent: 'See https://example.com/a_b_c?d=*1*, ok' })).toBe(
      'See https://example.com/a_b_c?d=*1*, ok',
    )
  })

  it('takes bold and italic from the HTML', () => {
    const textContent = 'Plain bold & both\nitalic'
    const textContentHtml =
      '<p dir="ltr" style="line-height:1.38;"><span style="font-weight:400;font-style:normal;">Plain </span>' +
      '<span style="font-weight:700;font-style:normal;">bold &amp; </span>' +
      '<span style="font-weight:700;font-style:italic;">both</span></p><br /><p><i>italic</i></p>'
    expect(body({ textContent, textContentHtml })).toBe('Plain **bold & *both***\n*italic*')
  })

  it('ignores HTML that says something else', () => {
    expect(body({ textContent: 'the text', textContentHtml: '<b>another text</b>' })).toBe(
      'the text',
    )
  })

  it('writes a checklist with checked items at the end', () => {
    const listContent = [
      { text: 'eggs', isChecked: true },
      { text: 'milk *2*', textHtml: '<p><span>milk *2*</span></p>', isChecked: false },
      { text: ' ', isChecked: false },
      { text: 'https://example.com', isChecked: false },
    ]
    expect(body({ listContent })).toBe('- [ ] milk \\*2\\*\n- [ ] https://example.com\n- [x] eggs')
  })

  it('adds the address of a shared page only when the text does not have it', () => {
    const annotations = [
      { source: 'WEBLINK', title: 'Some [page]', url: 'https://example.com/x' },
      { source: 'WEBLINK', title: 'Other', url: 'https://example.com/y' },
      { source: 'WEBLINK', title: 'Bad', url: 'javascript:alert(1)' },
    ]
    expect(body({ textContent: 'Look: https://example.com/y', annotations })).toBe(
      'Look: https://example.com/y\n\n[Some [page]](https://example.com/x)\n\nBad',
    )
  })

  it('puts images first', () => {
    const id = stableId(1, 'a')
    const ref = { noteId: id, file: `${stableId(1, 'b')}.webp` }
    expect(bodyOf(note({ textContent: 'x' }), [ref])).toBe(
      `![](../attachments/${id}/${ref.file})\n\nx`,
    )
  })
})

describe('ids', () => {
  it('are the same for the same source and different otherwise', () => {
    const ids = Array.from({ length: 20_000 }, (_, i) => stableId(1600000000000, `source ${i}`))
    expect(ids.every(isId)).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
    // Each part has to differ enough on its own, too.
    expect(new Set(ids.map((id) => id.slice(10, 18))).size).toBeGreaterThan(ids.length - 5)
    expect(new Set(ids.map((id) => id.slice(18))).size).toBeGreaterThan(ids.length - 5)
    expect(stableId(1600000000000, 'source 7')).toBe(ids[7])
    expect(isId(stableId(0, ''))).toBe(true)
  })
})
