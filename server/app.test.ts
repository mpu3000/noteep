import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId } from '../shared/ids.ts'
import { createApp } from './app.ts'
import { hashPassword } from './auth/passwords.ts'
import { Users } from './auth/users.ts'
import { loadConfig, type Config } from './config.ts'
import { backupAppDb, openAppDb, type AppDb } from './db/app-db.ts'
import { NoteService } from './notes/service.ts'
import { NoteStore } from './notes/store.ts'

const PASSWORD = 'correct horse battery'
let dir: string
let db: AppDb
let app: ReturnType<typeof createApp>

const create = async (env: Record<string, string> = {}) => {
  const config: Config = loadConfig({ DATA_DIR: dir, ...env })
  const notes = new NoteService(new NoteStore(dir), config)
  await notes.load()
  return createApp({ config, db, notes })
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
