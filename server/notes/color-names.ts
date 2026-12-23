import type { Color, ColorNames } from '../../shared/types.ts'
import type { AppDb } from '../db/app-db.ts'

/** Names that users gave to colors. They belong to the user, not to any note. */
export class ColorNameStore {
  readonly #db: AppDb

  constructor(db: AppDb) {
    this.#db = db
  }

  get(userId: string): ColorNames {
    const rows = this.#db
      .prepare<[string], { color: Color; name: string }>(
        'SELECT color, name FROM color_names WHERE user_id = ?',
      )
      .all(userId)
    return Object.fromEntries(rows.map(({ color, name }) => [color, name]))
  }

  /** An empty name brings back the usual one. */
  set(userId: string, color: Color, name: string): void {
    if (name) {
      this.#db
        .prepare('INSERT OR REPLACE INTO color_names (user_id, color, name) VALUES (?, ?, ?)')
        .run(userId, color, name)
    } else {
      this.#db.prepare('DELETE FROM color_names WHERE user_id = ? AND color = ?').run(userId, color)
    }
  }
}
