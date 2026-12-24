import { createHash } from 'node:crypto'
import { Document, isCollection, parseDocument } from 'yaml'
import { normalizeBody, normalizeTitle } from '../../shared/normalize.ts'
import { COLORS, type Color, type Note } from '../../shared/types.ts'

/** Note as stored in a file. `extra` keeps frontmatter fields the app does not know. */
export interface StoredNote extends Note {
  extra: Record<string, unknown>
}

export const contentHash = (title: string, body: string): string =>
  createHash('sha256')
    .update(JSON.stringify([title, body]))
    .digest('hex')
    .slice(0, 32)

const KNOWN = new Set([
  'id',
  'title',
  'color',
  'labels',
  'pinned',
  'pin_order',
  'archived',
  'trashed_at',
  'created',
  'updated',
  'revision',
  'conflict',
])

export const serializeNote = (note: StoredNote): string => {
  const document = new Document({
    id: note.id,
    title: note.title,
    color: note.color,
    labels: note.labels,
    pinned: note.pinned,
    ...(note.pinOrder !== null && { pin_order: note.pinOrder }),
    archived: note.archived,
    trashed_at: note.trashedAt,
    created: note.created,
    updated: note.updated,
    revision: note.revision,
    ...(note.conflict !== null && { conflict: note.conflict }),
    ...note.extra,
  })
  const labels = document.get('labels')
  if (isCollection(labels)) labels.flow = true
  const frontmatter = document.toString({ lineWidth: 0, flowCollectionPadding: false })
  return `---\n${frontmatter}---\n\n${note.body}\n`
}

const text = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : ''

const date = (value: unknown): string | null => {
  const time = typeof value === 'string' ? Date.parse(value) : NaN
  return Number.isNaN(time) ? null : new Date(time).toISOString()
}

export const cleanLabels = (labels: unknown[]): string[] => [
  ...new Set(labels.map((label) => normalizeTitle(text(label))).filter(Boolean)),
]

/**
 * Reads a note file. Never throws: a file with damaged frontmatter comes back as `broken` with its
 * raw text, so it can be shown to the user instead of silently disappearing.
 */
export const parseNote = (id: string, source: string, modified: Date): StoredNote => {
  const raw = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const fallbackDate = modified.toISOString()
  const broken = (): StoredNote => ({
    id,
    title: '',
    body: raw,
    color: 'default',
    labels: [],
    pinned: false,
    pinOrder: null,
    archived: false,
    trashedAt: null,
    created: fallbackDate,
    updated: fallbackDate,
    revision: 0,
    hash: contentHash('', raw),
    conflict: null,
    broken: true,
    extra: {},
  })

  const match = /^---\n([\s\S]*?\n)?---[ \t]*(?:\n|$)/.exec(raw)
  if (!match) return broken()

  let data: Record<string, unknown>
  try {
    const document = parseDocument(match[1] ?? '')
    if (document.errors.length > 0) return broken()
    const value: unknown = document.toJS({ maxAliasCount: 10 })
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return broken()
    data = value as Record<string, unknown>
  } catch {
    return broken()
  }

  const title = normalizeTitle(text(data.title))
  const body = normalizeBody(raw.slice(match[0].length))
  const created = date(data.created) ?? fallbackDate
  // A trashed note with an unreadable date must stay in the trash, not reappear.
  const trashed = data.trashed_at !== null && data.trashed_at !== undefined
  return {
    id,
    title,
    body,
    color: COLORS.includes(data.color as Color) ? (data.color as Color) : 'default',
    labels: Array.isArray(data.labels) ? cleanLabels(data.labels) : [],
    pinned: data.pinned === true,
    pinOrder: Number.isSafeInteger(data.pin_order) ? (data.pin_order as number) : null,
    archived: data.archived === true,
    trashedAt: trashed ? (date(data.trashed_at) ?? fallbackDate) : null,
    created,
    updated: date(data.updated) ?? created,
    revision: Number.isSafeInteger(data.revision) ? Math.max(0, data.revision as number) : 0,
    hash: contentHash(title, body),
    conflict: date(data.conflict),
    broken: false,
    extra: Object.fromEntries(Object.entries(data).filter(([key]) => !KNOWN.has(key))),
  }
}

export const toNote = ({ extra: _, ...note }: StoredNote): Note => note
