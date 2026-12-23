import { describe, expect, it } from 'vitest'
import { newId } from '../../shared/ids.ts'
import type { Note } from '../../shared/types.ts'
import { search } from './search.ts'

const note = (title: string, body: string): Note => ({
  id: newId(),
  title,
  body,
  color: 'default',
  labels: [],
  pinned: false,
  archived: false,
  trashedAt: null,
  created: '',
  updated: '',
  revision: 1,
  hash: '',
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
