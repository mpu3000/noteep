import { describe, expect, it } from 'vitest'
import { parseMarkdown, serializeMarkdown } from './editor/markdown.ts'
import { plainText, shorten } from './preview.ts'

const short = (body: string, isPart = false) => {
  const { doc, isCut } = shorten(parseMarkdown(body), 20, isPart)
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

  it('ends a long text between words', () => {
    const { text, isCut } = short('**letters** '.repeat(40))
    expect(isCut).toBe(true)
    expect(text.length).toBeLessThan(500)
    expect(plainText(parseMarkdown(text).content)).toMatch(/^(letters ?)+…$/)
  })

  it('counts lines inside a paragraph', () => {
    const { doc } = shorten(parseMarkdown('a\\\n'.repeat(30) + 'b'), 20, false)
    expect(plainText(doc.content).split('\n').length).toBeLessThanOrEqual(12)
  })

  it('cuts a part of a longer text even when it would fit', () => {
    expect(short('one', true).isCut).toBe(true)
  })
})
