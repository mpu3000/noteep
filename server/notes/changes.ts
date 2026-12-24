type Listener = (closing: boolean) => void

/** Tells open pages of a user that something has changed. They ask for the content themselves. */
export class Changes {
  readonly #listeners = new Map<string, Set<Listener>>()

  listen(userId: string, listener: Listener): () => void {
    let listeners = this.#listeners.get(userId)
    if (!listeners) this.#listeners.set(userId, (listeners = new Set()))
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0 && this.#listeners.get(userId) === listeners) {
        this.#listeners.delete(userId)
      }
    }
  }

  notify(userId: string) {
    for (const listener of this.#listeners.get(userId) ?? []) listener(false)
  }

  /** The server is shutting down and must not wait for connections that never end. */
  close() {
    for (const listeners of [...this.#listeners.values()]) {
      for (const listener of [...listeners]) listener(true)
    }
  }
}
