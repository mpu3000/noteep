import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { SessionResponse, User } from '../../shared/types.ts'
import type { Config } from '../config.ts'
import { clientIp, fail, isHttps, readJson, type AppEnv } from '../http/context.ts'
import { log } from '../log.ts'
import { hashPassword, isValidPassword, verifyPassword } from './passwords.ts'
import { LoginLimiter } from './rate-limit.ts'
import { SESSION_DAYS, type Sessions } from './sessions.ts'
import { isValidUsername, normalizeUsername, type Users } from './users.ts'

const COOKIE = 'noteep_session'

const sendCookie = (c: Context, token: string, secure: boolean) =>
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure,
    path: '/',
    maxAge: SESSION_DAYS * 86_400,
  })

const currentUser = (c: Context, sessions: Sessions): User | null => {
  const token = getCookie(c, COOKIE)
  const session = token ? sessions.find(token) : null
  if (token && session?.renewed) sendCookie(c, token, session.secure)
  return session?.user ?? null
}

export const requireUser =
  (sessions: Sessions): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const user = currentUser(c, sessions)
    if (!user) return fail(c, 401, 'unauthorized')
    c.set('user', user)
    return next()
  }

export const authRoutes = (
  config: Config,
  users: Users,
  sessions: Sessions,
  onAccountsChanged = () => {},
) => {
  const app = new Hono()
  const limiter = new LoginLimiter()

  const signIn = (c: Context, user: User) => {
    const secure = isHttps(c, config)
    sendCookie(c, sessions.create(user.id, secure), secure)
    return c.json<SessionResponse>({ needsSetup: false, user })
  }

  app.get('/session', (c) =>
    c.json<SessionResponse>({ needsSetup: users.isEmpty(), user: currentUser(c, sessions) }),
  )

  app.post('/setup', async (c) => {
    if (!users.isEmpty()) return fail(c, 409, 'setup_done')
    const { username, password } = (await readJson(c)) ?? {}
    if (typeof username !== 'string' || !isValidUsername(normalizeUsername(username))) {
      return fail(c, 400, 'invalid_username')
    }
    if (typeof password !== 'string' || !isValidPassword(password)) {
      return fail(c, 400, 'invalid_password')
    }
    const user = users.createFirstAdmin(username, await hashPassword(password))
    if (!user) return fail(c, 409, 'setup_done')
    log.info('Admin account created')
    onAccountsChanged()
    return signIn(c, user)
  })

  app.post('/login', async (c) => {
    const { username, password } = (await readJson(c)) ?? {}
    if (typeof username !== 'string' || typeof password !== 'string') {
      return fail(c, 400, 'bad_request')
    }
    const name = normalizeUsername(username).slice(0, 64)
    const ip = clientIp(c, config)
    const takeBack = limiter.attempt(name, ip)
    if (!takeBack) {
      log.warn(`Sign-in blocked, too many attempts from ${ip}`)
      return fail(c, 429, 'too_many_attempts')
    }
    const found = users.find(name)
    if (!(await verifyPassword(found?.passwordHash, password)) || !found) {
      log.warn(`Failed sign-in from ${ip}`)
      return fail(c, 401, 'bad_credentials')
    }
    takeBack()
    return signIn(c, found.user)
  })

  app.post('/logout', (c) => {
    const token = getCookie(c, COOKIE)
    if (token) sessions.delete(token)
    deleteCookie(c, COOKIE, { path: '/' })
    return c.body(null, 204)
  })

  return app
}
