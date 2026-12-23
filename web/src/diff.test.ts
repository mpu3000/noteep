import { describe, expect, it } from 'vitest'
import { diffNotes } from './diff.ts'
import { serializeMarkdown } from './editor/markdown.ts'

const signs = { same: ' ', added: '+', removed: '-' }
const diff = (from: string, to: string, titles: [string, string] = ['', '']) =>
  diffNotes({ title: titles[0], body: from }, { title: titles[1], body: to }).map(
    ({ change, doc, title, depth }) =>
      `${signs[change]}${'>'.repeat(depth)}${doc ? serializeMarkdown(doc) : `# ${title}`}`,
  )

describe('comparing versions', () => {
  it('shows removed and added paragraphs', () => {
    expect(diff('one\n\ntwo\n\nthree', 'one\n\n2\n\nthree')).toEqual([
      ' one',
      '-two',
      '+2',
      ' three',
    ])
    expect(diff('same', 'same')).toEqual([' same'])
    expect(diff('', 'new')).toEqual(['+new'])
  })

  it('compares titles', () => {
    expect(diff('x', 'x', ['Old', 'New'])).toEqual(['-# Old', '+# New', ' x'])
    expect(diff('x', 'x', ['Old', ''])).toEqual(['-# Old', ' x'])
  })

  it('compares lists by items, checked state included', () => {
    expect(diff('- [ ] a\n- [ ] b\n- [ ] c', '- [ ] a\n- [x] b\n- [ ] c')).toEqual([
      ' - [ ] a',
      '-- [ ] b',
      '+- [x] b',
      ' - [ ] c',
    ])
    expect(diff('- a\n  - b', '- a\n  - b\n  - c')).toEqual([' - a', ' >- b', '+>- c'])
  })

  it('does not report items that only got another number', () => {
    expect(diff('1. a\n2. b', '1. new\n2. a\n3. b')).toEqual(['+1. new', ' 2. a', ' 3. b'])
  })
})
