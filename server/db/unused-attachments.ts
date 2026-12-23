import type { AttachmentRef } from '../../shared/attachments.ts'
import type { AppDb } from './app-db.ts'

/** Remembers since when an image is not used anywhere. */
export class UnusedAttachments {
  readonly #db: AppDb

  constructor(db: AppDb) {
    this.#db = db
  }

  /** Stores what is unused right now and returns images that have been so since before `limit`. */
  update(userId: string, unused: AttachmentRef[], now: number, limit: number): AttachmentRef[] {
    const key = (ref: AttachmentRef) => `${ref.noteId}/${ref.file}`
    const current = new Set(unused.map(key))
    return this.#db.transaction(() => {
      const known = this.#db
        .prepare<[string], AttachmentRef & { since: number }>(
          'SELECT note_id AS noteId, file, since FROM unused_attachments WHERE user_id = ?',
        )
        .all(userId)
      for (const ref of known) if (!current.has(key(ref))) this.remove(userId, ref)
      const insert = this.#db.prepare(
        'INSERT OR IGNORE INTO unused_attachments VALUES (?, ?, ?, ?)',
      )
      for (const ref of unused) insert.run(userId, ref.noteId, ref.file, now)
      return known
        .filter((ref) => current.has(key(ref)) && ref.since < limit)
        .map(({ noteId, file }) => ({ noteId, file }))
    })()
  }

  remove(userId: string, { noteId, file }: AttachmentRef): void {
    this.#db
      .prepare('DELETE FROM unused_attachments WHERE user_id = ? AND note_id = ? AND file = ?')
      .run(userId, noteId, file)
  }
}
