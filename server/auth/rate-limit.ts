import { isIPv6 } from 'node:net'

const MINUTE = 60_000

interface Rule {
  limit: number
  windowMs: number
  /** `place` is a network or a known device. */
  key: (username: string, place: string) => string
}

/**
 * The first rule stops guessing from one place, the second trying many accounts and the third a
 * distributed attack or a forged X-Forwarded-For.
 */
const RULES: Rule[] = [
  { limit: 5, windowMs: 15 * MINUTE, key: (username, ip) => `pair:${ip}:${username}` },
  { limit: 20, windowMs: 15 * MINUTE, key: (_, ip) => `ip:${ip}` },
  { limit: 100, windowMs: 60 * MINUTE, key: (username) => `user:${username}` },
]

/**
 * A device where the user has signed in before counts only its own failures. Otherwise anyone could
 * lock others out just by guessing.
 */
const DEVICE_RULES: Rule[] = [
  { limit: 5, windowMs: 15 * MINUTE, key: (username, device) => `device:${device}:${username}` },
]

/** One connection usually has a whole /64 network of IPv6 addresses, so they count as one. */
export const networkOf = (ip: string): string => {
  if (!isIPv6(ip)) return ip
  const address = new URL(`http://[${ip.split('%')[0]}]`).hostname.slice(1, -1)
  // An IPv4 address written as IPv6.
  if (address.startsWith('::ffff:')) return address
  const [start, end] = address.split('::').map((part) => (part ? part.split(':') : []))
  const zeros = Array.from({ length: 8 - start!.length - (end?.length ?? 0) }, () => '0')
  return `${[...start!, ...zeros, ...(end ?? [])].slice(0, 4).join(':')}::/64`
}

/** Failed sign-ins, kept in memory only. A restart clears them. */
export class LoginLimiter {
  readonly #failures = new Map<string, number[]>()
  readonly #now: () => number

  constructor(now: () => number = Date.now) {
    this.#now = now
  }

  /**
   * Counts an attempt before the password is checked, so parallel requests cannot slip through.
   * Returns null when blocked, otherwise a function that takes the attempt back after a success.
   * `device` is a token of a device known to belong to the user.
   */
  attempt(username: string, ip: string, device?: string): (() => void) | null {
    const now = this.#now()
    this.#prune(now)
    const rules = device ? DEVICE_RULES : RULES
    const keys = rules.map((rule) => rule.key(username, device ?? networkOf(ip)))
    const blocked = rules.some((rule, i) => {
      const times = this.#failures.get(keys[i]!) ?? []
      return times.filter((time) => now - time < rule.windowMs).length >= rule.limit
    })
    if (blocked) return null
    for (const key of keys) this.#failures.set(key, [...(this.#failures.get(key) ?? []), now])
    return () => {
      for (const key of keys) {
        const times = this.#failures.get(key)
        const index = times?.indexOf(now) ?? -1
        if (times && index >= 0) times.splice(index, 1)
        if (times?.length === 0) this.#failures.delete(key)
      }
    }
  }

  #prune(now: number) {
    for (const [key, times] of this.#failures) {
      const recent = times.filter((time) => now - time < 60 * MINUTE)
      if (recent.length === 0) this.#failures.delete(key)
      else this.#failures.set(key, recent)
    }
  }
}
