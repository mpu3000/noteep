import { describe, expect, it } from 'vitest'
import { newId } from '../../shared/ids.ts'
import type { Note } from '../../shared/types.ts'
import { findMatches, previewStart, search, searchWords, splitByMatches } from './search.ts'

const note = (title: string, body: string): Note => ({
  id: newId(),
  title,
  body,
  color: 'default',
  labels: [],
  pinned: false,
  pinOrder: null,
  archived: false,
  trashedAt: null,
  created: '',
  updated: '',
  revision: 1,
  hash: '',
  conflict: null,
  broken: false,
})
const finds = (query: string, title: string, body = '') =>
  search([note(title, body)], query).length === 1

describe('search', () => {
  it('ignores accents and letter case on both sides', () => {
    expect(finds('zitra', 'Zítra')).toBe(true)
    expect(finds('ZÍTRA', 'zitra')).toBe(true)
    expect(finds('prilis zlutoucky', '', 'Příliš žluťoučký kůň')).toBe(true)
    // The same letter written as two characters.
    expect(finds('zítra', 'zi\u0301tra')).toBe(true)
  })

  it('needs every word, in any order and anywhere in the note', () => {
    expect(finds('mléko nákup', 'Nákup', '- [ ] mléko')).toBe(true)
    expect(finds('mléko chléb', 'Nákup', '- [ ] mléko')).toBe(false)
    expect(finds('  ', 'x')).toBe(true)
  })

  it('looks at the text and links, not at Markdown and image files', () => {
    expect(finds('important', '', 'im**port**ant')).toBe(true)
    expect(finds('5 * 3', '', '5 \\* 3')).toBe(true)
    expect(finds('snake_case', '', 'a snake_case name')).toBe(true)
    expect(finds('x', '', '- [x] done')).toBe(false)
    expect(finds('example.com', '', '[blog](https://example.com)')).toBe(true)
    expect(finds('deep', '', '- a\n  - b\n    - deep')).toBe(true)
    const image = `![](../attachments/${newId()}/${newId()}.webp)`
    expect(finds('webp', '', `text\n\n${image}`)).toBe(false)
    expect(finds('attachments', '', image)).toBe(false)
  })

  it('is fast enough for typing with thousands of notes', () => {
    const notes = Array.from({ length: 5000 }, (_, i) =>
      note(`Poznámka ${i}`, 'Příliš žluťoučký **kůň** úpěl.\n\n- [ ] položka\n'.repeat(10)),
    )
    const start = performance.now()
    expect(search(notes, 'poznamka 4999 kun')).toHaveLength(1)
    expect(performance.now() - start).toBeLessThan(500)
  })
})

describe('highlighting', () => {
  const marked = (query: string, ...pieces: string[]) =>
    splitByMatches(pieces, searchWords(query)).map((parts) =>
      parts.map(({ text, found }) => (found ? `<${text}>` : text)).join(''),
    )

  it('marks the original letters of what was found', () => {
    expect(marked('zitra', 'Zítra, pozítra')).toEqual(['<Zítra>, po<zítra>'])
    expect(marked('zitra', 'zi\u0301tra')).toEqual(['<zi\u0301tra>'])
    expect(marked('smile', 'a 😀 smile')).toEqual(['a 😀 <smile>'])
    expect(marked('', 'text')).toEqual(['text'])
  })

  it('joins matches that overlap', () => {
    expect(marked('abc bcd', 'xabcdx')).toEqual(['x<abcd>x'])
    expect(findMatches('aaa', ['a'])).toEqual([[0, 3]])
  })

  it('continues from one piece of text to another', () => {
    expect(marked('important', 'very im', 'port', 'ant.')).toEqual([
      'very <im>',
      '<port>',
      '<ant>.',
    ])
  })

  it('starts a preview where a hidden word is', () => {
    const text = `first\n${'line\n'.repeat(50)}the needle is here`
    const start = (query: string, title = '') =>
      text.slice(previewStart(title, text, text.slice(0, 40), searchWords(query)))
    expect(start('needle')).toBe('the needle is here')
    expect(start('first')).toBe(text)
    expect(start('needle', 'Needle')).toBe(text)
    const long = `${'word '.repeat(500)}needle`
    const from = previewStart('', long, long.slice(0, 40), ['needle'])
    expect(long.slice(from)).toMatch(/^(word ){10,20}needle$/)
  })
})
