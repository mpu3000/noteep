import { describe, expect, it } from 'vitest'
import { parseMarkdown } from './markdown.ts'
import { sinkTasks, taskItems, taskText, toggleTask } from './tasks.ts'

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
    expect(texts(sinkTasks(body, [1, 0]))).toEqual([
      'c',
      'b',
      'nested 1',
      'nested 2',
      'a',
      'd bold',
    ])
    expect(texts(sinkTasks(body, [2]))[2]).toBe('nested 2')
    expect(sinkTasks(body, [])).toBe(body)
  })
})
