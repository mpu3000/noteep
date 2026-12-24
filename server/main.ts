import { serve } from '@hono/node-server'
import { existsSync, mkdirSync } from 'node:fs'
import type { Server as HttpServer } from 'node:http'
import { join } from 'node:path'
import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import { AttachmentStore } from './attachments/store.ts'
import { SecretKey } from './auth/secret-key.ts'
import { Users } from './auth/users.ts'
import { cleanUp } from './cleanup.ts'
import { backupAppDb, openAppDb } from './db/app-db.ts'
import { DeletedNotes } from './db/deleted-notes.ts'
import { UnusedAttachments } from './db/unused-attachments.ts'
import { log } from './log.ts'
import { NoteService } from './notes/service.ts'
import { NoteStore } from './notes/store.ts'

const DAY_MS = 86_400_000

const main = async () => {
  // Notes and accounts are readable only by the user the app runs as.
  process.umask(0o077)
  const config = loadConfig()
  mkdirSync(config.dataDir, { recursive: true })
  const db = openAppDb(config.dataDir)
  const secretKey = SecretKey.open(config.dataDir)
  const attachments = new AttachmentStore(config.dataDir)
  const store = new NoteStore(config.dataDir)
  const notes = new NoteService({ store, attachments, deleted: new DeletedNotes(db) }, config)
  await notes.load()

  let backups = Promise.resolve()
  const backup = () =>
    (backups = backups
      .then(() => backupAppDb(db, config.dataDir))
      .catch((error: unknown) => log.error('Backup of app.db failed', error)))
  await backup()
  let cleaning = Promise.resolve()
  const daily = () => {
    void backup()
    cleaning = cleanUp({
      userIds: new Users(db).ids(),
      notes,
      attachments,
      unused: new UnusedAttachments(db),
    }).catch((error: unknown) => log.error('Daily cleanup failed', error))
  }

  const webDir = join(import.meta.dirname, '../dist')
  if (!existsSync(webDir)) log.warn('The web app is not built, only the API is available')
  const app = createApp({
    config,
    db,
    secretKey,
    notes,
    attachments,
    onAccountsChanged: backup,
    webDir,
  })
  const server = serve({ fetch: app.fetch, port: config.port }, () =>
    log.info(`noteep is running on port ${config.port}`),
  )
  daily()
  setInterval(daily, DAY_MS).unref()

  let stopping = false
  const stop = () => {
    if (stopping) return
    stopping = true
    log.info('Shutting down')
    server.close(async () => {
      await Promise.all([notes.idle(), backups, cleaning])
      db.close()
      process.exit(0)
    })
    notes.changes.close()
    // Browsers keep connections open, so close them as soon as their requests are answered.
    const connections = server as HttpServer
    connections.closeIdleConnections()
    setInterval(() => connections.closeIdleConnections(), 100)
    // Docker kills the container after 10 seconds.
    setTimeout(() => connections.closeAllConnections(), 7000)
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}

main().catch((error: unknown) => {
  log.error(`Cannot start: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
