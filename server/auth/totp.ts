import { createHmac, timingSafeEqual } from 'node:crypto'

// What authenticator apps use by default (RFC 6238): SHA-1, 6 digits, a new code every 30 seconds.
const STEP_MS = 30_000
const DIGITS = 6
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export const SECRET_BYTES = 20

export const toBase32 = (data: Uint8Array): string => {
  const bits = [...data].map((byte) => byte.toString(2).padStart(8, '0')).join('')
  return (bits.match(/.{1,5}/g) ?? [])
    .map((group) => BASE32[parseInt(group.padEnd(5, '0'), 2)])
    .join('')
}

/** Returns null for anything that is not a secret made by us. */
export const secretFromBase32 = (text: string): Buffer | null => {
  if (!/^[A-Z2-7]{32}$/.test(text)) return null
  const bits = [...text].map((char) => BASE32.indexOf(char).toString(2).padStart(5, '0')).join('')
  return Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)))
}

export const stepAt = (time: number): number => Math.floor(time / STEP_MS)

export const codeForStep = (secret: Uint8Array, step: number): string => {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', secret).update(counter).digest()
  const offset = digest.at(-1)! & 0x0f
  const number = digest.readUInt32BE(offset) & 0x7fffffff
  return String(number % 10 ** DIGITS).padStart(DIGITS, '0')
}

/** The step a code belongs to. The neighbouring ones are fine too, clocks are never exact. */
export const matchingStep = (secret: Uint8Array, code: string, now: number): number | null => {
  const given = Buffer.from(code)
  if (given.length !== DIGITS) return null
  const current = stepAt(now)
  return (
    [current, current - 1, current + 1].find((step) =>
      timingSafeEqual(Buffer.from(codeForStep(secret, step)), given),
    ) ?? null
  )
}
