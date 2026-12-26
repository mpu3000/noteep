/**
 * Lets the app start without a connection. It keeps only the files of the app. Notes are in
 * IndexedDB and images are put to a cache by the page, see `LocalCopy`.
 */

interface WaitingEvent extends Event {
  waitUntil(promise: Promise<unknown>): void
}
interface RequestEvent extends WaitingEvent {
  readonly request: Request
  respondWith(response: Promise<Response>): void
}
interface WorkerScope {
  readonly clients: { claim(): Promise<void> }
  addEventListener(type: 'install' | 'activate', listener: (event: WaitingEvent) => void): void
  addEventListener(type: 'fetch', listener: (event: RequestEvent) => void): void
}

// Filled in by the build, see `vite.config.ts`.
declare const APP_FILES: string[]
declare const APP_VERSION: string

const PREFIX = 'noteep-app-'
const CACHE = PREFIX + APP_VERSION
/** A weak signal can be worse than none. */
const PAGE_TIMEOUT_MS = 4000
const IMAGE = /^\/api\/notes\/[^/]+\/attachments\/(thumb_)?[^/]+$/

const worker = self as unknown as WorkerScope
const files = new Set(APP_FILES)

const install = async () => {
  const cache = await caches.open(CACHE)
  await cache.addAll(APP_FILES.map((file) => new Request(file, { cache: 'reload' })))
}

const activate = async () => {
  for (const name of await caches.keys()) {
    if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name)
  }
  await worker.clients.claim()
}

/** Files come compressed, which a cache could take for several variants of one file. */
const stored = async (path: string) => (await caches.open(CACHE)).match(path, { ignoreVary: true })

/** A new version is used as soon as the server has it. */
const page = async (request: Request): Promise<Response> => {
  const fromServer = fetch(request).then((response) => {
    // A proxy answers even when the app behind it does not run.
    if (!response.ok) throw new Error(String(response.status))
    return response
  })
  const timeout = new Promise<never>((_, reject) => setTimeout(reject, PAGE_TIMEOUT_MS))
  try {
    return await Promise.race([fromServer, timeout])
  } catch {
    return (await stored('/')) ?? fromServer
  }
}

/** An image never changes under the same name. */
const image = async (request: Request, path: string): Promise<Response> => {
  const found = await caches.match(path)
  if (found) return found
  try {
    return await fetch(request)
  } catch {
    // Better a small image than none.
    return (await caches.match(path.replace(/[^/]+$/, 'thumb_$&'))) ?? Response.error()
  }
}

worker.addEventListener('install', (event) => event.waitUntil(install()))
worker.addEventListener('activate', (event) => event.waitUntil(activate()))
worker.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== location.origin) return
  if (IMAGE.test(pathname)) event.respondWith(image(request, pathname))
  else if (request.mode === 'navigate' && pathname === '/') event.respondWith(page(request))
  else if (files.has(pathname)) {
    event.respondWith(stored(pathname).then((found) => found ?? fetch(request)))
  }
})
