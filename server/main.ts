import { serve } from '@hono/node-server'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import { backupAppDb, openAppDb } from './db/app-db.ts'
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
  const notes = new NoteService(new NoteStore(config.dataDir), config)
  await notes.load()

  const backup = () =>
    backupAppDb(db, config.dataDir).catch((error) => log.error('Backup of app.db failed', error))
  await backup()
  setInterval(backup, DAY_MS).unref()

  const webDir = join(import.meta.dirname, '../dist')
  if (!existsSync(webDir)) log.warn('The web app is not built, only the API is available')
  const app = createApp({ config, db, notes, webDir })
  const server = serve({ fetch: app.fetch, port: config.port }, () =>
    log.info(`noteep is running on port ${config.port}`),
  )

  let stopping = false
  const stop = () => {
    if (stopping) return
    stopping = true
    log.info('Shutting down')
    server.close(async () => {
      await notes.idle()
      db.close()
      process.exit(0)
    })
    if ('closeIdleConnections' in server) server.closeIdleConnections()
    setTimeout(() => process.exit(1), 8000).unref()
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}

main().catch((error: unknown) => {
  log.error(`Cannot start: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
