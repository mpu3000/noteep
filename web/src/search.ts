import type { Note } from '../../shared/types.ts'

/**
 * Without accents and letter case, so that "zitra" finds "Zítra". Marks of bold and italic text
 * are left out of notes and of the query alike.
 */
const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\p{M}\\*_]/gu, '')

const IMAGE = /^[ \t]*!\[[^\]\n]*\]\([^)\n]*\)[ \t]*$/gm
const LIST_MARK = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ x]\][ \t])?/gim

/** Preparing all notes on every key press would be slow. An edited note is a new object. */
const cache = new WeakMap<Note, string>()

const searchText = (note: Note): string => {
  let text = cache.get(note)
  if (text === undefined) {
    text = fold(`${note.title}\n${note.body.replace(IMAGE, '').replace(LIST_MARK, '')}`)
    cache.set(note, text)
  }
  return text
}

/** Keeps notes that contain every word of the query, in the title or in the text. */
export const search = (notes: Note[], query: string): Note[] => {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return notes
  return notes.filter((note) => words.every((word) => searchText(note).includes(word)))
}
