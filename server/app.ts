import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { attachmentRoutes } from './attachments/routes.ts'
import type { AttachmentStore } from './attachments/store.ts'
import { authRoutes, requireUser } from './auth/routes.ts'
import { Sessions } from './auth/sessions.ts'
import { Users } from './auth/users.ts'
import type { Config } from './config.ts'
import type { AppDb } from './db/app-db.ts'
import { fail } from './http/context.ts'
import { originCheck } from './http/origin-check.ts'
import { securityHeaders } from './http/security-headers.ts'
import { log } from './log.ts'
import { noteRoutes } from './notes/routes.ts'
import type { NoteService } from './notes/service.ts'

export interface AppDeps {
  config: Config
  db: AppDb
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
  notes,
  attachments,
  onAccountsChanged,
  webDir,
}: AppDeps) => {
  const users = new Users(db)
  const sessions = new Sessions(db)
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
  app.use('/api/*', originCheck(config))
  app.use('/api/auth/*', bodyLimit({ maxSize: 10_000, onError: (c) => fail(c, 413, 'too_large') }))
  app.route('/api/auth', authRoutes(config, users, sessions, onAccountsChanged))
  app.use('/api/*', requireUser(sessions))
  app.route('/api', noteRoutes(notes))
  app.route('/api', attachmentRoutes(attachments))
  app.all('/api/*', (c) => fail(c, 404, 'not_found'))

  if (webDir) {
    app.use(
      serveStatic({
        root: webDir,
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
