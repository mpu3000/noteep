import type { Color, ColorNames, LabelIcon } from '../../shared/types.ts'
import type { AppDb } from '../db/app-db.ts'

/** Names of colors and icons of labels. They belong to the user, not to any note. */
export class LookStore {
  readonly #db: AppDb

  constructor(db: AppDb) {
    this.#db = db
  }

  colorNames(userId: string): ColorNames {
    const rows = this.#db
      .prepare('SELECT color, name FROM color_names WHERE user_id = ?')
      .all(userId) as { color: Color; name: string }[]
    return Object.fromEntries(rows.map(({ color, name }) => [color, name]))
  }

  /** An empty name brings back the usual one. */
  setColorName(userId: string, color: Color, name: string): void {
    if (name) {
      this.#db
        .prepare('INSERT OR REPLACE INTO color_names (user_id, color, name) VALUES (?, ?, ?)')
        .run(userId, color, name)
    } else {
      this.#db.prepare('DELETE FROM color_names WHERE user_id = ? AND color = ?').run(userId, color)
    }
  }

  labelIcons(userId: string): [string, LabelIcon][] {
    const rows = this.#db
      .prepare('SELECT label, icon FROM label_icons WHERE user_id = ? ORDER BY label')
      .all(userId) as { label: string; icon: LabelIcon }[]
    return rows.map(({ label, icon }) => [label, icon])
  }

  /** The usual icon is not stored. */
  setLabelIcon(userId: string, label: string, icon: LabelIcon): void {
    if (icon === 'label') {
      this.#db.prepare('DELETE FROM label_icons WHERE user_id = ? AND label = ?').run(userId, label)
    } else {
      this.#db
        .prepare('INSERT OR REPLACE INTO label_icons (user_id, label, icon) VALUES (?, ?, ?)')
        .run(userId, label, icon)
    }
  }
}
