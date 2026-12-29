import { describe, expect, it } from 'vitest'
import { parseMarkdown, serializeMarkdown } from './editor/markdown.ts'
import type { Note } from '../../shared/types.ts'
import { estimateHeight, maxLines, plainText, shorten } from './preview.ts'

const short = (body: string, isPart = false, phone = false) => {
  const { doc, isCut } = shorten(parseMarkdown(body), 20, isPart, maxLines(phone))
  return { text: serializeMarkdown(doc), isCut }
}
const items = (count: number) =>
  Array.from({ length: count }, (_, index) => `- [ ] item ${index}`).join('\n')

describe('the start of a note on a card', () => {
  it('keeps short notes whole, also when only a line or two would be hidden', () => {
    for (const body of ['', 'one', items(12), 'word '.repeat(45).trim()]) {
      expect(short(body)).toEqual({ text: body, isCut: false })
    }
  })

  it('ends a long list after ten items, nested ones count too', () => {
    expect(short(items(13))).toEqual({ text: items(10), isCut: true })
    const nested = `- [ ] a\n${items(12).replace(/^/gm, '  ')}\n- [ ] b`
    expect(short(nested)).toEqual({
      text: `- [ ] a\n${items(9).replace(/^/gm, '  ')}`,
      isCut: true,
    })
  })

  it('is shorter on a phone', () => {
    expect(short(items(10), false, true)).toEqual({ text: items(10), isCut: false })
    expect(short(items(11), false, true)).toEqual({ text: items(8), isCut: true })
  })

  it('ends a long text between words', () => {
    const { text, isCut } = short('**letters** '.repeat(40))
    expect(isCut).toBe(true)
    expect(text.length).toBeLessThan(500)
    expect(plainText(parseMarkdown(text).content)).toMatch(/^(letters ?)+…$/)
  })

  it('puts dots behind the last word, never on a new line', () => {
    const end = (body: string) =>
      plainText(parseMarkdown(short(body).text).content)
        .split('\n')
        .at(-1)
    const lines = (separator: string) =>
      Array.from({ length: 20 }, (_, index) => `line ${index + 1}.`).join(separator)
    expect(end(lines('\n\n'))).toBe('line 10…')
    expect(end(lines('\n'))).toBe('line 10…')
    expect(end(`- ${lines('\n- ')}`)).toBe('line 10…')
    expect(end(`1. ${lines('\n1. ')}`)).toBe('line 10…')
    // Dots at an item would say that the item is cut.
    expect(end(`${items(10)}\n\n${lines('\n\n')}`)).toBe('item 9')
  })

  it('counts lines inside a paragraph', () => {
    const { doc } = shorten(parseMarkdown('a\\\n'.repeat(30) + 'b'), 20, false, 10)
    expect(plainText(doc.content).split('\n').length).toBeLessThanOrEqual(12)
  })

  it('cuts a part of a longer text even when it would fit', () => {
    expect(short('one', true).isCut).toBe(true)
  })
})

describe('the estimated height of a card', () => {
  const card = {
    width: 300,
    narrow: false,
    lines: 10,
    maxImage: 500,
    sizeOf: () => [100, 400] as const,
  }
  const height = (body: string, more: Partial<Note> = {}) =>
    estimateHeight({ title: '', labels: [], body, ...more } as Note, card)

  it('grows with everything a card shows', () => {
    expect(height('word '.repeat(30))).toBeGreaterThan(height('word'))
    expect(height(items(5))).toBeGreaterThan(height(items(2)))
    expect(height('a', { title: 'b' })).toBeGreaterThan(height('a'))
    expect(height('a', { labels: ['b'] })).toBeGreaterThan(height('a'))
  })

  it('has the same limits as the card', () => {
    expect(height('word '.repeat(5000))).toBe(height('word '.repeat(300)))
    expect(height(items(200))).toBe(height(items(50)))
    const id = `01J${'0'.repeat(23)}`
    const image = `![](../attachments/${id}/${id}.webp)`
    expect(height(image)).toBeGreaterThanOrEqual(500)
    expect(height(image)).toBeLessThan(510)
  })
})
