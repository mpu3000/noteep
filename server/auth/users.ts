import { newId } from '../../shared/ids.ts'
import type { AccountSummary, User } from '../../shared/types.ts'
import type { AppDb } from '../db/app-db.ts'

interface UserRow {
  id: string
  username: string
  password_hash: string
  is_admin: number
  must_change_password: number
}

type PublicRow = Pick<UserRow, 'id' | 'username' | 'is_admin' | 'must_change_password'>

export const toUser = (row: PublicRow): User => ({
  id: row.id,
  username: row.username,
  isAdmin: row.is_admin === 1,
  mustChangePassword: row.must_change_password === 1,
})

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
    return { user: toUser(row), passwordHash: row.password_hash }
  }

  get(userId: string): User | null {
    const row = this.#db.prepare<[string], UserRow>('SELECT * FROM users WHERE id = ?').get(userId)
    return row ? toUser(row) : null
  }

  list(): AccountSummary[] {
    return this.#db
      .prepare<[], UserRow & { totp_secret: string | null }>(
        'SELECT * FROM users ORDER BY username',
      )
      .all()
      .map((row) => ({ ...toUser(row), twoFactor: row.totp_secret !== null }))
  }

  /** Returns null when an account already exists, even if two requests race. */
  createFirstAdmin(username: string, passwordHash: string): User | null {
    const user: User = {
      id: newId(),
      username: normalizeUsername(username),
      isAdmin: true,
      mustChangePassword: false,
    }
    const result = this.#db
      .prepare(
        `INSERT INTO users (id, username, password_hash, is_admin, created_at)
         SELECT ?, ?, ?, 1, ? WHERE NOT EXISTS (SELECT 1 FROM users)`,
      )
      .run(user.id, user.username, passwordHash, Date.now())
    return result.changes === 1 ? user : null
  }

  /** The password is temporary. Returns null when the name is taken. */
  create(username: string, passwordHash: string): User | null {
    const user: User = {
      id: newId(),
      username: normalizeUsername(username),
      isAdmin: false,
      mustChangePassword: true,
    }
    const result = this.#db
      .prepare(
        `INSERT INTO users (id, username, password_hash, created_at, must_change_password)
         VALUES (?, ?, ?, ?, 1) ON CONFLICT (username) DO NOTHING`,
      )
      .run(user.id, user.username, passwordHash, Date.now())
    return result.changes === 1 ? user : null
  }

  /** A temporary password has to be changed at the next sign-in. */
  setPassword(userId: string, passwordHash: string, { temporary = false } = {}): void {
    this.#db
      .prepare('UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?')
      .run(passwordHash, temporary ? 1 : 0, userId)
  }

  /** `moveFiles` runs before the change is final. The account stays when it fails. */
  delete(userId: string, moveFiles: () => void): void {
    this.#db.transaction(() => {
      this.#db.prepare('DELETE FROM users WHERE id = ?').run(userId)
      moveFiles()
    })()
  }
}
