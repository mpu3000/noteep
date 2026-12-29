import { afterEach, expect, it, vi } from 'vitest'
import { LocalCopy } from './local-copy.ts'

afterEach(() => vi.unstubAllGlobals())

const refs = [{ noteId: 'note', file: 'a.webp' }]

/** Opening of the cache, which also creates it, waits for `open`. */
const start = () => {
  const stored = new Map<string, string[]>()
  const { promise: opened, resolve: open } = Promise.withResolvers<void>()
  vi.stubGlobal('caches', {
    async open(name: string) {
      await opened
      const urls = stored.get(name) ?? []
      stored.set(name, urls)
      return {
        keys: async () => urls.map((url) => ({ url: `http://localhost${url}` })),
        put: async (url: string) => void urls.push(url),
        delete: async (url: string) => void urls.splice(urls.indexOf(new URL(url).pathname), 1),
      }
    },
    delete: async (name: string) => stored.delete(name),
  })
  vi.stubGlobal('navigator', { serviceWorker: { controller: {} } })
  vi.stubGlobal('location', { href: 'http://localhost/' })
  vi.stubGlobal('fetch', async ({ signal }: Request) => {
    signal.throwIfAborted()
    return new Response('image')
  })
  return { copy: new LocalCopy('user'), stored, open }
}

it('stores no images after everything was removed', async () => {
  const { copy, stored, open } = start()
  const keeping = copy.keepThumbnails(refs)
  const forgetting = copy.forget()
  // Enough for removing that does not wait.
  await new Promise((resolve) => setTimeout(resolve, 50))
  open()
  await Promise.all([keeping, forgetting])
  expect([...stored]).toEqual([])
  await copy.keepThumbnails(refs)
  expect([...stored]).toEqual([])
})

it('stores images again when the same user comes back', async () => {
  const { copy, stored, open } = start()
  open()
  await copy.keepThumbnails(refs)
  expect([...stored.values()].flat()).toHaveLength(1)
  await copy.removeNotes()
  expect([...stored.values()].flat()).toEqual([])
  await copy.keepThumbnails(refs)
  expect([...stored.values()].flat()).toHaveLength(1)
})
