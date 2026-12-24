import { describe, expect, it } from 'vitest'
import { contentHash, parseNote, serializeNote, type StoredNote } from './format.ts'

const ID = '01JF8Z3K9Q4R5S6T7V8W9X0Y1Z'
const NOW = new Date('2026-12-18T10:15:00.000Z')

const note = (changes: Partial<StoredNote> = {}): StoredNote => {
  const base = { title: 'Nákup na víkend', body: '- [x] mléko\n- [ ] chleba', ...changes }
  return {
    id: ID,
    color: 'yellow',
    labels: ['domov', 'nákup'],
    pinned: true,
    pinOrder: 2,
    archived: false,
    trashedAt: null,
    created: '2026-12-18T10:15:00.000Z',
    updated: '2026-12-18T11:02:00.000Z',
    revision: 7,
    conflict: null,
    broken: false,
    extra: {},
    ...base,
    hash: contentHash(base.title, base.body),
  }
}

describe('note format', () => {
  it('writes a readable file', () => {
    expect(serializeNote(note())).toBe(`---
id: ${ID}
title: Nákup na víkend
color: yellow
labels: [domov, nákup]
pinned: true
pin_order: 2
archived: false
trashed_at: null
created: 2026-12-18T10:15:00.000Z
updated: 2026-12-18T11:02:00.000Z
revision: 7
---

- [x] mléko
- [ ] chleba
`)
  })

  it.each([
    'yes',
    '123',
    'null',
    '',
    'a: b # c',
    '---',
    '"quoted" \'text\'',
    '[x]',
    '- item',
    '2026-12-18',
    '😀 emoji',
    'x'.repeat(500),
  ])('keeps the title %j', (title) => {
    const original = note({ title, labels: [title || 'x', 'a, b', 'no'] })
    expect(parseNote(ID, serializeNote(original), NOW)).toEqual(original)
  })

  it.each(['', '---\na: 1\n---', 'a\n\n\n\nb', '    indented', '# Heading\n\n| a |\n|---|'])(
    'keeps the body %j',
    (body) => {
      const original = note({ body })
      expect(parseNote(ID, serializeNote(original), NOW)).toEqual(original)
    },
  )

  it('keeps unknown frontmatter fields', () => {
    const source = serializeNote(note()).replace(
      'pinned:',
      'source: import\naliases: [a, b]\npinned:',
    )
    const parsed = parseNote(ID, source, NOW)
    expect(parsed.extra).toEqual({ source: 'import', aliases: ['a', 'b'] })
    expect(parseNote(ID, serializeNote(parsed), NOW)).toEqual(parsed)
  })

  it('reads files edited on Windows', () => {
    const source = '\uFEFF' + serializeNote(note()).replaceAll('\n', '\r\n')
    expect(parseNote(ID, source, NOW)).toEqual(note())
  })

  it.each([
    ['no frontmatter', 'just text'],
    ['an unclosed frontmatter', '---\ntitle: a\ntext'],
    ['invalid YAML', '---\ntitle: [a\n---\n\ntext'],
    ['a list instead of fields', '---\n- a\n---\n\ntext'],
    ['an empty file', ''],
  ])('marks %s as broken and keeps the raw text', (_, source) => {
    const parsed = parseNote(ID, source, NOW)
    expect(parsed.broken).toBe(true)
    expect(parsed.body).toBe(source)
  })

  it('fills in missing fields and keeps a note with a bad date in the trash', () => {
    const parsed = parseNote(ID, '---\ntitle: a\ntrashed_at: yesterday\ncolor: neon\n---\nb', NOW)
    expect(parsed).toMatchObject({
      broken: false,
      title: 'a',
      body: 'b',
      color: 'default',
      created: NOW.toISOString(),
      trashedAt: NOW.toISOString(),
    })
  })
})
