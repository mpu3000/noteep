import type { User } from '../../../shared/types.ts'

const KEY = 'noteep:user'

/** Who was signed in here. Without a connection the app opens with their notes. */
export const lastUser = {
  get(): User | null {
    try {
      const user: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
      return typeof (user as User | null)?.id === 'string' ? (user as User) : null
    } catch {
      return null
    }
  },
  set(user: User) {
    try {
      localStorage.setItem(KEY, JSON.stringify(user))
    } catch {
      // The app will need the server to start.
    }
  },
  clear() {
    try {
      localStorage.removeItem(KEY)
    } catch {
      // Nothing could be stored either.
    }
  },
}
