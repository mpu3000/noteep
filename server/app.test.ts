import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { newAttachmentFile } from '../shared/attachments.ts'
import { newId } from '../shared/ids.ts'
import { createApp } from './app.ts'
import { AttachmentStore } from './attachments/store.ts'
import { hashPassword } from './auth/passwords.ts'
import { Users } from './auth/users.ts'
import { loadConfig, type Config } from './config.ts'
import { backupAppDb, openAppDb, type AppDb } from './db/app-db.ts'
import { DeletedNotes } from './db/deleted-notes.ts'
import { NoteService } from './notes/service.ts'
import { NoteStore } from './notes/store.ts'

const PASSWORD = 'correct horse battery'
let dir: string
let db: AppDb
let app: ReturnType<typeof createApp>

const create = async (env: Record<string, string> = {}) => {
  const config: Config = loadConfig({ DATA_DIR: dir, ...env })
  const attachments = new AttachmentStore(dir)
  const notes = new NoteService(
    { store: new NoteStore(dir), attachments, deleted: new DeletedNotes(db) },
    config,
  )
  await notes.load()
  return createApp({ config, db, notes, attachments })
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'noteep-'))
  db = openAppDb(dir)
  app = await create()
})
afterEach(async () => {
  db.close()
  await rm(dir, { recursive: true, force: true })
})

const send = (
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
  target = app,
) =>
  target.request(`http://localhost:8091${path}`, {
    method,
    headers: { Host: 'localhost:8091', Origin: 'http://localhost:8091', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

const cookieOf = (response: Response) => response.headers.get('Set-Cookie')!.split(';')[0]!

const setup = async () =>
  cookieOf(await send('POST', '/api/auth/setup', { username: 'Admin', password: PASSWORD }))

const addUser = async (username: string) => {
  db.prepare('INSERT INTO users VALUES (?, ?, ?, 0, 0)').run(
    newId(),
    username,
    await hashPassword(PASSWORD),
  )
  return cookieOf(await send('POST', '/api/auth/login', { username, password: PASSWORD }))
}

const content = (body: string, baseHash: string | null = null) => ({
  content: { title: '', body, baseHash },
})

describe('accounts', () => {
  it('creates the first admin exactly once', async () => {
    expect(await (await send('GET', '/api/auth/session')).json()).toEqual({
      needsSetup: true,
      user: null,
    })
    const responses = await Promise.all(
      ['one', 'two'].map((username) =>
        send('POST', '/api/auth/setup', { username, password: PASSWORD }),
      ),
    )
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409])
    const late = await send('POST', '/api/auth/setup', { username: 'x', password: PASSWORD })
    expect(late.status).toBe(409)
  })

  it('checks the username and password format', async () => {
    const post = (username: unknown, password: unknown) =>
      send('POST', '/api/auth/setup', { username, password })
    expect(await (await post('../x', PASSWORD)).json()).toEqual({ error: 'invalid_username' })
    expect(await (await post('x', 'short')).json()).toEqual({ error: 'invalid_password' })
  })

  it('signs in and out', async () => {
    await setup()
    const response = await send('POST', '/api/auth/login', {
      username: ' ADMIN ',
      password: PASSWORD,
    })
    const setCookie = response.headers.get('Set-Cookie')!
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Lax')
    expect(setCookie).not.toContain('Secure')
    const Cookie = cookieOf(response)
    expect((await send('GET', '/api/sync', undefined, { Cookie })).status).toBe(200)
    await send('POST', '/api/auth/logout', undefined, { Cookie })
    expect((await send('GET', '/api/sync', undefined, { Cookie })).status).toBe(401)
  })

  it('marks the cookie as secure on HTTPS', async () => {
    const response = await send(
      'POST',
      '/api/auth/setup',
      { username: 'admin', password: PASSWORD },
      { Host: 'notes.example.com', Origin: 'https://notes.example.com' },
    )
    expect(response.headers.get('Set-Cookie')).toContain('Secure')
  })

  it('gives the same answer for a wrong password and an unknown user, then blocks', async () => {
    await setup()
    const attempt = (username: string) =>
      send('POST', '/api/auth/login', { username, password: 'wrong password' })
    const wrong = await attempt('admin')
    const unknown = await attempt('nobody')
    expect([wrong.status, await wrong.json()]).toEqual([unknown.status, await unknown.json()])
    await Promise.all([1, 2, 3, 4].map(() => attempt('admin')))
    const blocked = await send('POST', '/api/auth/login', { username: 'admin', password: PASSWORD })
    expect(blocked.status).toBe(429)
  })

  it('takes the address from the proxy, not from the client', async () => {
    await setup()
    const proxied = await create({ TRUST_PROXY: 'true' })
    const attempt = (forwarded: string) =>
      send(
        'POST',
        '/api/auth/login',
        { username: 'admin', password: 'wrong password' },
        { 'X-Forwarded-For': forwarded },
        proxied,
      )
    for (let i = 0; i < 5; i++) await attempt(`9.9.9.${i}, 1.1.1.1`)
    expect((await attempt('9.9.9.9, 1.1.1.1')).status).toBe(429)
    expect((await attempt('9.9.9.9, 2.2.2.2')).status).toBe(401)
  })

  it('signs out everywhere when the password changes', async () => {
    const Cookie = await setup()
    const users = new Users(db)
    users.setPassword(users.find('admin')!.user.id, await hashPassword('another password'))
    expect((await send('GET', '/api/sync', undefined, { Cookie })).status).toBe(401)
  })
})

describe('protection', () => {
  it('refuses writes from other sites', async () => {
    const Cookie = await setup()
    const path = `/api/notes/${newId()}`
    for (const Origin of ['https://evil.example', 'null', '', 'http://localhost:1234']) {
      expect((await send('PUT', path, content('x'), { Cookie, Origin })).status).toBe(403)
    }
    expect((await send('PUT', path, content('x'), { Cookie })).status).toBe(200)
  })

  it('accepts PUBLIC_URL when the proxy changes Host', async () => {
    const behind = await create({ PUBLIC_URL: 'https://notes.example.com' })
    const response = await send(
      'POST',
      '/api/auth/setup',
      { username: 'admin', password: PASSWORD },
      { Host: 'noteep:8091', Origin: 'https://notes.example.com' },
      behind,
    )
    expect(response.status).toBe(200)
  })

  it('needs a session for everything except health and sign-in', async () => {
    expect((await send('GET', '/healthz')).status).toBe(200)
    expect((await send('GET', '/api/sync')).status).toBe(401)
    expect((await send('PUT', `/api/notes/${newId()}`, content('x'))).status).toBe(401)
    expect((await send('GET', '/api/anything')).status).toBe(401)
  })

  it('sends security headers and forbids caching of data', async () => {
    const response = await send('GET', '/api/auth/session')
    expect(response.headers.get('Content-Security-Policy')).toContain("default-src 'none'")
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })
})

describe('notes', () => {
  it('keeps users apart, even with a known id', async () => {
    const admin = await setup()
    const other = await addUser('other')
    const path = `/api/notes/${newId()}`
    await send('PUT', path, content('secret'), { Cookie: admin })

    const list = await send('GET', '/api/sync', undefined, { Cookie: other })
    expect((await list.json()).notes).toEqual([])
    const meta = await send('PUT', path, { meta: { pinned: true } }, { Cookie: other })
    expect(meta.status).toBe(404)
    const write = await send('PUT', path, content('mine'), { Cookie: other })
    expect(write.status).toBe(200)

    const mine = await send('GET', '/api/sync', undefined, { Cookie: admin })
    expect((await mine.json()).notes).toMatchObject([{ body: 'secret', pinned: false }])
  })

  it('rejects ids that are not a ULID', async () => {
    const Cookie = await setup()
    for (const id of ['..%2F..%2Fapp', 'x', newId().toLowerCase(), `${newId()}.md`]) {
      expect((await send('PUT', `/api/notes/${id}`, content('x'), { Cookie })).status).toBe(404)
    }
  })

  it.each([
    null,
    [],
    {},
    { content: { title: 'x' } },
    { content: { title: 'x', body: 'y', baseHash: 1 } },
    { content: { title: 'x', body: 'y'.repeat(1_000_001), baseHash: null } },
    { meta: { color: 'neon' } },
    { meta: { revision: 1 } },
    { meta: { trashedAt: 'soon' } },
    { meta: { labels: [1] } },
  ])('rejects an invalid request %#', async (body) => {
    const Cookie = await setup()
    expect((await send('PUT', `/api/notes/${newId()}`, body, { Cookie })).status).toBe(400)
  })

  it('returns the current version on conflict', async () => {
    const Cookie = await setup()
    const path = `/api/notes/${newId()}`
    await send('PUT', path, content('one'), { Cookie })
    const response = await send('PUT', path, content('two', 'old'), { Cookie })
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ error: 'conflict', note: { body: 'one' } })
  })
})

describe('images', () => {
  const upload = (path: string, body: Uint8Array | string, Cookie: string) =>
    app.request(`http://localhost:8091${path}`, {
      method: 'PUT',
      headers: { Host: 'localhost:8091', Origin: 'http://localhost:8091', Cookie },
      body: body as BodyInit,
    })
  const picture = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: 'red' } })
  const pathOf = (file = newAttachmentFile()) => `/api/notes/${newId()}/attachments/${file}`
  const load = async (path: string, Cookie: string) => {
    const response = await send('GET', path, undefined, { Cookie })
    return sharp(Buffer.from(await response.arrayBuffer())).metadata()
  }

  it('converts, shrinks and rotates a photo and keeps its details', async () => {
    const Cookie = await setup()
    const path = pathOf()
    const photo = await picture(4000, 3000)
      .withExif({ IFD0: { Copyright: 'me' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer()
    expect((await upload(path, photo, Cookie)).status).toBe(204)
    const full = await load(path, Cookie)
    expect(full).toMatchObject({ format: 'webp', width: 1920, height: 2560 })
    expect(full.orientation ?? 1).toBe(1)
    expect(full.exif!.toString('latin1')).toContain('me')
    const thumbnail = await load(path.replace(/([^/]+)$/, 'thumb_$1'), Cookie)
    expect(thumbnail).toMatchObject({ format: 'webp', width: 400, height: 533 })
    // A repeated upload changes nothing.
    expect((await upload(path, await picture(10, 10).png().toBuffer(), Cookie)).status).toBe(204)
    expect((await load(path, Cookie)).width).toBe(1920)
  })

  it('keeps small pictures and animations', async () => {
    const Cookie = await setup()
    const frames = await Promise.all(
      ['red', 'blue'].map((background) =>
        sharp({ create: { width: 20, height: 10, channels: 3, background } })
          .png()
          .toBuffer(),
      ),
    )
    const gif = await sharp(frames, { join: { animated: true } })
      .gif()
      .toBuffer()
    const path = pathOf()
    expect((await upload(path, gif, Cookie)).status).toBe(204)
    expect(await load(path, Cookie)).toMatchObject({ width: 20, pages: 2 })
  })

  it('refuses everything that is not a supported image', async () => {
    const Cookie = await setup()
    const jpeg = await picture(10, 10).jpeg().toBuffer()
    for (const body of [
      '',
      'text',
      '<svg xmlns="http://www.w3.org/2000/svg"/>',
      jpeg.subarray(0, 40),
    ]) {
      expect((await upload(pathOf(), body, Cookie)).status).toBe(415)
    }
    expect((await upload(pathOf(), new Uint8Array(20 * 1024 * 1024 + 1), Cookie)).status).toBe(413)
    for (const file of ['x.webp', '..%2Fx.webp', 'a.svg', `${newId()}.png`]) {
      expect((await upload(pathOf(file), jpeg, Cookie)).status).toBe(404)
    }
  })

  it('shows an image only to its owner', async () => {
    const admin = await setup()
    const other = await addUser('other')
    const path = pathOf()
    await upload(path, await picture(10, 10).png().toBuffer(), admin)
    const mine = await send('GET', path, undefined, { Cookie: admin })
    expect(mine.headers.get('Cache-Control')).toBe('private, no-cache')
    const again = { Cookie: admin, 'If-None-Match': mine.headers.get('ETag')! }
    expect((await send('GET', path, undefined, again)).status).toBe(304)
    const denied = { Cookie: other, 'If-None-Match': mine.headers.get('ETag')! }
    expect((await send('GET', path, undefined, denied)).status).toBe(404)
    expect((await send('GET', path)).status).toBe(401)
  })
})

describe('deleting', () => {
  it('deletes only own notes from the trash', async () => {
    const admin = await setup()
    const other = await addUser('other')
    const path = `/api/notes/${newId()}`
    await send('PUT', path, content('x'), { Cookie: admin })
    expect((await send('DELETE', path, undefined, { Cookie: admin })).status).toBe(409)
    await send('PUT', path, { meta: { trashedAt: new Date().toISOString() } }, { Cookie: admin })
    await send('DELETE', path, undefined, { Cookie: other })
    const sync = async () => (await send('GET', '/api/sync', undefined, { Cookie: admin })).json()
    expect((await sync()).notes).toHaveLength(1)
    expect((await send('DELETE', path, undefined, { Cookie: admin })).status).toBe(204)
    expect((await sync()).notes).toHaveLength(0)
  })
})

describe('app.db', () => {
  it('refuses to start when the database is lost but data exist', async () => {
    const lost = await mkdtemp(join(tmpdir(), 'noteep-'))
    await mkdir(join(lost, 'users', newId()), { recursive: true })
    expect(() => openAppDb(lost)).toThrow(/app\.db is missing/)
    await rm(lost, { recursive: true })
  })

  it('makes a usable backup', async () => {
    await setup()
    await backupAppDb(db, dir)
    expect(existsSync(join(dir, 'app.backup.db'))).toBe(true)
    const { default: Database } = await import('better-sqlite3')
    const copy = new Database(join(dir, 'app.backup.db'), { readonly: true })
    expect(copy.prepare('SELECT username FROM users').all()).toEqual([{ username: 'admin' }])
    copy.close()
  })
})

describe('older versions', () => {
  it('are only for the owner of the note', async () => {
    const Cookie = await setup()
    const other = await addUser('other')
    const path = `/api/notes/${newId()}`
    const first = await (await send('PUT', path, content('one'), { Cookie })).json()
    const second = await (await send('PUT', path, content('two', first.hash), { Cookie })).json()
    const versions = await (await send('GET', `${path}/versions`, undefined, { Cookie })).json()
    expect(versions).toHaveLength(1)
    const one = `${path}/versions/${versions[0].id}`
    const restore = (Cookie: string, baseHash: unknown = second.hash) =>
      send('POST', `${one}/restore`, { baseHash }, { Cookie })

    expect((await send('GET', `${path}/versions`)).status).toBe(401)
    const theirs = await send('GET', `${path}/versions`, undefined, { Cookie: other })
    expect(await theirs.json()).toEqual([])
    expect((await send('GET', one, undefined, { Cookie: other })).status).toBe(404)
    expect((await restore(other)).status).toBe(404)

    expect(await (await send('GET', one, undefined, { Cookie })).json()).toMatchObject({
      body: 'one',
    })
    expect((await restore(Cookie, 5)).status).toBe(400)
    expect((await restore(Cookie, first.hash)).status).toBe(409)
    expect(await (await restore(Cookie)).json()).toMatchObject({ body: 'one', revision: 3 })
  })
})
