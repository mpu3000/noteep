import Database from 'better-sqlite3'
import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { log } from '../log.ts'

export type AppDb = Database.Database

/** Each entry moves the schema one version up. Never edit a released one, append a new one. */
const MIGRATIONS = [
  `CREATE TABLE users (
     id TEXT PRIMARY KEY,
     username TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     is_admin INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL
   ) STRICT;
   CREATE TABLE sessions (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     secure INTEGER NOT NULL,
     created_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL
   ) STRICT;
   CREATE INDEX sessions_user ON sessions(user_id);`,
  `CREATE TABLE deleted_notes (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     note_id TEXT NOT NULL,
     deleted_at INTEGER NOT NULL,
     PRIMARY KEY (user_id, note_id)
   ) STRICT, WITHOUT ROWID;
   CREATE TABLE unused_attachments (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     note_id TEXT NOT NULL,
     file TEXT NOT NULL,
     since INTEGER NOT NULL,
     PRIMARY KEY (user_id, note_id, file)
   ) STRICT, WITHOUT ROWID;`,
  `ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE users ADD COLUMN totp_secret TEXT;
   ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0;
   CREATE TABLE backup_codes (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     code_hash TEXT NOT NULL,
     PRIMARY KEY (user_id, code_hash)
   ) STRICT, WITHOUT ROWID;
   CREATE TABLE trusted_devices (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL
   ) STRICT;
   CREATE INDEX trusted_devices_user ON trusted_devices(user_id);`,
  `CREATE TABLE color_names (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     color TEXT NOT NULL,
     name TEXT NOT NULL,
     PRIMARY KEY (user_id, color)
   ) STRICT, WITHOUT ROWID;`,
  `CREATE TABLE label_icons (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     label TEXT NOT NULL,
     icon TEXT NOT NULL,
     PRIMARY KEY (user_id, label)
   ) STRICT, WITHOUT ROWID;`,
  `CREATE TABLE signed_out_sessions (
     token_hash TEXT PRIMARY KEY,
     signed_out_at INTEGER NOT NULL
   ) STRICT, WITHOUT ROWID;`,
  `ALTER TABLE users ADD COLUMN two_on_phone INTEGER NOT NULL DEFAULT 0;`,
  `CREATE TABLE kept_labels (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     label TEXT NOT NULL,
     PRIMARY KEY (user_id, label)
   ) STRICT, WITHOUT ROWID;`,
  `ALTER TABLE users ADD COLUMN swipe_deletes INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE users ADD COLUMN accent TEXT;`,
  `CREATE TABLE known_devices (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     token_hash TEXT NOT NULL,
     expires_at INTEGER NOT NULL,
     PRIMARY KEY (user_id, token_hash)
   ) STRICT, WITHOUT ROWID;
   CREATE INDEX known_devices_token ON known_devices(token_hash);`,
]

const dbPath = (dataDir: string) => join(dataDir, 'app.db')
const backupPath = (dataDir: string) => join(dataDir, 'app.backup.db')

/**
 * A missing database next to existing data means a failed restore or an unmounted disk. Starting
 * anyway would let the first visitor create an admin account.
 */
const assertNotLost = (dataDir: string) => {
  if (existsSync(dbPath(dataDir))) return
  const users = join(dataDir, 'users')
  const hasUsers = existsSync(users) && readdirSync(users).length > 0
  if (existsSync(backupPath(dataDir))) {
    throw new Error(
      'app.db is missing but app.backup.db exists. To restore accounts, copy app.backup.db to app.db and start again.',
    )
  }
  if (hasUsers) {
    throw new Error(
      'app.db is missing but the users folder is not empty. Restore app.db from your backup. See "Restore" in the README.',
    )
  }
}

export const openAppDb = (dataDir: string): AppDb => {
  assertNotLost(dataDir)
  const db = new Database(dbPath(dataDir), { timeout: 5000 })
  // No WAL: accounts change rarely and a single file is easier to back up.
  db.pragma('journal_mode = DELETE')
  db.pragma('synchronous = FULL')
  db.pragma('foreign_keys = ON')
  const version = db.pragma('user_version', { simple: true }) as number
  if (version > MIGRATIONS.length) {
    db.close()
    throw new Error('app.db was created by a newer version of noteep. Update noteep and try again.')
  }
  db.transaction(() => {
    for (const migration of MIGRATIONS.slice(version)) db.exec(migration)
    db.pragma(`user_version = ${MIGRATIONS.length}`)
  }).immediate()
  return db
}

/** Copying a live SQLite file can give a damaged copy, so keep one that is always consistent. */
export const backupAppDb = async (db: AppDb, dataDir: string): Promise<void> => {
  // An empty copy would only look like a backup.
  if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) return
  const check = db.pragma('quick_check', { simple: true })
  if (check !== 'ok') {
    log.error('app.db is damaged, keeping the previous app.backup.db')
    return
  }
  const temp = `${backupPath(dataDir)}.tmp`
  rmSync(temp, { force: true })
  await db.backup(temp)
  renameSync(temp, backupPath(dataDir))
}
