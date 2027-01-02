import { expect, it } from 'vitest'
import { fileNameOf } from './export.ts'
import type { StoredNote } from './notes/format.ts'

const nameOf = (title: string, body = '', broken = false) =>
  fileNameOf({ title, body, broken } as StoredNote)

it('names files by the title or the first line', () => {
  expect(nameOf('Nákup na víkend')).toBe('Nákup na víkend')
  expect(
    nameOf('', '![](../attachments/a/b.webp)\n\n- [ ] **milk** [here](https://x.y)\nmore'),
  ).toBe('milk here')
  expect(nameOf('', '')).toBe('Untitled')
  expect(nameOf('', '---\nid: x', true)).toBe('Untitled')
})

it('never gives a name that a file system would refuse', () => {
  expect(nameOf('../../etc/passwd')).toBe('etc passwd')
  expect(nameOf('a/b\\c:d*e?f"g<h>i|j\u0007k')).toBe('a b c d e f g h i j k')
  expect(nameOf('...')).toBe('Untitled')
  expect(nameOf('End.')).toBe('End')
  expect(nameOf('CON')).toBe('CON_')
  expect(Array.from(nameOf('👩'.repeat(200)))).toHaveLength(60)
})

it('is quick even for a text made to be slow', () => {
  const start = performance.now()
  for (const part of ['[', '![', '[](', '![](', '[]([', '[\n']) nameOf('', part.repeat(300_000))
  expect(performance.now() - start).toBeLessThan(1000)
  expect(nameOf('', `${'![](../attachments/a/b.webp)\n'.repeat(50)}milk`)).toBe('milk')
})
