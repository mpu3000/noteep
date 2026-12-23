import type { AppDb } from './app-db.ts'

/**
 * Notes deleted for good. A client removes its copy only when a note is listed here, a note that is
 * merely missing on the server could mean a failed disk or an old backup.
 */
export class DeletedNotes {
  readonly #db: AppDb

  constructor(db: AppDb) {
    this.#db = db
  }

  list(userId: string): string[] {
    return this.#db
      .prepare<[string], { note_id: string }>('SELECT note_id FROM deleted_notes WHERE user_id = ?')
      .all(userId)
      .map((row) => row.note_id)
  }

  add(userId: string, noteId: string): void {
    this.#db
      .prepare('INSERT OR REPLACE INTO deleted_notes VALUES (?, ?, ?)')
      .run(userId, noteId, Date.now())
  }

  remove(userId: string, noteId: string): void {
    this.#db
      .prepare('DELETE FROM deleted_notes WHERE user_id = ? AND note_id = ?')
      .run(userId, noteId)
  }
}
