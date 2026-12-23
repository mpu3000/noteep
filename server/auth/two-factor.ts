import { randomBytes } from 'node:crypto'
import type { AppDb } from '../db/app-db.ts'
import { log } from '../log.ts'
import { randomCode } from './random-code.ts'
import type { SecretKey } from './secret-key.ts'
import { matchingStep, SECRET_BYTES, secretFromBase32, toBase32 } from './totp.ts'

const BACKUP_CODES = 10

/** Needs no key, so that the reset-password command can use it too. */
export const turnOffTwoFactor = (db: AppDb, userId: string): void => {
  db.transaction(() => {
    db.prepare('UPDATE users SET totp_secret = NULL, totp_last_step = 0 WHERE id = ?').run(userId)
    db.prepare('DELETE FROM backup_codes WHERE user_id = ?').run(userId)
  })()
}

export const newTotpSecret = (): string => toBase32(randomBytes(SECRET_BYTES))

/** Codes from an authenticator app and one-time backup codes. */
export class TwoFactor {
  readonly #db: AppDb
  readonly #key: SecretKey
  readonly #now: () => number

  constructor(db: AppDb, key: SecretKey, now: () => number = Date.now) {
    this.#db = db
    this.#key = key
    this.#now = now
  }

  isOn(userId: string): boolean {
    return this.#storedSecret(userId) !== null
  }

  backupCodesLeft(userId: string): number {
    return this.#db
      .prepare<[string], number>('SELECT count(*) FROM backup_codes WHERE user_id = ?')
      .pluck()
      .get(userId)!
  }

  /** Returns new backup codes, or null when the code does not belong to the secret. */
  turnOn(userId: string, secretText: string, code: string): string[] | null {
    const secret = secretFromBase32(secretText)
    const step = secret && matchingStep(secret, code.replace(/\s/g, ''), this.#now())
    if (!secret || step === null) return null
    const codes = Array.from({ length: BACKUP_CODES }, () => randomCode(2))
    this.#db.transaction(() => {
      turnOffTwoFactor(this.#db, userId)
      this.#db
        .prepare('UPDATE users SET totp_secret = ?, totp_last_step = ? WHERE id = ?')
        .run(this.#key.encrypt(secret, userId), step, userId)
      const insert = this.#db.prepare('INSERT INTO backup_codes VALUES (?, ?)')
      for (const backupCode of codes) insert.run(userId, this.#hash(userId, backupCode))
    })()
    return codes
  }

  /** Accepts a code from the app or a backup code. Each of them works only once. */
  use(userId: string, code: string): boolean {
    const digits = code.replace(/\s/g, '')
    if (!/^\d{6}$/.test(digits)) {
      return (
        this.#db
          .prepare('DELETE FROM backup_codes WHERE user_id = ? AND code_hash = ?')
          .run(userId, this.#hash(userId, code)).changes === 1
      )
    }
    const stored = this.#storedSecret(userId)
    const secret = stored && this.#key.decrypt(stored, userId)
    const step = secret && matchingStep(secret, digits, this.#now())
    if (!step) return false
    return (
      this.#db
        .prepare('UPDATE users SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?')
        .run(step, userId, step).changes === 1
    )
  }

  /** Tells the admin about a lost secret.key right after the start. */
  checkKey(): void {
    const rows = this.#db
      .prepare<[], { id: string; secret: string }>(
        'SELECT id, totp_secret AS secret FROM users WHERE totp_secret IS NOT NULL',
      )
      .all()
    const unreadable = rows.filter(({ id, secret }) => !this.#key.decrypt(secret, id)).length
    if (unreadable === 0) return
    log.error(
      `secret.key does not belong to this app.db, so ${unreadable} accounts with 2FA cannot sign in. ` +
        'Restore secret.key from a backup, or use the reset-password command, which turns 2FA off.',
    )
  }

  #hash(userId: string, backupCode: string) {
    return this.#key.hash(backupCode.toLowerCase().replace(/[^a-z0-9]/g, ''), userId)
  }

  #storedSecret(userId: string): string | null {
    return (
      this.#db
        .prepare<[string], string | null>('SELECT totp_secret FROM users WHERE id = ?')
        .pluck()
        .get(userId) ?? null
    )
  }
}
