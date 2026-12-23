const MINUTE = 60_000

interface Rule {
  limit: number
  windowMs: number
  key: (username: string, ip: string) => string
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
   */
  attempt(username: string, ip: string): (() => void) | null {
    const now = this.#now()
    this.#prune(now)
    const keys = RULES.map((rule) => rule.key(username, ip))
    const blocked = RULES.some((rule, i) => {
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
