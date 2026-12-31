import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { SessionResponse, User } from '../../shared/types.ts'
import { USER_HEADER } from '../../shared/types.ts'
import type { Config } from '../config.ts'
import { clientIp, fail, isHttps, readJson, type AppEnv } from '../http/context.ts'
import { log } from '../log.ts'
import { hashPassword, isValidPassword, verifyPassword } from './passwords.ts'
import type { LoginLimiter } from './rate-limit.ts'
import { COOKIE_DAYS, TRUST_DAYS, type Sessions } from './sessions.ts'
import type { TwoFactor } from './two-factor.ts'
import { isValidUsername, normalizeUsername, type Users } from './users.ts'

const SESSION_COOKIE = 'noteep_session'
const TRUST_COOKIE = 'noteep_trusted'
const DEVICE_COOKIE = 'noteep_device'

const CHANGE_PASSWORD_PATH = '/api/account/password'

const sendCookie = (c: Context, name: string, token: string, days: number, secure: boolean) =>
  setCookie(c, name, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure,
    path: '/',
    maxAge: days * 86_400,
  })

/** Token of a device where this user has signed in before. It has its own limit of attempts. */
export const knownDevice = (
  c: Context,
  sessions: Sessions,
  userId: string | undefined,
): string | undefined => {
  const token = getCookie(c, DEVICE_COOKIE)
  return token && userId && sessions.isKnownDevice(userId, token) ? token : undefined
}

const rememberDevice = (c: Context, sessions: Sessions, userId: string, secure: boolean) => {
  const token = sessions.rememberDevice(userId, getCookie(c, DEVICE_COOKIE))
  sendCookie(c, DEVICE_COOKIE, token, COOKIE_DAYS, secure)
}

const currentSession = (c: Context, sessions: Sessions) => {
  const token = getCookie(c, SESSION_COOKIE)
  const session = token ? sessions.find(token) : null
  if (!token || !session) return null
  if (session.renewed) {
    sendCookie(c, SESSION_COOKIE, token, COOKIE_DAYS, session.secure)
    rememberDevice(c, sessions, session.user.id, session.secure)
  }
  return { token, user: session.user }
}

export const requireUser =
  (sessions: Sessions): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const session = currentSession(c, sessions)
    // Someone else may have signed in on another tab. This page must not mix up their data.
    const expected = c.req.header(USER_HEADER)
    if (!session || (expected && expected !== session.user.id)) return fail(c, 401, 'unauthorized')
    if (session.user.mustChangePassword && c.req.path !== CHANGE_PASSWORD_PATH) {
      return fail(c, 403, 'password_change_required')
    }
    c.set('user', session.user)
    c.set('sessionToken', session.token)
    return next()
  }

export interface AuthDeps {
  config: Config
  users: Users
  sessions: Sessions
  twoFactor: TwoFactor
  /** Shared by everything that checks a password, so that the limits cannot be avoided. */
  limiter: LoginLimiter
  onAccountsChanged: () => void
}

/** Mounted without `requireUser`. */
export const authRoutes = (deps: AuthDeps) => {
  const { config, users, sessions, twoFactor, limiter, onAccountsChanged } = deps
  const app = new Hono()

  const signIn = (c: Context, user: User) => {
    const secure = isHttps(c, config)
    sendCookie(c, SESSION_COOKIE, sessions.create(user.id, secure), COOKIE_DAYS, secure)
    rememberDevice(c, sessions, user.id, secure)
    return c.json<SessionResponse>({ needsSetup: false, user, signedOut: false })
  }

  app.get('/session', (c) => {
    const user = currentSession(c, sessions)?.user ?? null
    const token = getCookie(c, SESSION_COOKIE)
    return c.json<SessionResponse>({
      needsSetup: users.isEmpty(),
      user,
      signedOut: !user && token !== undefined && sessions.wasSignedOut(token),
    })
  })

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

  // With 2FA the client first gets `code_required` and then sends everything again with a code.
  app.post('/login', async (c) => {
    const { username, password, code, trustDevice } = (await readJson(c)) ?? {}
    if (typeof username !== 'string' || typeof password !== 'string') {
      return fail(c, 400, 'bad_request')
    }
    const name = normalizeUsername(username).slice(0, 64)
    const ip = clientIp(c, config)
    const takeBack = limiter.attempt(name, ip, knownDevice(c, sessions, users.find(name)?.user.id))
    if (!takeBack) {
      log.warn(`Sign-in blocked, too many attempts from ${ip}`)
      return fail(c, 429, 'too_many_attempts')
    }
    const passwordHash = users.find(name)?.passwordHash
    const matches = await verifyPassword(passwordHash, password)
    // Read again, the account may have changed while the password was being checked.
    const found = users.find(name)
    if (!matches || !found || found.passwordHash !== passwordHash) {
      log.warn(`Failed sign-in from ${ip}`)
      return fail(c, 401, 'bad_credentials')
    }
    const { user } = found
    const trusted = sessions.isTrusted(user.id, getCookie(c, TRUST_COOKIE) ?? '')
    if (twoFactor.isOn(user.id) && !trusted) {
      if (typeof code !== 'string') {
        takeBack()
        return fail(c, 401, 'code_required')
      }
      if (!twoFactor.use(user.id, code)) {
        log.warn(`Wrong 2FA code from ${ip}`)
        return fail(c, 401, 'bad_code')
      }
      if (trustDevice === true) {
        sendCookie(c, TRUST_COOKIE, sessions.trust(user.id), TRUST_DAYS, isHttps(c, config))
      }
    }
    takeBack()
    return signIn(c, user)
  })

  app.post('/logout', (c) => {
    const token = getCookie(c, SESSION_COOKIE)
    if (token) sessions.delete(token)
    deleteCookie(c, SESSION_COOKIE, { path: '/' })
    return c.body(null, 204)
  })

  return app
}
