import { newId } from '../../shared/ids.ts'
import type { User } from '../../shared/types.ts'
import type { AppDb } from '../db/app-db.ts'

interface UserRow {
  id: string
  username: string
  password_hash: string
  is_admin: number
}

export const normalizeUsername = (username: string): string => username.trim().toLowerCase()

export const isValidUsername = (username: string): boolean =>
  /^[a-z0-9][a-z0-9._-]{0,31}$/.test(username)

export class Users {
  readonly #db: AppDb

  constructor(db: AppDb) {
    this.#db = db
  }

  isEmpty(): boolean {
    return this.#db.prepare('SELECT 1 FROM users LIMIT 1').get() === undefined
  }

  ids(): string[] {
    return this.#db
      .prepare<[], { id: string }>('SELECT id FROM users')
      .all()
      .map((row) => row.id)
  }

  find(username: string): { user: User; passwordHash: string } | null {
    const row = this.#db
      .prepare<[string], UserRow>('SELECT * FROM users WHERE username = ?')
      .get(normalizeUsername(username))
    if (!row) return null
    return {
      user: { id: row.id, username: row.username, isAdmin: row.is_admin === 1 },
      passwordHash: row.password_hash,
    }
  }

  /** Returns null when an account already exists, even if two requests race. */
  createFirstAdmin(username: string, passwordHash: string): User | null {
    const user: User = { id: newId(), username: normalizeUsername(username), isAdmin: true }
    const result = this.#db
      .prepare(
        `INSERT INTO users (id, username, password_hash, is_admin, created_at)
         SELECT ?, ?, ?, 1, ? WHERE NOT EXISTS (SELECT 1 FROM users)`,
      )
      .run(user.id, user.username, passwordHash, Date.now())
    return result.changes === 1 ? user : null
  }

  /** Also signs the user out everywhere. */
  setPassword(userId: string, passwordHash: string): void {
    this.#db.transaction(() => {
      this.#db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId)
      this.#db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId)
    })()
  }
}
