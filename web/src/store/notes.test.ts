import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp } from '../../../server/app.ts'
import { AttachmentStore } from '../../../server/attachments/store.ts'
import { SecretKey } from '../../../server/auth/secret-key.ts'
import { loadConfig } from '../../../server/config.ts'
import { openAppDb, type AppDb } from '../../../server/db/app-db.ts'
import { DeletedNotes } from '../../../server/db/deleted-notes.ts'
import { NoteService } from '../../../server/notes/service.ts'
import { NoteStore } from '../../../server/notes/store.ts'
import { newId } from '../../../shared/ids.ts'
import { USER_HEADER } from '../../../shared/types.ts'
import { NotesStore } from './notes.svelte.ts'

let dir: string
let db: AppDb
/** How often a request gets lost on the way there and on the way back. */
let losses = 0
let seed = 1

const random = (max: number) => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return Math.floor((seed / 2147483648) * max)
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'noteep-'))
  db = openAppDb(dir)
  losses = 0
  const stored = new Map<string, string>()
  const storage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  }
  // `Object.keys` has to list the stored keys, as it does in a browser.
  vi.stubGlobal(
    'localStorage',
    new Proxy(storage, {
      ownKeys: () => [...stored.keys()],
      getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
    }),
  )

  const attachments = new AttachmentStore(dir)
  const notes = new NoteService(
    { store: new NoteStore(dir), attachments, deleted: new DeletedNotes(db) },
    { historyVersions: 50, historyDays: 30 },
  )
  const config = loadConfig({ DATA_DIR: dir })
  const app = createApp({ config, db, secretKey: SecretKey.open(dir), notes, attachments })
  let cookie = ''
  const send = async (path: string, init: RequestInit = {}) => {
    // Both devices belong to one user, only their drafts are stored under different ids.
    const { [USER_HEADER]: _, ...sent } = (init.headers ?? {}) as Record<string, string>
    const headers = {
      ...sent,
      Host: 'localhost:8091',
      Origin: 'http://localhost:8091',
      Cookie: cookie,
    }
    return app.request(`http://localhost:8091${path}`, { ...init, headers })
  }
  const setup = await send('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'user', password: 'correct horse battery' }),
  })
  cookie = setup.headers.get('Set-Cookie')!.split(';')[0]!
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const wait = () => new Promise((resolve) => setTimeout(resolve, random(4)))
    await wait()
    if (random(100) < losses) throw new TypeError('Failed to fetch')
    const response = await send(path, init)
    await wait()
    if (random(100) < losses) throw new TypeError('Failed to fetch')
    return response
  })
})

afterEach(async () => {
  vi.unstubAllGlobals()
  db.close()
  await rm(dir, { recursive: true, force: true })
})

/** Two devices of one user. The different ids only keep their drafts apart. */
const device = (name: string) => {
  const user = { id: name, username: 'user', isAdmin: true, mustChangePassword: false }
  const problem = (error?: unknown) => {
    throw new Error(`Unexpected event ${String(error)}`)
  }
  return new NotesStore(user, { onRefusedImage: problem, onSignedOut: problem })
}

const textsOnDisk = async () => {
  const entries = await readdir(join(dir, 'users'), { recursive: true, withFileTypes: true })
  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
  const read = async (wanted: boolean) =>
    (
      await Promise.all(
        files
          .filter((entry) => entry.name.startsWith('conflict-') === wanted)
          .filter((entry) => wanted || entry.parentPath.endsWith('notes'))
          .map((entry) => readFile(join(entry.parentPath, entry.name), 'utf8')),
      )
    ).join('\n')
  return { note: await read(false), conflicts: await read(true) }
}

it.each(Array.from({ length: 24 }, (_, i) => i + 1))(
  'two devices on a bad connection never lose a word (%i)',
  async (round) => {
    seed = round * 7919
    const id = newId()
    const devices = [device('a'), device('b')]
    devices[0]!.edit(id, { title: '', body: ['one', 'two', 'three', 'four'].join('\n\n') })
    await devices[0]!.save(id)
    await devices[1]!.sync()

    losses = round % 3 === 0 ? 0 : 20
    const words: string[] = []
    for (let step = 0; step < 40; step++) {
      const store = devices[random(2)]!
      const lines = store.get(id)!.body.split('\n\n')
      const word = `w${String(step).padStart(2, '0')}x`
      const at = random(lines.length)
      // Words are only added, so every one of them has to be somewhere at the end.
      if (random(4) === 0) lines.splice(at, 0, word)
      else lines[at] += ` ${word}`
      words.push(word)
      store.edit(id, { title: '', body: lines.join('\n\n') })
      if (random(3) === 0) void store.save(id)
      if (random(4) === 0) await store.save(id)
      if (random(5) === 0) await store.sync()
    }

    losses = 0
    for (let i = 0; i < 6; i++) {
      for (const store of devices) {
        await store.saveEverything()
        await store.sync()
      }
    }
    const [a, b] = devices.map((store) => store.get(id)!)
    expect(devices.map((store) => store.waiting)).toEqual([0, 0])
    expect(a).toEqual(b)
    const { note, conflicts } = await textsOnDisk()
    expect(note).toContain(a!.body)
    expect(a!.conflict !== null).toBe(conflicts !== '')
    for (const word of words) expect(note + conflicts, word).toContain(word)
    // Nothing is written twice either.
    for (const word of words) expect(note.split(word).length, word).toBeLessThanOrEqual(2)
    for (const store of devices) await store.forget()
  },
)

it('an answer older than a change of labels does not take the change back', async () => {
  const store = device('a')
  await store.keepLabel('Trips', true)
  await store.sync()

  // The server answers before the change, but the answer arrives after it.
  const request = globalThis.fetch
  let arrive = () => {}
  const held = new Promise<void>((resolve) => (arrive = resolve))
  let isAnswered = () => {}
  const answered = new Promise<void>((resolve) => (isAnswered = resolve))
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const response = await request(path, init)
    if (path.startsWith('/api/sync')) {
      isAnswered()
      await held
    }
    return response
  })
  const syncing = store.sync()
  await answered
  await store.keepLabel('Travel', true)
  await store.keepLabel('Trips', false)
  arrive()
  await syncing
  expect(store.labels).toEqual(['Travel'])
  await store.sync()
  expect(store.labels).toEqual(['Travel'])
})
