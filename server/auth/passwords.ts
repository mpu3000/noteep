import { hash, verify } from '@node-rs/argon2'
import { MIN_PASSWORD_LENGTH } from '../../shared/types.ts'

// The library default is argon2id. Parameters follow the OWASP recommendation.
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 }
const MAX_PASSWORD_LENGTH = 256

export const isValidPassword = (password: string): boolean =>
  password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH

export const hashPassword = (password: string): Promise<string> => hash(password, OPTIONS)

let dummyHash: Promise<string> | undefined

/** Takes the same time for an unknown user, so that usernames cannot be guessed. */
export const verifyPassword = async (
  passwordHash: string | undefined,
  password: string,
): Promise<boolean> => {
  if (password.length > MAX_PASSWORD_LENGTH) return false
  const matches = await verify(
    passwordHash ?? (await (dummyHash ??= hashPassword('no such user'))),
    password,
  )
  return passwordHash !== undefined && matches
}
