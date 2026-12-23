import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto'
import { closeSync, fsyncSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { isMissing } from '../fs.ts'

const KEY_BYTES = 32
const IV_BYTES = 12
const TAG_BYTES = 16

const readKey = (path: string): Buffer | null => {
  let text: string
  try {
    text = readFileSync(path, 'utf8').trim()
  } catch (error) {
    if (isMissing(error)) return null
    throw error
  }
  const key = Buffer.from(text, 'base64')
  // A new key would make 2FA of all accounts unusable, so a damaged one is never replaced.
  if (key.length !== KEY_BYTES) throw new Error('secret.key is damaged. Restore it from a backup.')
  return key
}

const createKey = (path: string): Buffer => {
  const key = randomBytes(KEY_BYTES)
  const temp = `${path}.tmp`
  const file = openSync(temp, 'w', 0o600)
  try {
    writeSync(file, `${key.toString('base64')}\n`)
    fsyncSync(file)
  } finally {
    closeSync(file)
  }
  renameSync(temp, path)
  return key
}

/** Protects 2FA in app.db with a key from another file, so that the database alone is not enough. */
export class SecretKey {
  readonly #encryption: Buffer
  readonly #hashing: Buffer

  constructor(key: Buffer) {
    const derive = (purpose: string) => Buffer.from(hkdfSync('sha256', key, '', purpose, KEY_BYTES))
    this.#encryption = derive('totp secrets')
    this.#hashing = derive('backup codes')
  }

  /** Created at the first start. */
  static open(dataDir: string): SecretKey {
    const path = join(dataDir, 'secret.key')
    return new SecretKey(readKey(path) ?? createKey(path))
  }

  /** The result can be read only for the same `owner`. */
  encrypt(data: Uint8Array, owner: string): string {
    const iv = randomBytes(IV_BYTES)
    const cipher = createCipheriv('aes-256-gcm', this.#encryption, iv).setAAD(Buffer.from(owner))
    const encrypted = Buffer.concat([cipher.update(data), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64')
  }

  /** Returns null when the data was encrypted with another key. */
  decrypt(text: string, owner: string): Buffer | null {
    const data = Buffer.from(text, 'base64')
    const iv = data.subarray(0, IV_BYTES)
    const tag = data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES)
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.#encryption, iv, {
        authTagLength: TAG_BYTES,
      })
      decipher.setAAD(Buffer.from(owner)).setAuthTag(tag)
      return Buffer.concat([decipher.update(data.subarray(IV_BYTES + TAG_BYTES)), decipher.final()])
    } catch {
      return null
    }
  }

  hash(text: string, owner: string): string {
    return createHmac('sha256', this.#hashing).update(`${owner}:${text}`).digest('hex')
  }
}
