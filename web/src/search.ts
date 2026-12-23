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

/** The query as it is compared with notes. Empty when there is nothing to look for. */
export const searchWords = (query: string): string[] => fold(query).split(/\s+/).filter(Boolean)

/** Keeps notes that contain every word of the query, in the title or in the text. */
export const search = (notes: Note[], query: string): Note[] => {
  const words = searchWords(query)
  if (words.length === 0) return notes
  return notes.filter((note) => words.every((word) => searchText(note).includes(word)))
}

/** Places where any of the words is, in order and without overlaps. */
export const findMatches = (text: string, words: string[]): [start: number, end: number][] => {
  if (words.length === 0) return []
  let folded = ''
  /** Place in the original text for each character of the folded one. */
  const places: number[] = []
  let at = 0
  for (const char of text) {
    const part = fold(char)
    folded += part
    for (let i = 0; i < part.length; i++) places.push(at)
    at += char.length
  }
  places.push(text.length)

  const found: [number, number][] = []
  for (const word of words) {
    for (let i = folded.indexOf(word); i >= 0; i = folded.indexOf(word, i + word.length)) {
      found.push([places[i]!, places[i + word.length]!])
    }
  }
  found.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const [start, end] of found) {
    const last = merged.at(-1)
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else merged.push([start, end])
  }
  return merged
}

export interface Part {
  text: string
  found: boolean
}

/** Splits pieces of one text by what was found. A match may continue from one piece to another. */
export const splitByMatches = (pieces: string[], words: string[]): Part[][] => {
  const matches = findMatches(pieces.join(''), words)
  let offset = 0
  return pieces.map((piece) => {
    const parts: Part[] = []
    let at = 0
    const add = (to: number, found: boolean) => {
      if (to > at) parts.push({ text: piece.slice(at, to), found })
      at = Math.max(at, to)
    }
    for (const [start, end] of matches) {
      add(Math.min(start - offset, piece.length), false)
      add(Math.min(end - offset, piece.length), true)
    }
    add(piece.length, false)
    offset += piece.length
    return parts
  })
}

const CONTEXT = 100

/** Where a preview of the given length should start, so that something found in the text is seen. */
export const previewStart = (title: string, text: string, preview: string, words: string[]) => {
  const has = (where: string, word: string) => findMatches(where, [word]).length > 0
  const hidden = words.find((word) => !has(title, word) && !has(preview, word))
  const place = hidden && findMatches(text, [hidden])[0]?.[0]
  if (!place) return 0
  const line = text.lastIndexOf('\n', place - 1) + 1
  if (place - line <= CONTEXT) return line
  return text.indexOf(' ', place - CONTEXT) + 1
}
