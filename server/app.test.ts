import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { BlobReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js'
import { newAttachmentFile } from '../shared/attachments.ts'
import { newId } from '../shared/ids.ts'
import { createApp } from './app.ts'
import { AttachmentStore } from './attachments/store.ts'
import { hashPassword } from './auth/passwords.ts'
import { SecretKey } from './auth/secret-key.ts'
import { Sessions } from './auth/sessions.ts'
import { codeForStep, secretFromBase32, stepAt } from './auth/totp.ts'
import { newTotpSecret, TwoFactor } from './auth/two-factor.ts'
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

const create = async (env: Record<string, string> = {}, webDir?: string) => {
  const config: Config = loadConfig({ DATA_DIR: dir, ...env })
  const attachments = new AttachmentStore(dir)
  const notes = new NoteService(
    { store: new NoteStore(dir), attachments, deleted: new DeletedNotes(db) },
    config,
  )
  await notes.load()
  const secretKey = SecretKey.open(dir)
  return createApp({ config, db, secretKey, notes, attachments, ...(webDir && { webDir }) })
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
  db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, 0)').run(
    newId(),
    username,
    await hashPassword(PASSWORD),
  )
  return cookieOf(await send('POST', '/api/auth/login', { username, password: PASSWORD }))
}

const idOf = (username: string) => new Users(db).find(username)!.user.id

const content = (body: string, baseHash: string | null = null) => ({
  content: { title: '', body, baseHash },
})

describe('accounts', () => {
  it('creates the first admin exactly once', async () => {
    expect(await (await send('GET', '/api/auth/session')).json()).toEqual({
      needsSetup: true,
      user: null,
      signedOut: false,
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
    const { id } = users.find('admin')!.user
    users.setPassword(id, await hashPassword('another password'))
    new Sessions(db).deleteAll(id)
    expect((await send('GET', '/api/sync', undefined, { Cookie })).status).toBe(401)
  })
})

describe('own account', () => {
  const NEW = 'a completely new one'
  const login = (body: object = {}, headers: Record<string, string> = {}) =>
    send('POST', '/api/auth/login', { username: 'admin', password: PASSWORD, ...body }, headers)
  const errorOf = async (response: Response) => [response.status, (await response.json()).error]
  const works = async (Cookie: string) =>
    (await send('GET', '/api/sync', undefined, { Cookie })).status === 200

  it('changes the password and signs out other devices', async () => {
    const Cookie = await setup()
    const other = cookieOf(await login())
    const change = (currentPassword: unknown, newPassword: unknown) =>
      send('POST', '/api/account/password', { currentPassword, newPassword }, { Cookie })
    expect(await errorOf(await change('wrong password', NEW))).toEqual([403, 'wrong_password'])
    expect(await errorOf(await change(undefined, NEW))).toEqual([403, 'wrong_password'])
    expect(await errorOf(await change(PASSWORD, 'short'))).toEqual([400, 'invalid_password'])
    expect(await errorOf(await change(PASSWORD, PASSWORD))).toEqual([400, 'same_password'])
    expect(await works(other)).toBe(true)
    expect((await change(PASSWORD, NEW)).status).toBe(204)
    expect([await works(Cookie), await works(other)]).toEqual([true, false])
    expect((await login()).status).toBe(401)
    expect((await login({ password: NEW })).status).toBe(200)
  })

  it('limits guesses of the current password together with sign-ins', async () => {
    const Cookie = await setup()
    for (let i = 0; i < 5; i++) {
      const wrong = { currentPassword: `wrong ${i}`, newPassword: NEW }
      await send('POST', '/api/account/password', wrong, { Cookie })
    }
    const body = { currentPassword: PASSWORD, newPassword: NEW }
    expect((await send('POST', '/api/account/password', body, { Cookie })).status).toBe(429)
    expect((await login()).status).toBe(429)
  })

  it('cannot be locked out by guesses made elsewhere', async () => {
    app = await create({ TRUST_PROXY: 'true' })
    const cookies = (response: Response) =>
      response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]!)
    const [session, device] = cookies(
      await send('POST', '/api/auth/setup', { username: 'admin', password: PASSWORD }),
    )
    expect(device).toMatch(/^noteep_device=/)
    const from = (ip: string, Cookie = '') => ({ 'X-Forwarded-For': ip, Cookie })
    const other = cookies(await login({}, from('3.3.3.3')))[1]!
    for (let i = 0; i < 100; i++) await login({ password: 'x' }, from(`10.0.${i}.1`))
    expect((await login({}, from('1.1.1.1'))).status).toBe(429)
    expect((await login({}, from('1.1.1.1', 'noteep_device=forged'))).status).toBe(429)
    expect((await login({}, from('1.1.1.1', device))).status).toBe(200)
    const off = { password: PASSWORD, currentPassword: PASSWORD, newPassword: NEW }
    const Cookie = `${session}; ${device}`
    expect((await send('POST', '/api/account/password', off, from('1.1.1.1', Cookie))).status).toBe(
      204,
    )
    // This device stays known, the others do not.
    const known = { password: NEW }
    expect((await login(known, from('1.1.1.1', device))).status).toBe(200)
    expect((await login(known, from('1.1.1.1', other))).status).toBe(429)
    // The own limit of the device, the same for another account of the browser.
    for (let i = 0; i < 5; i++) {
      expect((await login({ password: 'x' }, from('1.1.1.1', device))).status).toBe(401)
    }
    expect((await login(known, from('1.1.1.1', device))).status).toBe(429)
  }, 20_000)

  it('signs out other devices', async () => {
    const Cookie = await setup()
    const other = cookieOf(await login())
    await send('POST', '/api/account/sign-out-others', undefined, { Cookie })
    expect([await works(Cookie), await works(other)]).toEqual([true, false])
    // Such a device deletes its copy of notes, unlike one whose session has only expired.
    const signedOut = async (Cookie: string) =>
      (await (await send('GET', '/api/auth/session', undefined, { Cookie })).json()).signedOut
    expect(await signedOut(other)).toBe(true)
    expect(await signedOut(Cookie)).toBe(false)
    expect(await signedOut('noteep_session=unknown')).toBe(false)
    await send('POST', '/api/auth/logout', undefined, { Cookie })
    expect(await signedOut(Cookie)).toBe(false)
  })

  describe('2FA', () => {
    // The clock stands still, so that a code cannot expire in the middle of a test.
    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() })
      // The app made before has the real clock.
      app = await create()
    })
    afterEach(() => void vi.useRealTimers())

    /** Codes work only once, so each one comes from a different time. */
    const codeOf = (secret: string, shift = 0) =>
      codeForStep(secretFromBase32(secret)!, stepAt(Date.now()) + shift)
    const turnOn = async (Cookie: string) => {
      const start = await send('POST', '/api/account/two-factor/new', undefined, { Cookie })
      const { secret, uri } = (await start.json()) as { secret: string; uri: string }
      expect(uri).toBe(`otpauth://totp/noteep%3Aadmin?secret=${secret}&issuer=noteep`)
      const body = { password: PASSWORD, secret, code: codeOf(secret, -1) }
      const response = await send('POST', '/api/account/two-factor', body, { Cookie })
      expect(response.status).toBe(200)
      const { backupCodes } = (await response.json()) as { backupCodes: string[] }
      return { secret, backupCodes }
    }

    it('needs the password and a right code to turn on', async () => {
      const Cookie = await setup()
      const other = cookieOf(await login())
      const start = await send('POST', '/api/account/two-factor/new', undefined, { Cookie })
      const { secret } = await start.json()
      const send2fa = (body: object) =>
        send('POST', '/api/account/two-factor', { secret, password: PASSWORD, ...body }, { Cookie })
      expect(await errorOf(await send2fa({ code: codeOf(secret), password: 'x' }))).toEqual([
        403,
        'wrong_password',
      ])
      expect(await errorOf(await send2fa({ code: codeOf(secret, 5) }))).toEqual([400, 'bad_code'])
      expect(await errorOf(await send2fa({ code: '1', secret: 'A' }))).toEqual([400, 'bad_code'])
      expect((await login()).status).toBe(200)
      expect(await works(other)).toBe(true)
      expect((await send2fa({ code: codeOf(secret) })).status).toBe(200)
      expect(await works(other)).toBe(false)
      // A stolen session cannot replace the secret.
      expect((await send2fa({ code: codeOf(secret, 1) })).status).toBe(400)
    })

    it('signs in with a code from the app, only once', async () => {
      const { secret } = await turnOn(await setup())
      expect(await errorOf(await login())).toEqual([401, 'code_required'])
      expect(await errorOf(await login({ password: 'wrong password' }))).toEqual([
        401,
        'bad_credentials',
      ])
      expect(await errorOf(await login({ code: codeOf(secret, -1) }))).toEqual([401, 'bad_code'])
      const code = codeOf(secret)
      expect(await works(cookieOf(await login({ code })))).toBe(true)
      expect(await errorOf(await login({ code }))).toEqual([401, 'bad_code'])
    })

    it('signs in with a backup code, only once and not for another user', async () => {
      const Cookie = await setup()
      const { backupCodes } = await turnOn(Cookie)
      expect(new Set(backupCodes).size).toBe(10)
      const code = backupCodes[0]!.toUpperCase().replace('-', ' ')
      const both = await Promise.all([login({ code }), login({ code })])
      expect(both.map((response) => response.status).sort()).toEqual([200, 401])
      const account = await send('GET', '/api/account', undefined, { Cookie })
      expect(await account.json()).toEqual({ twoFactor: true, backupCodesLeft: 9 })
    })

    it('limits guesses of the code', async () => {
      const { secret } = await turnOn(await setup())
      for (let i = 0; i < 5; i++) await login({ code: codeOf(secret, 10 + i) })
      expect((await login({ code: codeOf(secret) })).status).toBe(429)
    })

    it('limits guesses of the code when turning off', async () => {
      const Cookie = await setup()
      const { secret } = await turnOn(Cookie)
      const off = (code: string) =>
        send('DELETE', '/api/account/two-factor', { password: PASSWORD, code }, { Cookie })
      for (let i = 0; i < 5; i++) expect((await off(codeOf(secret, 10 + i))).status).toBe(403)
      expect((await off(codeOf(secret))).status).toBe(429)
    })

    it('trusts a device until the next security change', async () => {
      const Cookie = await setup()
      const { secret, backupCodes } = await turnOn(Cookie)
      const response = await login({ code: codeOf(secret), trustDevice: true })
      const trusted = response.headers.getSetCookie().find((c) => c.includes('trusted'))!
      expect(trusted).toMatch(/HttpOnly/)
      const device = { Cookie: trusted.split(';')[0]! }
      expect((await login({}, device)).status).toBe(200)
      expect((await login({ password: 'wrong password' }, device)).status).toBe(401)
      const forged = { Cookie: 'noteep_trusted=x' }
      expect((await login({}, forged)).status).toBe(401)
      const cookies = (await login({ code: backupCodes[1] })).headers.getSetCookie()
      expect(cookies.some((cookie) => cookie.includes('trusted'))).toBe(false)
      await send('POST', '/api/account/sign-out-others', undefined, { Cookie })
      expect(await errorOf(await login({}, device))).toEqual([401, 'code_required'])
    })

    it('turns off only with the password and a code', async () => {
      const Cookie = await setup()
      const { secret, backupCodes } = await turnOn(Cookie)
      const off = (body: object) => send('DELETE', '/api/account/two-factor', body, { Cookie })
      const code = codeOf(secret)
      expect(await errorOf(await off({ password: 'wrong password', code }))).toEqual([
        403,
        'wrong_password',
      ])
      expect(await errorOf(await off({ password: PASSWORD }))).toEqual([403, 'bad_code'])
      expect(await errorOf(await off({ password: PASSWORD, code: codeOf(secret, 9) }))).toEqual([
        403,
        'bad_code',
      ])
      expect(await errorOf(await login())).toEqual([401, 'code_required'])
      // The wrong password above did not use the code up.
      expect((await off({ password: PASSWORD, code })).status).toBe(204)
      expect((await off({ password: PASSWORD, code: backupCodes[0] })).status).toBe(400)
      expect((await login()).status).toBe(200)
      const left = db.prepare('SELECT count(*) FROM backup_codes').pluck().get()
      expect(left).toBe(0)
    })

    it('stays on when secret.key is lost', async () => {
      const { secret, backupCodes } = await turnOn(await setup())
      await rm(join(dir, 'secret.key'))
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
      app = await create()
      expect(logged.mock.calls.join()).toContain('secret.key does not belong')
      logged.mockRestore()
      expect((await login()).status).toBe(401)
      expect((await login({ code: codeOf(secret) })).status).toBe(401)
      expect((await login({ code: backupCodes[0] })).status).toBe(401)
    })

    it('keeps secrets out of the database', async () => {
      const { secret, backupCodes } = await turnOn(await setup())
      const file = await readFile(join(dir, 'app.db'), 'latin1')
      const raw = secretFromBase32(secret)!
      for (const text of [
        secret,
        raw.toString('latin1'),
        raw.toString('base64'),
        backupCodes[0]!,
      ]) {
        expect(file).not.toContain(text)
      }
    })
  })
})

describe('accounts of others', () => {
  /** The admin confirms every change. */
  const OWN = { password: PASSWORD }
  const login = (username: string, password: string) =>
    send('POST', '/api/auth/login', { username, password })
  const createAccount = async (Cookie: string, username: string) => {
    const response = await send('POST', '/api/users', { username }, { Cookie })
    expect(response.status).toBe(200)
    return ((await response.json()) as { password: string }).password
  }

  it('are only for the admin', async () => {
    const admin = await setup()
    const Cookie = await addUser('other')
    const requests: [string, string][] = [
      ['GET', '/api/users'],
      ['POST', '/api/users'],
      ['POST', `/api/users/${idOf('admin')}/password`],
      ['DELETE', `/api/users/${idOf('admin')}/two-factor`],
      ['DELETE', `/api/users/${idOf('admin')}`],
    ]
    for (const [method, path] of requests) {
      const body = method === 'GET' ? undefined : { username: 'x' }
      expect((await send(method, path, body, { Cookie })).status).toBe(403)
      expect((await send(method, path, body)).status).toBe(401)
    }
    const list = await send('GET', '/api/users', undefined, { Cookie: admin })
    expect(await list.json()).toMatchObject([
      { username: 'admin', isAdmin: true, twoFactor: false },
      { username: 'other', isAdmin: false },
    ])
  })

  it('start with a temporary password that only allows changing it', async () => {
    const admin = await setup()
    const password = await createAccount(admin, 'Eva')
    const again = await send('POST', '/api/users', { username: 'eva' }, { Cookie: admin })
    expect(await again.json()).toEqual({ error: 'username_taken' })
    const invalid = await send('POST', '/api/users', { username: '../x' }, { Cookie: admin })
    expect(invalid.status).toBe(400)

    const response = await login('eva', password)
    expect((await response.json()).user).toMatchObject({ isAdmin: false, mustChangePassword: true })
    const Cookie = cookieOf(response)
    for (const path of ['/api/sync', '/api/account', '/api/users', '/api/account/password/']) {
      expect((await send('GET', path, undefined, { Cookie })).status).toBe(403)
    }
    const change = (newPassword: string) =>
      send('POST', '/api/account/password', { newPassword }, { Cookie })
    expect(await (await change(password)).json()).toEqual({ error: 'same_password' })
    expect((await change('my own password')).status).toBe(204)
    expect((await send('GET', '/api/sync', undefined, { Cookie })).status).toBe(200)
    // The shortcut without the current password is gone.
    expect((await change('another password')).status).toBe(403)
  })

  it('can get a new password and lose 2FA, which signs them out', async () => {
    const Cookie = await setup()
    const other = await addUser('other')
    const reset = await send('POST', `/api/users/${idOf('other')}/password`, OWN, { Cookie })
    const { password } = await reset.json()
    expect((await send('GET', '/api/sync', undefined, { Cookie: other })).status).toBe(401)
    expect((await login('other', PASSWORD)).status).toBe(401)
    const { user } = await (await login('other', password)).json()
    expect(user.mustChangePassword).toBe(true)

    const twoFactor = new TwoFactor(db, SecretKey.open(dir))
    const secret = newTotpSecret()
    const code = codeForStep(secretFromBase32(secret)!, stepAt(Date.now()))
    expect(twoFactor.turnOn(user.id, secret, code)).toHaveLength(10)
    expect((await login('other', password)).status).toBe(401)
    await send('DELETE', `/api/users/${user.id}/two-factor`, OWN, { Cookie })
    expect((await login('other', password)).status).toBe(200)
  })

  it('change only with the password of the admin', async () => {
    const Cookie = await setup()
    const other = await addUser('other')
    const path = `/api/users/${idOf('other')}`
    for (const body of [undefined, {}, { password: 'wrong password' }]) {
      for (const [method, end] of [
        ['POST', '/password'],
        ['DELETE', '/two-factor'],
        ['DELETE', ''],
      ] as const) {
        const response = await send(method, path + end, body, { Cookie })
        // Guesses are limited like everywhere else.
        expect([403, 429]).toContain(response.status)
      }
    }
    expect((await send('GET', '/api/sync', undefined, { Cookie: other })).status).toBe(200)
    expect((await send('DELETE', path, OWN, { Cookie })).status).toBe(429)
  })

  it('cannot be the own one', async () => {
    const Cookie = await setup()
    const path = `/api/users/${idOf('admin')}`
    expect((await send('DELETE', path, undefined, { Cookie })).status).toBe(403)
    expect((await send('POST', `${path}/password`, {}, { Cookie })).status).toBe(403)
    expect((await send('DELETE', `${path}/two-factor`, {}, { Cookie })).status).toBe(403)
  })

  it('are deleted without their files', async () => {
    const Cookie = await setup()
    const other = await addUser('other')
    const id = idOf('other')
    const note = newId()
    await send('PUT', `/api/notes/${note}`, content('keep me'), { Cookie: other })
    const late = Array.from({ length: 20 }, () =>
      send('PUT', `/api/notes/${newId()}`, content('late'), { Cookie: other }),
    )
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await send('DELETE', `/api/users/${id}`, OWN, { Cookie })).status).toBe(204)
    const statuses = (await Promise.all(late)).map((response) => response.status)
    logged.mockRestore()
    const files = await readdir(join(dir, 'deleted', id, 'notes'))
    expect(files).toContain(`${note}.md`)
    // Whatever was confirmed is there.
    expect(files).toHaveLength(1 + statuses.filter((status) => status === 200).length)
    expect(existsSync(join(dir, 'users', id))).toBe(false)
    expect((await send('GET', '/api/sync', undefined, { Cookie: other })).status).toBe(401)
    expect((await login('other', PASSWORD)).status).toBe(401)
    expect((await send('DELETE', `/api/users/${id}`, OWN, { Cookie })).status).toBe(404)
    // The same name gets a new, empty account.
    await createAccount(Cookie, 'other')
    expect(idOf('other')).not.toBe(id)
  })

  it('stay when the files cannot be moved', async () => {
    const Cookie = await setup()
    const other = await addUser('other')
    const path = `/api/notes/${newId()}`
    await send('PUT', path, content('one'), { Cookie: other })
    await writeFile(join(dir, 'deleted'), 'a file in the way')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await send('DELETE', `/api/users/${idOf('other')}`, OWN, { Cookie })
    logged.mockRestore()
    expect(response.status).toBe(500)
    const list = await send('GET', '/api/sync', undefined, { Cookie: other })
    const { notes } = await list.json()
    expect(notes).toHaveLength(1)
    const edit = await send('PUT', path, content('two', notes[0].hash), { Cookie: other })
    expect(edit.status).toBe(200)
  })
})

describe('files of the app', () => {
  it('are sent compressed and under the right type', async () => {
    const webDir = join(dir, 'dist')
    await mkdir(join(webDir, 'assets'), { recursive: true })
    const text = 'let a = 1\n'.repeat(500)
    const files = { 'index.html': '<p>', 'assets/a.js': text, 'assets/a.js.gz': gzipSync(text) }
    for (const [name, data] of Object.entries(files)) await writeFile(join(webDir, name), data)
    const web = await create({}, webDir)
    const get = (path: string, encoding: string) =>
      send('GET', path, undefined, { 'Accept-Encoding': encoding }, web)

    const response = await get('/assets/a.js', 'gzip, deflate')
    expect(response.headers.get('Content-Encoding')).toBe('gzip')
    expect(response.headers.get('Vary')).toBe('Accept-Encoding')
    expect(response.headers.get('Content-Type')).toContain('javascript')
    expect(response.headers.get('Cache-Control')).toContain('immutable')
    expect(gunzipSync(await response.arrayBuffer()).toString()).toBe(text)
    const plain = await get('/assets/a.js', '')
    expect(plain.headers.get('Content-Encoding')).toBeNull()
    expect(await plain.text()).toBe(text)
    expect((await get('/', 'gzip')).headers.get('Cache-Control')).toBe('no-cache')
  })

  it('come with compressed notes', async () => {
    const Cookie = await setup()
    await send('PUT', `/api/notes/${newId()}`, content('long text '.repeat(500)), { Cookie })
    const response = await send('GET', '/api/sync', undefined, {
      Cookie,
      'Accept-Encoding': 'gzip',
    })
    expect(response.headers.get('Content-Encoding')).toBe('gzip')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const { notes } = JSON.parse(gunzipSync(await response.arrayBuffer()).toString())
    expect(notes[0].body).toContain('long text')
  })
})

describe('protection', () => {
  it('warns once about a proxy without TRUST_PROXY', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const ask = () =>
      send('GET', '/api/auth/session', undefined, { 'X-Forwarded-For': '1.1.1.1' }, app)
    await send('GET', '/api/auth/session')
    expect(warned).not.toHaveBeenCalled()
    await ask()
    await ask()
    app = await create({ TRUST_PROXY: 'true' })
    await ask()
    expect(warned).toHaveBeenCalledOnce()
    expect(warned.mock.calls[0]![0]).toMatch(/TRUST_PROXY/)
    warned.mockRestore()
  })

  it('limits the size of every request and checks ids of notes', async () => {
    const Cookie = await setup()
    const huge = { baseHash: 'x'.repeat(20_000) }
    const note = `/api/notes/${newId()}`
    for (const path of [`${note}/conflict`, `${note}/versions/x/restore`]) {
      const response = await send('POST', path, huge, { Cookie, 'Content-Length': '20020' })
      expect(response.status).toBe(413)
    }
    for (const path of ['x', 'x/versions', 'x/conflict', '..%2Fx/versions']) {
      expect((await send('GET', `/api/notes/${path}`, undefined, { Cookie })).status).toBe(404)
    }
    expect((await send('PUT', '/api/notes/x', content('x'), { Cookie })).status).toBe(404)
    expect((await send('DELETE', '/api/notes/x', undefined, { Cookie })).status).toBe(404)
  })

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

  it('refuses a page of another user than the one signed in', async () => {
    const Cookie = await setup()
    await addUser('eva')
    const as = async (username: string) =>
      (await send('GET', '/api/sync', undefined, { Cookie, 'X-Noteep-User': idOf(username) }))
        .status
    expect(await as('admin')).toBe(200)
    expect(await as('eva')).toBe(401)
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
    const small = await send('GET', path.replace(/[^/]+$/, 'thumb_$&'), undefined, again)
    expect(small.status).toBe(200)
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
    expect(versions).toMatchObject([{ body: 'one' }])
    const one = `${path}/versions/${versions[0].id}`
    const restore = (Cookie: string, baseHash: unknown = second.hash) =>
      send('POST', `${one}/restore`, { baseHash }, { Cookie })

    expect((await send('GET', `${path}/versions`)).status).toBe(401)
    const theirs = await send('GET', `${path}/versions`, undefined, { Cookie: other })
    expect(await theirs.json()).toEqual([])
    expect((await restore(other)).status).toBe(404)

    expect((await restore(Cookie, 5)).status).toBe(400)
    expect((await restore(Cookie, first.hash)).status).toBe(409)
    expect(await (await restore(Cookie)).json()).toMatchObject({ body: 'one', revision: 3 })
  })
})

describe('conflicts', () => {
  it('are decided only by the owner of the note', async () => {
    const Cookie = await setup()
    const other = await addUser('other')
    const path = `/api/notes/${newId()}`
    const first = await (await send('PUT', path, content('one'), { Cookie })).json()
    await send('PUT', path, content('two', first.hash), { Cookie })
    const base = { title: '', body: 'one' }
    const body = { content: { title: '', body: 'three', baseHash: null, base } }
    const note = await (await send('PUT', path, body, { Cookie })).json()
    expect(note).toMatchObject({ body: 'two', conflict: expect.any(String) })
    const wrong = { content: { ...body.content, base: { title: '' } } }
    expect((await send('PUT', path, wrong, { Cookie })).status).toBe(400)

    const load = (Cookie: string) => send('GET', `${path}/conflict`, undefined, { Cookie })
    expect(await (await load(Cookie)).json()).toMatchObject({ body: 'three' })
    expect((await load(other)).status).toBe(404)
    expect((await send('GET', `${path}/conflict`)).status).toBe(401)

    const resolve = (Cookie: string, change = {}) => {
      const choice = { id: note.conflict, keep: 'other', baseHash: note.hash, ...change }
      return send('POST', `${path}/conflict`, choice, { Cookie })
    }
    expect((await resolve(other)).status).toBe(404)
    expect((await resolve(Cookie, { id: '../../x' })).status).toBe(400)
    expect((await resolve(Cookie, { keep: 'none' })).status).toBe(400)
    expect((await resolve(Cookie, { baseHash: first.hash })).status).toBe(409)
    expect(await (await resolve(Cookie)).json()).toMatchObject({ body: 'three', conflict: null })
    expect((await load(Cookie)).status).toBe(404)
  })
})

describe('export', () => {
  const unzip = async (response: Response) => {
    const entries = await new ZipReader(new BlobReader(await response.blob())).getEntries()
    const files = new Map<string, Uint8Array>()
    for (const entry of entries) {
      if (entry.directory) continue
      files.set(entry.filename, await entry.getData(new Uint8ArrayWriter()))
    }
    return files
  }

  it('contains notes and their images, without the trash and other users', async () => {
    const Cookie = await setup()
    const other = await addUser('other')
    const id = newId()
    const file = newAttachmentFile()
    const image = await sharp({ create: { width: 9, height: 9, channels: 3, background: 'red' } })
      .png()
      .toBuffer()
    const put = (name: string) =>
      app.request(`http://localhost:8091/api/notes/${id}/attachments/${name}`, {
        method: 'PUT',
        headers: { Host: 'localhost:8091', Origin: 'http://localhost:8091', Cookie },
        body: image as BodyInit,
      })
    await put(file)
    await put(newAttachmentFile()) // not in any note
    const save = (noteId: string, title: string, body: string, meta = {}, user = Cookie) =>
      send(
        'PUT',
        `/api/notes/${noteId}`,
        { content: { title, body, baseHash: null }, meta },
        { Cookie: user },
      )
    await save(id, 'Žluťák', `text\n\n![](../attachments/${id}/${file})`, { labels: ['a'] })
    await save(newId(), 'žluťák', 'the same name')
    await save(newId(), 'Old', 'x', { trashedAt: new Date().toISOString() })
    await save(newId(), 'Foreign', 'x', {}, other)

    const response = await send('GET', '/api/export', undefined, { Cookie })
    expect(response.headers.get('Content-Disposition')).toMatch(/^attachment; filename="noteep-/)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const files = await unzip(response)
    expect([...files.keys()].sort()).toEqual(
      [`attachments/${id}/${file}`, 'notes/Žluťák (2).md', 'notes/žluťák.md'].sort(),
    )
    const stored = await readFile(join(dir, 'users', idOf('admin'), 'notes', `${id}.md`), 'utf8')
    expect(Buffer.from(files.get('notes/Žluťák (2).md')!).toString()).toBe(stored)
    const picture = sharp(files.get(`attachments/${id}/${file}`))
    expect(await picture.metadata()).toMatchObject({ format: 'webp', width: 9 })
    expect((await send('GET', '/api/export')).status).toBe(401)
  })

  it('works without notes', async () => {
    const Cookie = await setup()
    expect((await unzip(await send('GET', '/api/export', undefined, { Cookie }))).size).toBe(0)
  })

  it('survives a cancelled download', async () => {
    const Cookie = await setup()
    for (let i = 0; i < 20; i++) {
      const text = Array.from({ length: 5000 }, () => Math.random()).join(' ')
      await send('PUT', `/api/notes/${newId()}`, content(text), { Cookie })
    }
    const response = await send('GET', '/api/export', undefined, { Cookie })
    const reader = response.body!.getReader()
    await reader.read()
    await reader.cancel()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect((await send('GET', '/api/export', undefined, { Cookie })).status).toBe(200)
  })
})

describe('imported notes', () => {
  it('keep their dates, but never from the future', async () => {
    const Cookie = await setup()
    const path = `/api/notes/${newId()}`
    const created = '2020-01-01T00:00:00.000Z'
    const updated = '2021-01-01T00:00:00.000Z'
    const response = await send('PUT', path, { ...content('x'), created, updated }, { Cookie })
    const note = await response.json()
    expect(note).toMatchObject({ created, updated })
    const edit = content('y', note.hash)
    const edited = await (await send('PUT', path, edit, { Cookie })).json()
    expect(Date.parse(edited.updated)).toBeGreaterThan(Date.now() - 60_000)

    const future = { ...content('x'), updated: '9000-01-01T00:00:00.000Z' }
    const late = await send('PUT', `/api/notes/${newId()}`, future, { Cookie })
    expect(Date.parse((await late.json()).updated)).toBeLessThanOrEqual(Date.now())
    const wrong = { ...content('x'), updated: 'yesterday' }
    expect((await send('PUT', `/api/notes/${newId()}`, wrong, { Cookie })).status).toBe(400)
  })
})

describe('live connection', () => {
  const open = async (Cookie: string) => {
    const response = await send('GET', '/api/events', undefined, { Cookie })
    expect(response.headers.get('Content-Type')).toBe('text/event-stream')
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    expect((await reader.read()).value).toBe(':\n\n')
    return reader
  }

  it('says that something has changed, but not what, and only to its user', async () => {
    const Cookie = await setup()
    const eva = await open(await addUser('eva'))
    const reader = await open(Cookie)
    await send('PUT', `/api/notes/${newId()}`, content('secret'), { Cookie })
    await send('PUT', `/api/notes/${newId()}`, content('secret'), { Cookie })
    expect((await reader.read()).value).toBe('data: change\n\n')
    await send('PUT', '/api/color-names/red', { name: 'Work' }, { Cookie })
    expect((await reader.read()).value).toBe('data: change\n\n')
    const nothing = new Promise((resolve) => setTimeout(resolve, 200, 'nothing'))
    expect(await Promise.race([eva.read(), nothing])).toBe('nothing')
    await Promise.all([reader.cancel(), eva.cancel()])
  })

  it('ends for a device that was signed out from elsewhere', async () => {
    const Cookie = await setup()
    const second = cookieOf(
      await send('POST', '/api/auth/login', { username: 'admin', password: PASSWORD }),
    )
    const [mine, other] = [await open(Cookie), await open(second)]
    await send('POST', '/api/account/sign-out-others', undefined, { Cookie })
    expect((await other.read()).value).toBe('data: change\n\n')
    expect((await other.read()).done).toBe(true)
    expect((await mine.read()).value).toBe('data: change\n\n')
    await mine.cancel()
    expect((await send('GET', '/api/events')).status).toBe(401)
  })
})

describe('names of colors', () => {
  const put = (Cookie: string, color: string, name: unknown) =>
    send('PUT', `/api/color-names/${color}`, { name }, { Cookie })
  const names = async (Cookie: string) =>
    (await (await send('GET', '/api/sync', undefined, { Cookie })).json()).colorNames

  it('belong to one user', async () => {
    const Cookie = await setup()
    const other = await addUser('other')
    expect(await names(Cookie)).toEqual({})
    expect((await put(Cookie, 'red', '  Very   urgent ')).status).toBe(204)
    await put(Cookie, 'teal', 'Work')
    expect(await names(Cookie)).toEqual({ red: 'Very urgent', teal: 'Work' })
    expect(await names(other)).toEqual({})
    await put(Cookie, 'red', ' ')
    expect(await names(Cookie)).toEqual({ teal: 'Work' })
  })

  it('are checked', async () => {
    const Cookie = await setup()
    for (const [color, name] of [
      ['default', 'x'],
      ['nope', 'x'],
      ['__proto__', 'x'],
      ['red', 5],
      ['red', 'x'.repeat(41)],
    ] as const) {
      expect((await put(Cookie, color, name)).status).toBe(400)
    }
    expect((await send('PUT', '/api/color-names/red', { name: 'x' })).status).toBe(401)
  })
})

describe('icons of labels', () => {
  it('belong to one user and are checked', async () => {
    const Cookie = await setup()
    const other = await addUser('other')
    const put = (label: unknown, icon: unknown) =>
      send('PUT', '/api/label-icons', { label, icon }, { Cookie })
    const icons = async (Cookie: string) =>
      (await (await send('GET', '/api/sync', undefined, { Cookie })).json()).labelIcons
    expect((await put(' __proto__ ', 'cart')).status).toBe(204)
    await put('Home', 'home')
    expect(await icons(Cookie)).toEqual([
      ['Home', 'home'],
      ['__proto__', 'cart'],
    ])
    expect(await icons(other)).toEqual([])
    await put('Home', 'label')
    expect(await icons(Cookie)).toEqual([['__proto__', 'cart']])
    for (const [label, icon] of [
      ['', 'home'],
      [5, 'home'],
      ['x'.repeat(101), 'home'],
      ['x', 'nope'],
      ['x', undefined],
    ]) {
      expect((await put(label, icon)).status).toBe(400)
    }
  })
})

describe('labels without a note', () => {
  it('belong to one user and are checked', async () => {
    const Cookie = await setup()
    const other = await addUser('other')
    const put = (label: unknown, keep: unknown) =>
      send('PUT', '/api/kept-labels', { label, keep }, { Cookie })
    const kept = async (Cookie: string) =>
      (await (await send('GET', '/api/sync', undefined, { Cookie })).json()).keptLabels
    expect((await put(' Trips  2027 ', true)).status).toBe(204)
    await put('Trips 2027', true)
    await put('Home', true)
    expect(await kept(Cookie)).toEqual(['Home', 'Trips 2027'])
    expect(await kept(other)).toEqual([])
    await put('Home', false)
    expect(await kept(Cookie)).toEqual(['Trips 2027'])
    for (const [label, keep] of [
      ['', true],
      [5, true],
      ['x'.repeat(101), true],
      ['x', 'yes'],
      ['x', undefined],
    ]) {
      expect((await put(label, keep)).status).toBe(400)
    }
  })
})

describe('preferences', () => {
  it('belong to one user and are checked', async () => {
    const Cookie = await setup()
    const other = await addUser('other')
    const put = (body: unknown) => send('PUT', '/api/preferences', body, { Cookie })
    const get = async (Cookie: string) =>
      (await (await send('GET', '/api/sync', undefined, { Cookie })).json()).preferences
    const usual = { twoOnPhone: false, swipeDeletes: false, accent: null }
    expect(await get(Cookie)).toEqual(usual)
    expect((await put({ twoOnPhone: true })).status).toBe(204)
    expect((await put({ swipeDeletes: true })).status).toBe(204)
    expect((await put({ accent: '#2a6fdb' })).status).toBe(204)
    expect(await get(Cookie)).toEqual({ twoOnPhone: true, swipeDeletes: true, accent: '#2a6fdb' })
    expect(await get(other)).toEqual(usual)
    for (const body of [
      {},
      { twoOnPhone: 1 },
      { accent: 'red' },
      { accent: true },
      { other: true },
      null,
    ]) {
      expect((await put(body)).status).toBe(400)
    }
    await put(usual)
    expect(await get(Cookie)).toEqual(usual)
  })
})

describe('order of pinned notes', () => {
  it('is stored in the note and checked', async () => {
    const Cookie = await setup()
    const id = newId()
    const put = (body: object) => send('PUT', `/api/notes/${id}`, body, { Cookie })
    const path = join(dir, 'users', idOf('admin'), 'notes', `${id}.md`)
    await put(content('x'))
    expect(await readFile(path, 'utf8')).not.toContain('pin_order')
    const note = await (await put({ meta: { pinned: true, pinOrder: 3 } })).json()
    expect(note).toMatchObject({ pinned: true, pinOrder: 3 })
    expect(await readFile(path, 'utf8')).toContain('pin_order: 3\n')
    for (const pinOrder of [-1, 1.5, '1', {}]) {
      expect((await put({ meta: { pinOrder } })).status).toBe(400)
    }
    await put({ meta: { pinOrder: null } })
    expect(await readFile(path, 'utf8')).not.toContain('pin_order')
  })
})
