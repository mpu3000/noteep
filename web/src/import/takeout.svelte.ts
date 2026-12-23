import {
  BlobReader,
  BlobWriter,
  configure,
  TextWriter,
  ZipReader,
  type FileEntry,
} from '@zip.js/zip.js/lib/zip-core-native.js'
import type { AttachmentRef } from '../../../shared/attachments.ts'
import { api, ApiError, errorText } from '../api.ts'
import { t } from '../i18n.ts'
import { cleanLabel } from '../labels.ts'
import { limit } from '../store/limit.ts'
import type { NotesStore } from '../store/notes.svelte.ts'
import { bodyOf, parseKeepNote, titleOf, type KeepNote } from './keep.ts'
import { stableId } from './stable-id.ts'

// Workers would need an exception in the Content-Security-Policy.
configure({ useWebWorkers: false })

const PARALLEL_NOTES = 4
const RETRY_MS = [1000, 3000, 10_000, 20_000]
/** A complete Takeout has large JSON files from other services. */
const MAX_JSON_BYTES = 10_000_000
/** After so many other files, a folder is not the one with notes. */
const FOLDER_SAMPLE = 5

export class ImportError extends Error {}

interface Source {
  id: string
  note: KeepNote
  images: { ref: AttachmentRef; file: FileEntry; name: string }[]
}

export interface Problem {
  title: string
  text: string
}

const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
const withoutExtension = (path: string) => path.replace(/\.[^./]*$/, '')

const readEntries = async (files: File[]): Promise<FileEntry[]> => {
  const entries: FileEntry[] = []
  for (const file of files) {
    try {
      const found = await new ZipReader(new BlobReader(file)).getEntries()
      entries.push(...found.filter((entry) => !entry.directory))
    } catch {
      throw new ImportError(t('importNotZip', { name: file.name }))
    }
  }
  return entries
}

/** Reads ZIP files in the browser, so their size does not matter and the server never opens them. */
export class TakeoutImport {
  readonly #store: NotesStore
  readonly #sources: Source[]
  readonly #missing: Problem[]
  #stopped = false

  readonly inTrash: number
  readonly alreadyHere: number
  readonly images: number
  readonly total: number

  phase = $state<'ready' | 'running' | 'finished'>('ready')
  done = $state(0)
  imported = $state(0)
  problems = $state.raw<Problem[]>([])
  /** Why it ended early. */
  error = $state('')

  private constructor(
    store: NotesStore,
    sources: Source[],
    counts: { inTrash: number; alreadyHere: number; missing: Problem[] },
  ) {
    this.#store = store
    this.#sources = sources
    this.#missing = counts.missing
    this.inTrash = counts.inTrash
    this.alreadyHere = counts.alreadyHere
    this.images = sources.reduce((sum, { images }) => sum + images.length, 0)
    this.total = sources.length
  }

  /** `files` can be parts of one export. An image may be in a different part than its note. */
  static async open(files: File[], store: NotesStore): Promise<TakeoutImport> {
    const entries = await readEntries(files)
    const byPath = new Map<string, FileEntry>()
    for (const entry of entries) {
      byPath.set(entry.filename, entry)
      // Notes often ask for a .jpeg that is stored as .jpg.
      const stem = withoutExtension(entry.filename)
      if (!entry.filename.endsWith('.json') && !byPath.has(stem)) byPath.set(stem, entry)
    }

    // Without the current list, notes that are already here would not be recognized.
    await store.sync()
    const sources = new Map<string, Source>()
    const missing: Problem[] = []
    const others = new Map<string, number>()
    const foldersWithNotes = new Set<string>()
    let inTrash = 0
    const here = new Set<string>()
    for (const entry of entries) {
      if (!entry.filename.endsWith('.json') || entry.uncompressedSize > MAX_JSON_BYTES) continue
      const folder = folderOf(entry.filename)
      const misses = others.get(folder) ?? 0
      if (misses >= FOLDER_SAMPLE && !foldersWithNotes.has(folder)) continue
      let source: string
      try {
        source = await entry.getData(new TextWriter())
      } catch {
        missing.push({ title: entry.filename, text: t('importDamaged') })
        continue
      }
      const note = parseKeepNote(source)
      if (!note) {
        others.set(folder, misses + 1)
        continue
      }
      foldersWithNotes.add(folder)
      if (note.trashed) {
        inTrash += 1
        continue
      }
      const id = stableId(note.created, source)
      if (store.get(id)) {
        here.add(id)
        continue
      }
      if (sources.has(id)) continue
      const images: Source['images'] = []
      note.attachments.forEach(({ name, isImage }, index) => {
        const path = folder + name
        const file = byPath.get(path) ?? byPath.get(withoutExtension(path))
        if (isImage && file) {
          const image = `${stableId(note.created, `${source}\n${index}`)}.webp`
          images.push({ ref: { noteId: id, file: image }, file, name })
        } else {
          const text = t(isImage ? 'importMissingFile' : 'importUnsupportedFile', { name })
          missing.push({ title: titleOf(note) || t('emptyNoteTitle'), text })
        }
      })
      sources.set(id, { id, note, images })
    }
    if (foldersWithNotes.size === 0) throw new ImportError(t('importNoNotes'))
    const counts = { inTrash, alreadyHere: here.size, missing }
    return new TakeoutImport(store, [...sources.values()], counts)
  }

  /** Never throws. Whatever is missing can be added by running the same import again. */
  async run(): Promise<void> {
    this.phase = 'running'
    this.problems = this.#missing
    // Warns before the page is closed and before signing out.
    this.#store.uploads += 1
    const slot = limit(PARALLEL_NOTES)
    try {
      await Promise.all(
        this.#sources.map((source) =>
          slot(async () => {
            if (this.#stopped) return
            try {
              await this.#importNote(source)
              this.done += 1
            } catch (error) {
              this.stop()
              this.error = error instanceof ImportError ? error.message : errorText(error)
              if (error instanceof ApiError && error.code === 'unauthorized') throw error
            }
          }),
        ),
      )
    } finally {
      this.#store.uploads -= 1
      this.phase = 'finished'
      await this.#store.sync()
    }
  }

  stop() {
    this.#stopped = true
  }

  get stopped() {
    return this.#stopped
  }

  #report(note: KeepNote, text: string) {
    this.problems = [...this.problems, { title: titleOf(note) || t('emptyNoteTitle'), text }]
  }

  async #importNote({ id, note, images }: Source) {
    const refs: AttachmentRef[] = []
    for (const { ref, file, name } of images) {
      let data: Blob
      try {
        data = await file.getData(new BlobWriter())
      } catch {
        this.#report(note, t('importMissingFile', { name }))
        continue
      }
      const refused = await this.#send(() => api.uploadImage(ref, data))
      if (refused) this.#report(note, t('importUnsupportedFile', { name }))
      else refs.push(ref)
      if (this.#stopped) return
    }
    const title = titleOf(note)
    const body = bodyOf(note, refs)
    if (!title && !body) return
    const labels: string[] = []
    for (const label of note.labels) {
      const clean = cleanLabel(label, [...this.#store.labels, ...this.#labels])
      this.#labels.add(clean)
      if (clean && !labels.includes(clean)) labels.push(clean)
    }
    const { color, pinned, archived, created, updated } = note
    const refused = await this.#send(() =>
      api.putNote(id, {
        content: { title, body, baseHash: null },
        meta: { color, pinned, archived, labels },
        created: new Date(created).toISOString(),
        updated: new Date(updated).toISOString(),
      }),
    )
    // A conflict means that the note is already here and was edited since.
    if (!refused) this.imported += 1
    else if (refused.code !== 'conflict') this.#report(note, errorText(refused))
  }

  readonly #labels = new Set<string>()

  /** Tries again after an outage. Returns the error when the server refuses the data for good. */
  async #send(request: () => Promise<unknown>): Promise<ApiError | null> {
    for (let attempt = 0; ; attempt++) {
      try {
        await request()
        return null
      } catch (error) {
        if (!(error instanceof ApiError)) throw error
        const temporary = error.code === 'network' || error.code === 'server_error'
        if (!temporary && error.code !== 'unauthorized') return error
        const delay = RETRY_MS[attempt]
        if (!temporary || delay === undefined || this.#stopped) throw error
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
    }
  }
}
