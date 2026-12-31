import { Hono } from 'hono'
import { Readable } from 'node:stream'
import { ZipFile } from 'yazl'
import { attachmentPath, findAttachments, type AttachmentRef } from '../shared/attachments.ts'
import type { AttachmentStore } from './attachments/store.ts'
import type { AppEnv } from './http/context.ts'
import { log } from './log.ts'
import { serializeNote, type StoredNote } from './notes/format.ts'
import type { NoteService } from './notes/service.ts'

const MAX_NAME_LENGTH = 60
/** Where to look for the first line. The search takes too long in long texts without any words. */
const MAX_SEARCHED = 10_000
const MAX_SEARCHED_LINE = 1000

/** The title, or the first line of the text, in a form every file system accepts. */
export const fileNameOf = ({ title, body, broken }: StoredNote): string => {
  const lines = broken ? [] : body.slice(0, MAX_SEARCHED).split('\n')
  const firstLine = lines
    .map((line) => line.slice(0, MAX_SEARCHED_LINE))
    .map((line) => line.replace(/!\[[^\]]*\]\([^)]*\)|^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s*)?/g, ''))
    .map((line) => line.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*\\]/g, ''))
    .find((line) => /[\p{L}\p{N}]/u.test(line))
  const name = (title || firstLine || '')
    .replace(/[\p{Cc}\p{Cs}\\/:*?"<>|]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[ .]+/, '')
  const short = Array.from(name)
    .slice(0, MAX_NAME_LENGTH)
    .join('')
    .replace(/[ .]+$/, '')
  // Windows does not allow these names, whatever the extension.
  if (/^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(short)) return `${short}_`
  return short || 'Untitled'
}

const toUnique = () => {
  const used = new Set<string>()
  return (name: string) => {
    let unique = name
    for (let i = 2; used.has(unique.toLowerCase()); i++) unique = `${name} (${i})`
    used.add(unique.toLowerCase())
    return unique
  }
}

/** Notes with their images. Everything is read only when its turn comes. */
const createZip = (
  userId: string,
  notes: StoredNote[],
  attachments: AttachmentStore,
  existing: AttachmentRef[],
) => {
  const zip = new ZipFile()
  const output = zip.outputStream as Readable
  const stop = (error: unknown) => {
    // A cut off download is better than a ZIP that only looks complete.
    if (!output.destroyed) log.error('Export failed', error)
    output.destroy()
  }
  zip.on('error', stop)
  output.on('error', () => {})

  const unique = toUnique()
  const stored = new Set(existing.map(attachmentPath))
  const images = new Map<string, AttachmentRef>()
  for (const note of notes) {
    const text = note.broken ? note.body : serializeNote(note)
    zip.addReadStreamLazy(
      `notes/${unique(fileNameOf(note))}.md`,
      { mtime: new Date(note.updated) },
      (send) => send(null, Readable.from(Buffer.from(text))),
    )
    for (const ref of findAttachments(note.body)) {
      if (stored.has(attachmentPath(ref))) images.set(attachmentPath(ref), ref)
    }
  }
  for (const ref of images.values()) {
    zip.addReadStreamLazy(`attachments/${ref.noteId}/${ref.file}`, { compress: false }, (send) => {
      attachments.read(userId, ref, false).then((data) => {
        if (data) send(null, Readable.from(data))
        else stop(new Error('An image disappeared during the export'))
      }, stop)
    })
  }
  zip.end()
  return output
}

/** Mounted behind `requireUser`. */
export const exportRoutes = (notes: NoteService, attachments: AttachmentStore) => {
  const app = new Hono<AppEnv>()

  app.get('/export', async (c) => {
    const { id } = c.get('user')
    const kept = notes.list(id).filter((note) => !note.trashedAt)
    const zip = createZip(id, kept, attachments, await attachments.list(id))
    const day = new Date().toISOString().slice(0, 10)
    c.header('Content-Type', 'application/zip')
    c.header('Content-Disposition', `attachment; filename="noteep-${day}.zip"`)
    return c.body(Readable.toWeb(zip) as ReadableStream)
  })

  return app
}
