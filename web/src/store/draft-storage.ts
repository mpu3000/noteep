import type { NoteMeta } from '../../../shared/types.ts'

export interface Text {
  title: string
  body: string
}

export interface SentText extends Text {
  /** Missing in drafts from older versions. */
  id?: string
}

export interface DraftContent extends Text {
  /** Hash of the server version the edit started from, null for a new note. */
  baseHash: string | null
  /** The text of that version. Null when it is not known, then the server cannot merge anything. */
  base?: Text | null
  /** The server has a newer version, so it gets the base too and merges both. */
  merge?: boolean
  /** Texts sent to the server without an answer so far. Any of them may have been saved. */
  sent?: SentText[]
}

/** Everything the server has not confirmed yet about one note. */
export interface Draft {
  content?: DraftContent
  /** Only the changed fields. */
  meta?: Partial<NoteMeta>
  created: string
  updated: string
  /** The server has lost this version of the note, for example after a restore of an old backup. */
  lostRevision?: number
  /** Nothing new, only the confirmed text sent again. The local copy of notes has it as well. */
  isCopy?: boolean
}

const PREFIX = 'noteep:draft'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const parse = (source: string): Draft | null => {
  const value: unknown = JSON.parse(source)
  if (!isObject(value)) return null
  // Written by the first version, which knew only text.
  if (typeof value.body === 'string') {
    const { created, updated, ...content } = value
    return { content, created, updated } as unknown as Draft
  }
  return isObject(value.content) || isObject(value.meta) ? (value as unknown as Draft) : null
}

/** What the user did, without notes about sending. */
const essence = ({ content, meta }: Draft) =>
  JSON.stringify([content?.title, content?.body, meta ?? {}])

/** Unsaved changes in localStorage, separate for each user. They survive a closed tab. */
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
        const draft = parse(localStorage.getItem(key)!)
        if (draft) drafts.set(key.slice(this.#prefix.length), draft)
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
      const draft = stored === null ? null : parse(stored)
      if (draft && essence(draft) === essence(saved)) localStorage.removeItem(this.#prefix + id)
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
