import { createHash, randomBytes } from 'node:crypto'
import type { User } from '../../shared/types.ts'
import type { AppDb } from '../db/app-db.ts'
import { toUser } from './users.ts'

const DAY_MS = 86_400_000
const SESSION_DAYS = 30
export const TRUST_DAYS = 30
/** Browsers do not keep a cookie longer. Its session ends much sooner, see `SESSION_DAYS`. */
export const COOKIE_DAYS = 400

interface SessionRow {
  id: string
  username: string
  is_admin: number
  must_change_password: number
  secure: number
  expires_at: number
}

export interface Session {
  user: User
  secure: boolean
  /** The expiry was just moved, so the cookie has to be sent again. */
  renewed: boolean
}

// Only the hash is stored, a leaked database does not let anyone in.
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export class Sessions {
  readonly #db: AppDb
  readonly #onSignedOut: (userId: string) => void

  /** `onSignedOut` is called when devices of a user may have been signed out from elsewhere. */
  constructor(db: AppDb, onSignedOut: (userId: string) => void = () => {}) {
    this.#db = db
    this.#onSignedOut = onSignedOut
  }

  create(userId: string, secure: boolean): string {
    const token = randomBytes(32).toString('base64url')
    const now = Date.now()
    this.#db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now)
    this.#db
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, secure, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(hashToken(token), userId, secure ? 1 : 0, now, now + SESSION_DAYS * DAY_MS)
    return token
  }

  find(token: string): Session | null {
    const now = Date.now()
    const tokenHash = hashToken(token)
    const row = this.#db
      .prepare<[string, number], SessionRow>(
        `SELECT users.id, users.username, users.is_admin, users.must_change_password,
                sessions.secure, sessions.expires_at
         FROM sessions JOIN users ON users.id = sessions.user_id
         WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
      )
      .get(tokenHash, now)
    if (!row) return null
    // Extended at most once a day, to avoid a database write on every request.
    const renewed = row.expires_at - now < (SESSION_DAYS - 1) * DAY_MS
    if (renewed) {
      this.#db
        .prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
        .run(now + SESSION_DAYS * DAY_MS, tokenHash)
    }
    return {
      user: toUser(row),
      secure: row.secure === 1,
      renewed,
    }
  }

  /** Unlike `find` it does not count as use, so the session is not extended. */
  isValid(token: string): boolean {
    return (
      this.#db
        .prepare('SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?')
        .get(hashToken(token), Date.now()) !== undefined
    )
  }

  delete(token: string): void {
    this.#db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))
  }

  /** Signs the user out everywhere, except for `keep`. No device is trusted any more. */
  deleteAll(userId: string, keep: { session?: string; device?: string | undefined } = {}): void {
    const now = Date.now()
    const keptSession = hashToken(keep.session ?? '')
    this.#db.transaction(() => {
      this.#db
        .prepare('DELETE FROM signed_out_sessions WHERE signed_out_at < ?')
        .run(now - COOKIE_DAYS * DAY_MS)
      this.#db
        .prepare(
          `INSERT OR IGNORE INTO signed_out_sessions
           SELECT token_hash, ? FROM sessions WHERE user_id = ? AND token_hash <> ?`,
        )
        .run(now, userId, keptSession)
      this.#db
        .prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?')
        .run(userId, keptSession)
      this.#db.prepare('DELETE FROM trusted_devices WHERE user_id = ?').run(userId)
      this.#db
        .prepare('DELETE FROM known_devices WHERE user_id = ? AND token_hash <> ?')
        .run(userId, hashToken(keep.device ?? ''))
    })()
    this.#onSignedOut(userId)
  }

  /**
   * The device was signed out from elsewhere, so it has to delete its copy of notes. A session that
   * only expired keeps it.
   */
  wasSignedOut(token: string): boolean {
    return (
      this.#db
        .prepare('SELECT 1 FROM signed_out_sessions WHERE token_hash = ?')
        .get(hashToken(token)) !== undefined
    )
  }

  /**
   * Remembers that the user signed in on a device. It is never enough to sign in, but guesses made
   * elsewhere cannot block it. Several users of one browser share the token.
   */
  rememberDevice(userId: string, token: string | undefined): string {
    const now = Date.now()
    this.#db.prepare('DELETE FROM known_devices WHERE expires_at < ?').run(now)
    const isOurs =
      token !== undefined &&
      this.#db.prepare('SELECT 1 FROM known_devices WHERE token_hash = ?').get(hashToken(token))
    const kept = isOurs ? token : randomBytes(32).toString('base64url')
    this.#db
      .prepare('INSERT OR REPLACE INTO known_devices VALUES (?, ?, ?)')
      .run(userId, hashToken(kept), now + COOKIE_DAYS * DAY_MS)
    return kept
  }

  isKnownDevice(userId: string, token: string): boolean {
    return (
      this.#db
        .prepare(
          'SELECT 1 FROM known_devices WHERE user_id = ? AND token_hash = ? AND expires_at > ?',
        )
        .get(userId, hashToken(token), Date.now()) !== undefined
    )
  }

  /** Remembers a device that does not have to send a 2FA code for a while. */
  trust(userId: string): string {
    const token = randomBytes(32).toString('base64url')
    const now = Date.now()
    this.#db.prepare('DELETE FROM trusted_devices WHERE expires_at < ?').run(now)
    this.#db
      .prepare('INSERT INTO trusted_devices VALUES (?, ?, ?)')
      .run(hashToken(token), userId, now + TRUST_DAYS * DAY_MS)
    return token
  }

  isTrusted(userId: string, token: string): boolean {
    return (
      this.#db
        .prepare(
          'SELECT 1 FROM trusted_devices WHERE token_hash = ? AND user_id = ? AND expires_at > ?',
        )
        .get(hashToken(token), userId, Date.now()) !== undefined
    )
  }
}
