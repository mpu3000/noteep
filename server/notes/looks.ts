import type { Color, ColorNames, LabelIcon, Preferences } from '../../shared/types.ts'
import type { AppDb } from '../db/app-db.ts'

/** Names of colors, labels, their icons and preferences. They belong to the user, not to any note. */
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

  preferences(userId: string): Preferences {
    const row = this.#db
      .prepare<[string], { two_on_phone: number; swipe_deletes: number; accent: string | null }>(
        'SELECT two_on_phone, swipe_deletes, accent FROM users WHERE id = ?',
      )
      .get(userId)
    return {
      twoOnPhone: row?.two_on_phone === 1,
      swipeDeletes: row?.swipe_deletes === 1,
      accent: row?.accent ?? null,
    }
  }

  /** Changes only those that are given. */
  setPreferences(userId: string, change: Partial<Preferences>): void {
    const { twoOnPhone, swipeDeletes, accent } = { ...this.preferences(userId), ...change }
    this.#db
      .prepare('UPDATE users SET two_on_phone = ?, swipe_deletes = ?, accent = ? WHERE id = ?')
      .run(twoOnPhone ? 1 : 0, swipeDeletes ? 1 : 0, accent, userId)
  }

  /** Labels that exist even when no note has them. */
  keptLabels(userId: string): string[] {
    return this.#db
      .prepare<[string], string>('SELECT label FROM kept_labels WHERE user_id = ? ORDER BY label')
      .pluck()
      .all(userId)
  }

  keepLabel(userId: string, label: string, keep: boolean): void {
    const sql = keep
      ? 'INSERT OR IGNORE INTO kept_labels (user_id, label) VALUES (?, ?)'
      : 'DELETE FROM kept_labels WHERE user_id = ? AND label = ?'
    this.#db.prepare(sql).run(userId, label)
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
