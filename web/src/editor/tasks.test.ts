import { describe, expect, it } from 'vitest'
import { parseMarkdown, serializeMarkdown } from './markdown.ts'
import {
  settleTasks,
  taskItems,
  taskText,
  toggleTask,
  withoutChecks,
  withoutDone,
} from './tasks.ts'

const body = `# kept

- [ ] a
- [ ] b
  - [ ] nested 1
  - [ ] nested 2
- [ ] c

text

1. number

- [ ] d **bold**`

describe('checklists on cards', () => {
  it('counts items the way they are read', () => {
    const texts = taskItems(parseMarkdown(body)).map(taskText)
    expect(texts).toEqual(['a', 'b', 'nested 1', 'nested 2', 'c', 'd bold'])
  })

  it('changes only the one item', () => {
    for (const [index, text] of ['a', 'b', 'nested 1', 'nested 2', 'c', 'd **bold**'].entries()) {
      const done = toggleTask(body, index, '')!
      expect(done).toEqual({ body: body.replace(`[ ] ${text}`, `[x] ${text}`), checked: true })
      expect(toggleTask(done.body, index, '')).toEqual({ body, checked: false })
    }
  })

  it('refuses an item with a different text', () => {
    expect(toggleTask(body, 0, 'b')).toBeNull()
    expect(toggleTask(body, 6, '')).toBeNull()
    expect(toggleTask(body, 5, 'd bo')?.checked).toBe(true)
  })

  it('moves items to the end of their own list in the order they were checked', () => {
    const texts = (value: string) => taskItems(parseMarkdown(value)).map(taskText)
    const checked = body.replaceAll('[ ]', '[x]')
    expect(texts(settleTasks(checked, [1, 0]))).toEqual([
      'c',
      'b',
      'nested 1',
      'nested 2',
      'a',
      'd bold',
    ])
    expect(texts(settleTasks(checked, [2]))[2]).toBe('nested 2')
    expect(settleTasks(body, [])).toBe(body)
  })

  it('returns unchecked items above the first checked one', () => {
    const texts = (body: string) => taskItems(parseMarkdown(body)).map(taskText).join('')
    const list = '- [ ] a\n- [x] b\n- [x] c\n- [ ] d\n- [ ] e'
    expect(texts(settleTasks(list, [3]))).toBe('adbce')
    expect(texts(settleTasks(list, [4, 3]))).toBe('adebc')
    // Nothing checked is above it.
    expect(settleTasks(list, [0])).toBe(list)
  })

  it('removes checked items, but nothing unfinished', () => {
    const list = '- [x] a\n- [x] b\n  - [ ] open\n  - [x] done\n- [ ] c\n  - [x] only'
    const clean = (body: string) => serializeMarkdown(withoutDone(parseMarkdown(body)))
    expect(clean(list)).toBe('- [x] b\n  - [ ] open\n- [ ] c')
    expect(clean('text\n\n- [x] a\n- [x] b')).toBe('text')
    expect(serializeMarkdown(withoutChecks(parseMarkdown(list)))).toBe(
      list.replaceAll('[x]', '[ ]'),
    )
  })
})
