import type { Note, NoteMeta } from '../../shared/types.ts'
import { t, type TextKey } from './i18n.ts'
import { session } from './session.svelte.ts'
import type { NotesStore } from './store/notes.svelte.ts'

const TEXTS = {
  archive: 'noticeArchived',
  unarchive: 'noticeUnarchived',
  delete: 'noticeTrashed',
  restore: 'noticeRestored',
} as const satisfies Record<string, TextKey>

export type Move = keyof typeof TEXTS

const change = (move: Move): Partial<NoteMeta> => {
  if (move === 'archive') return { archived: true, pinned: false }
  if (move === 'unarchive') return { archived: false }
  return { trashedAt: move === 'delete' ? new Date().toISOString() : null }
}

/** Moves notes elsewhere and offers a way back, because they disappear from where they are shown. */
export const moveNotes = (
  notes: NotesStore,
  list: Note[],
  move: Move,
  more: Partial<NoteMeta> = {},
) => {
  const before = list.map(({ id, pinned, pinOrder, archived, trashedAt }) => ({
    id,
    meta: { pinned, pinOrder, archived, trashedAt },
  }))
  const meta = { ...change(move), ...more }
  for (const { id } of list) notes.update(id, meta)
  const text = list.length === 1 ? t(TEXTS[move]) : t(`${TEXTS[move]}Many`, { count: list.length })
  session.notify(text, {
    label: t('undo'),
    run: () => {
      for (const { id, meta } of before) notes.update(id, meta)
    },
  })
}
