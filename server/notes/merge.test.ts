import { describe, expect, it } from 'vitest'
import { joinTexts, mergeTexts } from './merge.ts'

const text = (body: string, title = 'T') => ({ title, body })
const merge = (base: string, ours: string, theirs: string) =>
  mergeTexts(text(base), text(ours), text(theirs))

describe('mergeTexts', () => {
  it.each([
    ['one side only', 'a\nb', 'a\nb', 'a\nb2', 'a\nb2'],
    ['neighboring lines', 'a\nb', 'a2\nb', 'a\nb2', 'a2\nb2'],
    ['several neighbors at once', 'a\nb\nc', 'a2\nb2\nc', 'a\nb\nc2', 'a2\nb2\nc2'],
    ['the same edit on both', 'a\nb', 'a\nb2', 'a\nb2', 'a\nb2'],
    ['a deleted line and its neighbor', 'a\nb\nc', 'a\nc', 'a\nb\nc2', 'a\nc2'],
    ['a new line next to an edited one', 'a\nb', 'a\nx\nb', 'a\nb2', 'a\nx\nb2'],
    ['an edited line with a new one before it', 'a one', 'x\na one two', 'a one', 'x\na one two'],
    ['items added to the same place', '- a', '- a\n- b', '- a\n- c', '- a\n- b\n- c'],
    ['the same item added on both', '- a', '- a\n- b', '- a\n- b\n- c', '- a\n- b\n- c'],
    ['paragraphs added to the end', 'a', 'a\n\nb', 'a\n\nc', 'a\n\nb\n\nc'],
    ['a text written into an empty note', '', 'a', '', 'a'],
    [
      // Checked items move to the end of their list.
      'different items checked',
      '- [ ] a\n- [ ] b\n- [ ] c',
      '- [ ] b\n- [ ] c\n- [x] a',
      '- [ ] a\n- [ ] c\n- [x] b',
      '- [ ] c\n- [x] a\n- [x] b',
    ],
  ])('merges %s', (_name, base, ours, theirs, expected) => {
    expect(merge(base, ours, theirs)).toEqual({ title: 'T', body: expected, other: null })
  })

  it('keeps ours in a disputed place and offers theirs', () => {
    expect(merge('a\nb\nc', 'a2\nb2\nc', 'a\nb3\nc3')).toEqual({
      title: 'T',
      body: 'a2\nb2\nc3',
      other: { title: 'T', body: 'a2\nb3\nc3' },
    })
    expect(merge('a\nb', 'a', 'a\nb2')).toMatchObject({ body: 'a', other: { body: 'a\nb2' } })
  })

  it('recognizes an edited line next to a new one', () => {
    expect(merge('a one', 'a one 1', 'x\na one 2')).toEqual({
      title: 'T',
      body: 'x\na one 1',
      other: { title: 'T', body: 'x\na one 2' },
    })
  })

  it('is not misled by empty lines between paragraphs', () => {
    expect(merge('a\n\nb one\n\nc', 'a\n\nb one 1\n\nc', 'a\n\nx\n\nb one 2\n\nc')).toEqual({
      title: 'T',
      body: 'a\n\nx\n\nb one 1\n\nc',
      other: { title: 'T', body: 'a\n\nx\n\nb one 2\n\nc' },
    })
  })

  it('merges long texts fast enough', () => {
    const lines = Array.from({ length: 4000 }, (_, i) => `- item number ${i}`)
    const edited = (mark: string, every: number) =>
      lines.map((line, i) => (i % 40 === every ? `${line} ${mark}` : line)).join('\n')
    const started = performance.now()
    const { body, other } = merge(lines.join('\n'), edited('x', 3), edited('y', 4))
    expect(performance.now() - started).toBeLessThan(1000)
    expect(other).toBeNull()
    expect(body.match(/ [xy]$/gm)).toHaveLength(200)
  })

  it('merges titles', () => {
    const base = text('a', 'T')
    expect(mergeTexts(base, text('a', 'X'), text('b', 'T'))).toEqual({
      ...text('b', 'X'),
      other: null,
    })
    expect(mergeTexts(base, text('a', 'X'), text('b', 'Y'))).toEqual({
      ...text('b', 'X'),
      other: text('b', 'Y'),
    })
  })

  it('merges nothing without the original', () => {
    expect(mergeTexts(null, text('a'), text('b'))).toEqual({ ...text('a'), other: text('b') })
  })

  it('never loses a line, whatever the edits are', () => {
    let seed = 7
    const random = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return Math.floor((seed / 2147483648) * max)
    }
    const edit = (lines: string[], name: string) => {
      const result = [...lines]
      for (let i = 0; i <= random(5); i++) {
        const at = random(result.length + 1)
        const line = `${random(2) ? '- ' : ''}${name}${i}`
        result.splice(at, random(3), ...(random(3) ? [line] : random(2) ? ['', line] : []))
      }
      return result
    }
    for (let round = 0; round < 3000; round++) {
      const base = Array.from({ length: random(8) }, (_, i) => (random(4) ? `- l${i}` : ''))
      const [ours, theirs] = [edit(base, 'x'), edit(base, 'y')]
      const all = [base, ours, theirs].map((lines) => lines.join('\n')) as [string, string, string]
      const { body, other } = merge(...all)
      const merged = body.split('\n')
      const rest = other?.body.split('\n') ?? merged
      const isNew = (line: string) => !base.includes(line)
      for (const line of ours.filter(isNew)) expect(merged, all.join('\n==\n')).toContain(line)
      for (const line of theirs.filter(isNew)) expect(rest, all.join('\n==\n')).toContain(line)
      // Nothing deleted on one side and untouched on the other comes back.
      const deleted = base.filter((l) => l && !ours.includes(l) && !theirs.includes(l))
      for (const line of deleted) expect(merged).not.toContain(line)
      expect(merge(all[0], all[0], all[2]).body).toBe(all[2])
      expect(merge(all[0], all[1], all[0]).body).toBe(all[1])
    }
  })
})

describe('joinTexts', () => {
  it('keeps common lines once and separates the others', () => {
    expect(joinTexts(text('a\nb\nc'), text('a\nx\nc'))).toEqual(text('a\nb\n\nx\nc'))
    expect(joinTexts(text('- a\n- b'), text('- a\n- c'))).toEqual(text('- a\n- b\n- c'))
    expect(joinTexts(text('', 'A'), text('', 'B')).title).toBe('A / B')
  })
})

describe('texts that would take too long', () => {
  const lines = (count: number, line: (i: number) => string) =>
    Array.from({ length: count }, (_, i) => line(i)).join('\n')

  it('are merged less exactly, but quickly', () => {
    const start = performance.now()
    const long = (end: string) => lines(500, (i) => 'a'.repeat(1900) + end + i)
    const { body, other } = merge(long('a'), long('b'), long('c'))
    expect([body, other?.body]).toEqual([long('b'), long('c')])
    const mixed = (step: number) => lines(5000, (i) => `a${(i * step) % 7}`)
    merge(mixed(1), mixed(3), mixed(5))
    expect(performance.now() - start).toBeLessThan(3000)
  })

  it('are joined one after another', () => {
    const [ours, theirs] = [lines(200_000, (i) => `a${i}`), lines(200_000, (i) => `b${i}`)]
    expect(joinTexts(text(ours), text(theirs)).body).toBe(`${ours}\n\n${theirs}`)
  })
})
