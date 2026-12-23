export interface Draft {
  title: string
  body: string
  /** Hash of the server version the edit started from, null for a new note. */
  baseHash: string | null
  created: string
  updated: string
  /** Texts sent to the server without an answer so far. Any of them may have been saved. */
  sent?: { title: string; body: string }[]
}

const PREFIX = 'noteep:draft'

/** Unsaved text in localStorage, separate for each user. Survives a closed tab or an expired session. */
export class DraftStorage {
  readonly #prefix: string
  /** False when the browser refuses to store data, for example in some private modes. */
  reliable = true

  constructor(userId: string) {
    this.#prefix = `${PREFIX}:${userId}:`
  }

  #keys(): string[] {
    return Object.keys(localStorage).filter((key) => key.startsWith(this.#prefix))
  }

  load(): Map<string, Draft> {
    const drafts = new Map<string, Draft>()
    try {
      for (const key of this.#keys()) {
        const draft = JSON.parse(localStorage.getItem(key)!) as Draft
        if (typeof draft.title === 'string' && typeof draft.body === 'string') {
          drafts.set(key.slice(this.#prefix.length), draft)
        }
      }
    } catch {
      this.reliable = false
    }
    return drafts
  }

  save(id: string, draft: Draft) {
    try {
      localStorage.setItem(this.#prefix + id, JSON.stringify(draft))
      this.reliable = true
    } catch {
      this.reliable = false
    }
  }

  /** Removes a draft only if another tab has not written a newer one. */
  delete(id: string, saved: Draft) {
    try {
      const stored = localStorage.getItem(this.#prefix + id)
      if (stored === null) return
      const { title, body } = JSON.parse(stored) as Draft
      if (title === saved.title && body === saved.body) localStorage.removeItem(this.#prefix + id)
    } catch {
      this.reliable = false
    }
  }

  clear() {
    try {
      for (const key of this.#keys()) localStorage.removeItem(key)
    } catch {
      this.reliable = false
    }
  }
}
