import { randomBytes } from 'node:crypto'
import { normalizeBody, normalizeTitle } from '../../shared/normalize.ts'
import type { Note, PutNoteRequest, SyncResponse } from '../../shared/types.ts'
import { log } from '../log.ts'
import { contentHash, toNote, type StoredNote } from './format.ts'
import { expiredSnapshots } from './history.ts'
import type { NoteStore } from './store.ts'

const SNAPSHOT_INTERVAL_MS = 60_000

interface Entry {
  note: StoredNote
  seq: number
}

export type PutResult =
  { status: 'ok' | 'conflict'; note: Note } | { status: 'not_found' | 'broken' }

export interface NoteServiceOptions {
  historyVersions: number
  historyDays: number
  now?: () => Date
}

/**
 * Rules for editing notes. Files are the source of truth, memory only mirrors them: it is filled at
 * startup and updated after each successful write.
 */
export class NoteService {
  readonly #store: NoteStore
  readonly #options: NoteServiceOptions
  readonly #now: () => Date
  readonly #epoch = randomBytes(8).toString('hex')
  readonly #users = new Map<string, Map<string, Entry>>()
  readonly #locks = new Map<string, Promise<unknown>>()
  #seq = 0

  constructor(store: NoteStore, options: NoteServiceOptions) {
    this.#store = store
    this.#options = options
    this.#now = options.now ?? (() => new Date())
  }

  async load(): Promise<void> {
    let count = 0
    for (const userId of await this.#store.userIds()) {
      for (const note of await this.#store.readAll(userId)) {
        this.#remember(userId, note)
        count += 1
      }
    }
    log.info(`Loaded ${count} notes`)
  }

  sync(userId: string, since: string | undefined): SyncResponse {
    const [epoch, seqText] = (since ?? '').split('.')
    const seq = Number(seqText)
    const reset = epoch !== this.#epoch || !Number.isInteger(seq)
    const entries = [...(this.#users.get(userId)?.values() ?? [])]
    return {
      cursor: `${this.#epoch}.${this.#seq}`,
      reset,
      notes: entries.filter((entry) => reset || entry.seq > seq).map((entry) => toNote(entry.note)),
    }
  }

  put(userId: string, noteId: string, request: PutNoteRequest): Promise<PutResult> {
    return this.#locked(`${userId}/${noteId}`, () => this.#put(userId, noteId, request))
  }

  /** Waits for writes in progress, so that shutdown never cuts one off. */
  async idle(): Promise<void> {
    await Promise.allSettled([...this.#locks.values()])
  }

  async #put(userId: string, noteId: string, request: PutNoteRequest): Promise<PutResult> {
    const now = this.#now()
    // Always start from the file, it may have been edited by hand since the last read.
    const current = await this.#store.read(userId, noteId)
    if (current?.broken) {
      this.#remember(userId, current)
      return { status: 'broken' }
    }
    const known = this.#users.get(userId)?.get(noteId)?.note
    const editedByHand = current !== null && known !== undefined && known.hash !== current.hash
    if (editedByHand) this.#remember(userId, current)

    const { content, meta } = request
    if (!current && !content) return { status: 'not_found' }

    const title = content ? normalizeTitle(content.title) : (current?.title ?? '')
    const body = content ? normalizeBody(content.body) : (current?.body ?? '')
    const hash = contentHash(title, body)
    const contentChanged = !current || hash !== current.hash

    // Equal content is fine whatever the base was: it is usually a retry after a lost response.
    if (current && content && contentChanged && content.baseHash !== current.hash) {
      return { status: 'conflict', note: toNote(current) }
    }

    const next: StoredNote = {
      id: noteId,
      color: 'default',
      labels: [],
      pinned: false,
      archived: false,
      created: request.created ?? now.toISOString(),
      extra: {},
      broken: false,
      ...current,
      // An edit wins over a deletion made elsewhere.
      trashedAt: contentChanged ? null : (current?.trashedAt ?? null),
      ...meta,
      title,
      body,
      hash,
      updated: contentChanged ? now.toISOString() : (current?.updated ?? now.toISOString()),
      revision: (current?.revision ?? 0) + 1,
    }
    const metaChanged =
      current !== null &&
      (['color', 'labels', 'pinned', 'archived', 'trashedAt'] as const).some(
        (key) => JSON.stringify(next[key]) !== JSON.stringify(current[key]),
      )
    if (current && !contentChanged && !metaChanged) {
      if (!known) this.#remember(userId, current)
      return { status: 'ok', note: toNote(current) }
    }

    // The previous text must be safe in history before it gets overwritten.
    if (current && contentChanged) await this.#snapshot(userId, noteId, now, editedByHand)
    await this.#store.write(userId, next)
    this.#remember(userId, next)
    return { status: 'ok', note: toNote(next) }
  }

  async #snapshot(userId: string, noteId: string, now: Date, force: boolean) {
    const times = await this.#store.snapshots(userId, noteId)
    const last = times[0]
    if (!force && last && Math.abs(now.getTime() - last.getTime()) < SNAPSHOT_INTERVAL_MS) return
    await this.#store.snapshot(userId, noteId, now)
    const expired = expiredSnapshots([now, ...times], now, {
      versions: this.#options.historyVersions,
      days: this.#options.historyDays,
    })
    await this.#store.deleteSnapshots(userId, noteId, expired)
  }

  #remember(userId: string, note: StoredNote) {
    let notes = this.#users.get(userId)
    if (!notes) this.#users.set(userId, (notes = new Map()))
    this.#seq += 1
    notes.set(note.id, { note, seq: this.#seq })
  }

  /** Runs tasks with the same key one after another. */
  #locked<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.#locks.get(key) ?? Promise.resolve()
    const run = previous.then(task, task)
    this.#locks.set(key, run)
    const release = () => {
      if (this.#locks.get(key) === run) this.#locks.delete(key)
    }
    run.then(release, release)
    return run
  }
}
