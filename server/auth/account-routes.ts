import { Hono, type Context } from 'hono'
import type { AccountResponse, NewTwoFactorResponse } from '../../shared/types.ts'
import { fail, readJson, type AppEnv } from '../http/context.ts'
import { passwordCheck } from './check-password.ts'
import { hashPassword, isValidPassword, verifyPassword } from './passwords.ts'
import { knownDevice, type AuthDeps } from './routes.ts'
import { newTotpSecret, turnOffTwoFactor } from './two-factor.ts'
import type { AppDb } from '../db/app-db.ts'

/** The user's own account. Mounted behind `requireUser`. */
export const accountRoutes = (deps: AuthDeps & { db: AppDb }) => {
  const { db, users, sessions, twoFactor, onAccountsChanged } = deps
  const checkPassword = passwordCheck(deps)
  const app = new Hono<AppEnv>()

  const signOutOthers = (c: Context<AppEnv>) => {
    const { id } = c.get('user')
    sessions.deleteAll(id, {
      session: c.get('sessionToken'),
      device: knownDevice(c, sessions, id),
    })
  }

  app.get('/', (c) => {
    const { id } = c.get('user')
    return c.json<AccountResponse>({
      twoFactor: twoFactor.isOn(id),
      backupCodesLeft: twoFactor.backupCodesLeft(id),
    })
  })

  app.post('/password', async (c) => {
    const { id, username, mustChangePassword } = c.get('user')
    const { currentPassword, newPassword } = (await readJson(c)) ?? {}
    // Someone with a temporary password has just used it to sign in.
    const refused = mustChangePassword ? null : await checkPassword(c, currentPassword)
    if (refused) return refused
    if (typeof newPassword !== 'string' || !isValidPassword(newPassword)) {
      return fail(c, 400, 'invalid_password')
    }
    if (await verifyPassword(users.find(username)?.passwordHash, newPassword)) {
      return fail(c, 400, 'same_password')
    }
    const passwordHash = await hashPassword(newPassword)
    // The admin may have reset the password or deleted the account in the meantime.
    if (!sessions.find(c.get('sessionToken'))) return fail(c, 401, 'unauthorized')
    db.transaction(() => {
      users.setPassword(id, passwordHash)
      signOutOthers(c)
    })()
    onAccountsChanged()
    return c.body(null, 204)
  })

  app.post('/sign-out-others', (c) => {
    signOutOthers(c)
    return c.body(null, 204)
  })

  // Nothing is stored yet, the client sends the secret back with the first code.
  app.post('/two-factor/new', (c) => {
    const secret = newTotpSecret()
    const label = encodeURIComponent(`noteep:${c.get('user').username}`)
    return c.json<NewTwoFactorResponse>({
      secret,
      uri: `otpauth://totp/${label}?secret=${secret}&issuer=noteep`,
    })
  })

  app.post('/two-factor', async (c) => {
    const { id } = c.get('user')
    const { password, secret, code } = (await readJson(c)) ?? {}
    if (typeof secret !== 'string' || typeof code !== 'string' || twoFactor.isOn(id)) {
      return fail(c, 400, 'bad_request')
    }
    const refused = await checkPassword(c, password)
    if (refused) return refused
    const backupCodes = db.transaction(() => {
      const codes = twoFactor.turnOn(id, secret, code)
      if (codes) signOutOthers(c)
      return codes
    })()
    if (!backupCodes) return fail(c, 400, 'bad_code')
    onAccountsChanged()
    return c.json({ backupCodes })
  })

  app.delete('/two-factor', async (c) => {
    const { password, code } = (await readJson(c)) ?? {}
    if (!twoFactor.isOn(c.get('user').id)) return fail(c, 400, 'bad_request')
    const refused = await checkPassword(c, password, { code })
    if (refused) return refused
    db.transaction(() => {
      turnOffTwoFactor(db, c.get('user').id)
      signOutOthers(c)
    })()
    onAccountsChanged()
    return c.body(null, 204)
  })

  return app
}
