import { randomBytes } from 'node:crypto'
import { findAttachments, type AttachmentRef } from '../../shared/attachments.ts'
import { normalizeBody, normalizeTitle } from '../../shared/normalize.ts'
import type { Note, PutNoteRequest, Resolution, SyncResponse, Version } from '../../shared/types.ts'
import type { AttachmentStore } from '../attachments/store.ts'
import type { DeletedNotes } from '../db/deleted-notes.ts'
import { log } from '../log.ts'
import { Changes } from './changes.ts'
import { contentHash, toNote, type StoredNote } from './format.ts'
import { expiredSnapshots } from './history.ts'
import { joinTexts, mergeTexts, type Text } from './merge.ts'
import type { NoteStore } from './store.ts'

const SNAPSHOT_INTERVAL_MS = 60_000
const MAX_RECENT_EDITS = 50

/** A time in the future would keep the note at the top for ever. */
const earlier = (time: string | undefined, now: Date): string =>
  time && new Date(time) < now ? new Date(time).toISOString() : now.toISOString()

interface Entry {
  note: StoredNote
  seq: number
}

export type PutResult =
  | { status: 'ok'; note: Note }
  | { status: 'conflict'; note: Note; edits?: string[] }
  | { status: 'not_found' | 'broken' }

interface PutOptions {
  /** Puts the current text to history even if there is a version from a while ago. */
  keepCurrent?: boolean
  /** The next conflict to decide, null when it was the last one. */
  conflict?: string | null
}

export interface NoteServiceDeps {
  store: NoteStore
  attachments: AttachmentStore
  deleted: DeletedNotes
}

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
  /** Everything that `sync` returns has to be announced here. */
  readonly changes = new Changes()
  readonly #store: NoteStore
  readonly #attachments: AttachmentStore
  readonly #deleted: DeletedNotes
  readonly #options: NoteServiceOptions
  readonly #now: () => Date
  readonly #epoch = randomBytes(8).toString('hex')
  readonly #users = new Map<string, Map<string, Entry>>()
  /** Notes deleted for good since the start, by user and id, with their place in the order of changes. */
  readonly #recentlyDeleted = new Map<string, Map<string, number>>()
  readonly #locks = new Map<string, Promise<unknown>>()
  readonly #removedUsers = new Set<string>()
  /** Ids of edits saved since the start, by note. */
  readonly #recentEdits = new Map<string, string[]>()
  #seq = 0

  constructor({ store, attachments, deleted }: NoteServiceDeps, options: NoteServiceOptions) {
    this.#store = store
    this.#attachments = attachments
    this.#deleted = deleted
    this.#options = options
    this.#now = options.now ?? (() => new Date())
  }

  async load(): Promise<void> {
    let count = 0
    for (const userId of await this.#store.userIds()) {
      const deleted = new Set(this.#deleted.list(userId))
      for (const note of await this.#store.readAll(userId)) {
        this.#remember(userId, note)
        // The file came back, for example from a backup. Files are the truth.
        if (deleted.has(note.id)) this.#deleted.remove(userId, note.id)
        count += 1
      }
    }
    log.info(`Loaded ${count} notes`)
  }

  sync(
    userId: string,
    since: string | undefined,
  ): Omit<SyncResponse, 'colorNames' | 'labelIcons' | 'keptLabels' | 'preferences'> {
    const [epoch, seqText] = (since ?? '').split('.')
    const seq = Number(seqText)
    const reset = epoch !== this.#epoch || !Number.isInteger(seq)
    const entries = [...(this.#users.get(userId)?.values() ?? [])]
    const recentlyDeleted = [...(this.#recentlyDeleted.get(userId) ?? [])]
    return {
      cursor: `${this.#epoch}.${this.#seq}`,
      reset,
      notes: entries.filter((entry) => reset || entry.seq > seq).map((entry) => toNote(entry.note)),
      deleted: reset
        ? this.#deleted.list(userId)
        : recentlyDeleted.filter(([, at]) => at > seq).map(([id]) => id),
    }
  }

  /** Notes as they are stored, last edited first. */
  list(userId: string): StoredNote[] {
    return [...(this.#users.get(userId)?.values() ?? [])]
      .map(({ note }) => note)
      .sort((a, b) => b.updated.localeCompare(a.updated))
  }

  put(userId: string, noteId: string, request: PutNoteRequest): Promise<PutResult> {
    return this.#locked(userId, noteId, async () => {
      const key = `${userId}/${noteId}`
      const edits = this.#recentEdits.get(key) ?? []
      const result = await this.#put(userId, noteId, request)
      if (result.status === 'conflict') return { ...result, edits }
      if (result.status === 'ok' && request.content && request.edit) {
        this.#recentEdits.set(key, [...edits, request.edit].slice(-MAX_RECENT_EDITS))
      }
      return result
    })
  }

  /** Older versions, newest first. */
  async versions(userId: string, noteId: string): Promise<Version[]> {
    const versions: Version[] = []
    for (const time of await this.#store.snapshots(userId, noteId)) {
      const note = await this.#store.readSnapshot(userId, noteId, time)
      if (!note) continue
      const { updated, title, body, broken } = note
      versions.push({ id: time.toISOString(), updated, title, body, broken })
    }
    return versions
  }

  /** Brings back the title and the text of an older version. The current ones go to history. */
  restoreVersion(
    userId: string,
    noteId: string,
    versionId: string,
    baseHash: string,
  ): Promise<PutResult> {
    return this.#locked(userId, noteId, async () => {
      const times = await this.#store.snapshots(userId, noteId)
      const time = times.find((time) => time.toISOString() === versionId)
      const version = time && (await this.#store.readSnapshot(userId, noteId, time))
      if (!version || !this.#users.get(userId)?.has(noteId)) return { status: 'not_found' }
      if (version.broken) return { status: 'broken' }
      const { title, body } = version
      return this.#put(
        userId,
        noteId,
        { content: { title, body, baseHash } },
        { keepCurrent: true },
      )
    })
  }

  /** The version from another device that could not be merged. */
  async conflict(userId: string, noteId: string): Promise<Version | null> {
    const id = this.#users.get(userId)?.get(noteId)?.note.conflict
    const other = id ? await this.#store.readConflict(userId, noteId, new Date(id)) : null
    if (!id || !other) return null
    const { updated, title, body, broken } = other
    return { id, updated, title, body, broken }
  }

  /** Neither version is lost, the one that is not kept goes to history. */
  resolveConflict(
    userId: string,
    noteId: string,
    { id, keep, baseHash }: { id: string; keep: Resolution; baseHash: string },
  ): Promise<PutResult> {
    return this.#locked(userId, noteId, async () => {
      const current = await this.#store.read(userId, noteId)
      if (!current) return { status: 'not_found' }
      if (current.broken) return { status: 'broken' }
      // Decided on another device, or edited since the user saw it.
      if (current.conflict !== id || current.hash !== baseHash) {
        this.#remember(userId, current)
        return { status: 'conflict', note: toNote(current) }
      }
      const other = await this.#store.readConflict(userId, noteId, new Date(id))
      if (keep !== 'this' && (!other || other.broken)) return { status: 'not_found' }
      // First of all, so that a crash can only leave a mark without a file, never the opposite.
      if (other) await this.#store.conflictToSnapshot(userId, noteId, new Date(id))
      const [next] = await this.#store.conflicts(userId, noteId)
      const text =
        keep === 'other' ? other! : keep === 'both' ? joinTexts(current, other!) : current
      return this.#put(
        userId,
        noteId,
        { content: { title: text.title, body: text.body, baseHash } },
        { keepCurrent: true, conflict: next?.toISOString() ?? null },
      )
    })
  }

  /** Deletes a note from the trash with its history and images. Nothing can bring it back. */
  deleteForever(
    userId: string,
    noteId: string,
    { trashedBefore }: { trashedBefore?: Date } = {},
  ): Promise<'ok' | 'not_in_trash'> {
    return this.#locked(userId, noteId, async () => {
      const current = await this.#store.read(userId, noteId)
      const notes = this.#users.get(userId)
      if (!current && !notes?.has(noteId)) return 'ok'
      if (current && (current.broken || !current.trashedAt)) return 'not_in_trash'
      if (current && trashedBefore && new Date(current.trashedAt!) >= trashedBefore) {
        return 'not_in_trash'
      }
      this.#deleted.add(userId, noteId)
      await this.#store.delete(userId, noteId)
      notes?.delete(noteId)
      this.#recentEdits.delete(`${userId}/${noteId}`)
      this.#seq += 1
      let deleted = this.#recentlyDeleted.get(userId)
      if (!deleted) this.#recentlyDeleted.set(userId, (deleted = new Map()))
      deleted.set(noteId, this.#seq)
      this.changes.notify(userId)
      // Another note may show the same image after its text was copied.
      const images = await this.#attachments.list(userId, noteId)
      for (const ref of await this.unreferenced(userId, images)) {
        await this.#attachments.delete(userId, ref)
      }
      return 'ok'
    })
  }

  /** Notes that have been in the trash since before the given time. */
  trashedBefore(userId: string, limit: Date): string[] {
    return [...(this.#users.get(userId)?.values() ?? [])]
      .filter(({ note }) => note.trashedAt && new Date(note.trashedAt) < limit)
      .map(({ note }) => note.id)
  }

  /** Images that no note, no older version and no version in a conflict mentions. */
  async unreferenced(userId: string, refs: AttachmentRef[]): Promise<AttachmentRef[]> {
    const left = new Map(refs.map((ref) => [`${ref.noteId}/${ref.file}`, ref]))
    const look = (text: string) => {
      for (const { noteId, file } of findAttachments(text)) left.delete(`${noteId}/${file}`)
    }
    for (const { note } of this.#users.get(userId)?.values() ?? []) look(note.body)
    if (left.size > 0) {
      for await (const text of this.#store.historyTexts(userId)) look(text)
      // A note may have changed while the history was being read.
      for (const { note } of this.#users.get(userId)?.values() ?? []) look(note.body)
    }
    return [...left.values()]
  }

  /** Stops all writes of a user, so that the files can be moved away, and forgets the notes. */
  async removeUser(userId: string, moveFiles: () => void): Promise<void> {
    this.#removedUsers.add(userId)
    try {
      const writes = [...this.#locks].filter(([key]) => key.startsWith(`${userId}/`))
      await Promise.allSettled(writes.map(([, write]) => write))
      moveFiles()
    } catch (error) {
      this.#removedUsers.delete(userId)
      throw error
    }
    this.#users.delete(userId)
    this.#recentlyDeleted.delete(userId)
    for (const key of this.#recentEdits.keys()) {
      if (key.startsWith(`${userId}/`)) this.#recentEdits.delete(key)
    }
  }

  /** Waits for writes in progress, so that shutdown never cuts one off. */
  async idle(): Promise<void> {
    await Promise.allSettled([...this.#locks.values()])
  }

  async #put(
    userId: string,
    noteId: string,
    request: PutNoteRequest,
    { keepCurrent = false, conflict }: PutOptions = {},
  ): Promise<PutResult> {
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

    let title = content ? normalizeTitle(content.title) : (current?.title ?? '')
    let body = content ? normalizeBody(content.body) : (current?.body ?? '')
    let other: Text | null = null
    let merged = false
    // Equal content is fine whatever the base was: it is usually a retry after a lost response.
    const isEqual = current && contentHash(title, body) === current.hash
    if (current && content && !isEqual && content.baseHash !== current.hash) {
      if (content.base === undefined) return { status: 'conflict', note: toNote(current) }
      const base = content.base && {
        title: normalizeTitle(content.base.title),
        body: normalizeBody(content.base.body),
      }
      const result = mergeTexts(base, current, { title, body })
      ;({ title, other } = result)
      body = normalizeBody(result.body)
      merged = true
    }
    const hash = contentHash(title, body)
    const contentChanged = !current || hash !== current.hash
    const newConflict = other && (await this.#keepOther(userId, current!, other, now))

    const next: StoredNote = {
      id: noteId,
      color: 'default',
      labels: [],
      pinned: false,
      pinOrder: null,
      archived: false,
      created: request.created ?? now.toISOString(),
      extra: {},
      broken: false,
      ...current,
      // Conflicts are decided from the oldest one.
      conflict: conflict !== undefined ? conflict : (current?.conflict ?? newConflict),
      // An edit wins over a deletion made elsewhere.
      trashedAt: contentChanged || newConflict ? null : (current?.trashedAt ?? null),
      ...meta,
      title,
      body,
      hash,
      updated: contentChanged ? earlier(request.updated, now) : current.updated,
      revision: Math.max(current?.revision ?? 0, request.revision ?? 0) + 1,
    }
    const metaChanged =
      current !== null &&
      (
        ['color', 'labels', 'pinned', 'pinOrder', 'archived', 'trashedAt', 'conflict'] as const
      ).some((key) => JSON.stringify(next[key]) !== JSON.stringify(current[key]))
    if (current && !contentChanged && !metaChanged) {
      if (!known) this.#remember(userId, current)
      return { status: 'ok', note: toNote(current) }
    }

    // The previous text must be safe in history before it gets overwritten.
    if (current && contentChanged) {
      await this.#snapshot(userId, noteId, now, editedByHand || keepCurrent || merged)
    }
    await this.#store.write(userId, next)
    this.#remember(userId, next)
    if (!current) {
      this.#deleted.remove(userId, noteId)
      this.#recentlyDeleted.get(userId)?.delete(noteId)
    }
    return { status: 'ok', note: toNote(next) }
  }

  /** Stores a text that could not be merged. Returns its id. */
  async #keepOther(userId: string, current: StoredNote, text: Text, now: Date): Promise<string> {
    const [title, body] = [normalizeTitle(text.title), normalizeBody(text.body)]
    const hash = contentHash(title, body)
    const waiting = await this.#store.conflicts(userId, current.id)
    for (const time of waiting) {
      // The same edit again, the answer to the first one got lost.
      const stored = await this.#store.readConflict(userId, current.id, time)
      if (stored?.hash === hash) return time.toISOString()
    }
    const last = waiting.at(-1)
    const time = new Date(Math.max(now.getTime(), (last?.getTime() ?? 0) + 1))
    const updated = now.toISOString()
    const note = { ...current, title, body, hash, updated, trashedAt: null, conflict: null }
    await this.#store.writeConflict(userId, note, time)
    return time.toISOString()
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
    this.changes.notify(userId)
  }

  /** Runs changes of one note one after another. */
  #locked<T>(userId: string, noteId: string, change: () => Promise<T>): Promise<T> {
    const key = `${userId}/${noteId}`
    const task = async () => {
      if (this.#removedUsers.has(userId)) throw new Error('The account was deleted')
      return change()
    }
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
