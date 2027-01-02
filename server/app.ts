import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { compress } from 'hono/compress'
import { attachmentRoutes } from './attachments/routes.ts'
import type { AttachmentStore } from './attachments/store.ts'
import { accountRoutes } from './auth/account-routes.ts'
import { LoginLimiter } from './auth/rate-limit.ts'
import { authRoutes, requireUser } from './auth/routes.ts'
import type { SecretKey } from './auth/secret-key.ts'
import { Sessions } from './auth/sessions.ts'
import { TwoFactor } from './auth/two-factor.ts'
import { userRoutes } from './auth/user-routes.ts'
import { Users } from './auth/users.ts'
import type { Config } from './config.ts'
import type { AppDb } from './db/app-db.ts'
import { exportRoutes } from './export.ts'
import { fail, smallBody } from './http/context.ts'
import { originCheck } from './http/origin-check.ts'
import { securityHeaders } from './http/security-headers.ts'
import { log } from './log.ts'
import { LookStore } from './notes/looks.ts'
import { liveRoutes } from './notes/live-routes.ts'
import { noteRoutes } from './notes/routes.ts'
import type { NoteService } from './notes/service.ts'

export interface AppDeps {
  config: Config
  db: AppDb
  secretKey: SecretKey
  notes: NoteService
  attachments: AttachmentStore
  /** Called after an account is created or changed. */
  onAccountsChanged?: () => void
  /** Folder with the built web app. */
  webDir?: string
}

export const createApp = ({
  config,
  db,
  secretKey,
  notes,
  attachments,
  onAccountsChanged = () => {},
  webDir,
}: AppDeps) => {
  const users = new Users(db)
  const sessions = new Sessions(db, (userId) => notes.changes.notify(userId))
  const twoFactor = new TwoFactor(db, secretKey)
  twoFactor.checkKey()
  const limiter = new LoginLimiter()
  const accounts = { config, db, users, sessions, twoFactor, limiter, notes, onAccountsChanged }
  const app = new Hono()

  app.use(securityHeaders(config))
  app.onError((error, c) => {
    log.error(`${c.req.method} ${c.req.path} failed`, error)
    return fail(c, 500, 'server_error')
  })

  app.get('/healthz', (c) => {
    db.prepare('SELECT 1').get()
    return c.text('ok')
  })

  app.use('/api/*', async (c, next) => {
    await next()
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store')
  })
  let hasWarned = config.trustProxy
  app.use('/api/*', async (c, next) => {
    if (!hasWarned && c.req.header('X-Forwarded-For')) {
      hasWarned = true
      log.warn(
        'Requests seem to come through a proxy, but TRUST_PROXY is not set. Everyone shares one ' +
          'limit of sign-in attempts then. See "HTTPS and your own domain" in the README.',
      )
    }
    return next()
  })
  app.use('/api/*', originCheck(config))
  for (const path of ['auth', 'account', 'users']) app.use(`/api/${path}/*`, smallBody)
  app.route('/api/auth', authRoutes(accounts))
  app.use('/api/*', requireUser(sessions))
  app.route('/api/account', accountRoutes(accounts))
  app.route('/api/users', userRoutes(accounts))
  // All notes at once, the only long answer with a text.
  app.use('/api/sync', compress())
  app.route('/api', noteRoutes(notes, new LookStore(db)))
  app.route('/api', liveRoutes(notes.changes, sessions))
  app.route('/api', attachmentRoutes(attachments))
  app.route('/api', exportRoutes(notes, attachments))
  app.all('/api/*', (c) => fail(c, 404, 'not_found'))

  if (webDir) {
    app.use(
      serveStatic({
        root: webDir,
        // Made by the build, see `vite.config.ts`.
        precompressed: true,
        onFound: (path, c) => {
          // Files in assets/ have a content hash in the name, everything else can change.
          const hashed = /[\\/]assets[\\/]/.test(path)
          c.header('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache')
        },
      }),
    )
  }
  return app
}
