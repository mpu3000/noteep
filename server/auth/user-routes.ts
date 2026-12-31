import { Hono } from 'hono'
import type { User } from '../../shared/types.ts'
import type { AppDb } from '../db/app-db.ts'
import { moveUserToDeleted } from '../fs.ts'
import { fail, readJson, type AppEnv } from '../http/context.ts'
import { log } from '../log.ts'
import type { NoteService } from '../notes/service.ts'
import { passwordCheck } from './check-password.ts'
import { hashPassword } from './passwords.ts'
import { temporaryPassword } from './random-code.ts'
import type { AuthDeps } from './routes.ts'
import { turnOffTwoFactor } from './two-factor.ts'
import { isValidUsername, normalizeUsername } from './users.ts'

/** Accounts of other people, only for the admin. Mounted behind `requireUser`. */
export const userRoutes = (deps: AuthDeps & { db: AppDb; notes: NoteService }) => {
  const { config, db, users, sessions, notes, onAccountsChanged } = deps
  const checkPassword = passwordCheck(deps)
  const app = new Hono<AppEnv & { Variables: { target: User } }>()

  app.use(async (c, next) => (c.get('user').isAdmin ? next() : fail(c, 403, 'forbidden')))

  app.get('/', (c) => c.json(users.list()))

  app.post('/', async (c) => {
    const { username } = (await readJson(c)) ?? {}
    if (typeof username !== 'string' || !isValidUsername(normalizeUsername(username))) {
      return fail(c, 400, 'invalid_username')
    }
    const password = temporaryPassword()
    const user = users.create(username, await hashPassword(password))
    if (!user) return fail(c, 409, 'username_taken')
    log.info('Account created')
    onAccountsChanged()
    return c.json({ password })
  })

  app.use('/:id/*', async (c, next) => {
    const target = users.get(c.req.param('id'))
    if (!target) return fail(c, 404, 'not_found')
    // The own account is changed in `accountRoutes`, which ask for the current password. It also
    // means that there is always an admin left.
    if (target.id === c.get('user').id) return fail(c, 403, 'forbidden')
    // Any of these changes gives access to notes of someone else, or takes it away from them.
    const refused = await checkPassword(c, (await readJson(c))?.password)
    if (refused) return refused
    c.set('target', target)
    return next()
  })

  app.post('/:id/password', async (c) => {
    const { id } = c.get('target')
    const password = temporaryPassword()
    const passwordHash = await hashPassword(password)
    db.transaction(() => {
      users.setPassword(id, passwordHash, { temporary: true })
      sessions.deleteAll(id)
    })()
    log.info('Password of an account reset')
    onAccountsChanged()
    return c.json({ password })
  })

  app.delete('/:id/two-factor', (c) => {
    const { id } = c.get('target')
    db.transaction(() => {
      turnOffTwoFactor(db, id)
      sessions.deleteAll(id)
    })()
    log.info('2FA of an account turned off')
    onAccountsChanged()
    return c.body(null, 204)
  })

  app.delete('/:id', async (c) => {
    const { id } = c.get('target')
    await notes.removeUser(id, () => {
      db.transaction(() => {
        sessions.deleteAll(id)
        users.delete(id, () => moveUserToDeleted(config.dataDir, id))
      })()
    })
    log.info(`Account deleted, its files are in deleted/${id}`)
    onAccountsChanged()
    return c.body(null, 204)
  })

  return app
}
