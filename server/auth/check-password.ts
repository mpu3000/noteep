import type { Context } from 'hono'
import { clientIp, fail, type AppEnv } from '../http/context.ts'
import { log } from '../log.ts'
import { verifyPassword } from './passwords.ts'
import { knownDevice, type AuthDeps } from './routes.ts'

/**
 * Returns an answer to send when the password of the signed-in user is wrong. A stolen session must
 * not be enough. With `second` a 2FA code is needed too, under the same limit of attempts.
 */
export const passwordCheck =
  ({ config, users, sessions, twoFactor, limiter }: AuthDeps) =>
  async <E extends AppEnv>(c: Context<E>, password: unknown, second?: { code: unknown }) => {
    const { id, username } = c.get('user')
    const ip = clientIp(c, config)
    const takeBack = limiter.attempt(username, ip, knownDevice(c, sessions, id))
    if (!takeBack) return fail(c, 429, 'too_many_attempts')
    const hash = users.find(username)?.passwordHash
    if (typeof password !== 'string' || !(await verifyPassword(hash, password))) {
      log.warn(`Wrong current password from ${ip}`)
      return fail(c, 403, 'wrong_password')
    }
    if (second && !(typeof second.code === 'string' && twoFactor.use(id, second.code))) {
      log.warn(`Wrong 2FA code from ${ip}`)
      return fail(c, 403, 'bad_code')
    }
    takeBack()
    return null
  }
