import {
  BlobReader,
  BlobWriter,
  configure,
  TextWriter,
  ZipReader,
  type FileEntry,
} from '@zip.js/zip.js/lib/zip-core-native.js'
import { attachmentPath, type AttachmentRef } from '../../../shared/attachments.ts'
import { normalizeBody } from '../../../shared/normalize.ts'
import type { Note } from '../../../shared/types.ts'
import { ApiError, errorText } from '../api.ts'
import { t } from '../i18n.ts'
import { cleanLabel } from '../labels.ts'
import { limit } from '../../../shared/limit.ts'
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
  /** Imported before without some of its images and not edited since. */
  existing?: Note
}

export interface Problem {
  title: string
  text: string
}

const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
const withoutExtension = (path: string) => path.replace(/\.[^./]*$/, '')
/** The same file can be written in different ways in a note and in the ZIP. */
const pathKey = (path: string) => path.replaceAll('\\', '/').normalize().toLowerCase()

/** Finds files by what a note says about them. */
const fileIndex = (entries: FileEntry[]) => {
  const files = new Map(entries.map((entry) => [pathKey(entry.filename), entry]))
  const add = (map: Map<string, FileEntry[]>, key: string, entry: FileEntry) =>
    map.set(key, [...(map.get(key) ?? []), entry])
  const byStem = new Map<string, FileEntry[]>()
  const byName = new Map<string, FileEntry[]>()
  const byNameStem = new Map<string, FileEntry[]>()
  for (const [path, entry] of files) {
    if (path.endsWith('.json')) continue
    const name = path.slice(folderOf(path).length)
    add(byStem, withoutExtension(path), entry)
    add(byName, name, entry)
    add(byNameStem, withoutExtension(name), entry)
  }
  /** Two files of the same name could be different pictures. */
  const only = (found: FileEntry[] | undefined) => (found?.length === 1 ? found[0] : undefined)
  return (folder: string, name: string): FileEntry | undefined => {
    const path = pathKey(folder + name)
    const base = path.slice(folderOf(path).length)
    // Notes often ask for a .jpeg that is stored as .jpg.
    return (
      files.get(path) ??
      byStem.get(withoutExtension(path))?.[0] ??
      only(byName.get(base)) ??
      only(byNameStem.get(withoutExtension(base)))
    )
  }
}

/** What to call a note in the report. Many notes have no title. */
const nameOf = (note: KeepNote): string => {
  const text = note.text.trim() || note.list.map((item) => item.text.trim()).find(Boolean) || ''
  const line = text.split('\n')[0]!
  return titleOf(note) || (line.length > 60 ? `${line.slice(0, 60)}…` : line) || t('emptyNoteTitle')
}

/** Whether the note is exactly as an import without some images left it. */
const lacksImages = (existing: Note, note: KeepNote, images: AttachmentRef[]): boolean => {
  if (existing.broken || existing.trashedAt) return false
  if (Date.parse(existing.updated) !== note.updated || existing.title !== titleOf(note))
    return false
  const present = images.filter((ref) => existing.body.includes(attachmentPath(ref)))
  return present.length < images.length && existing.body === normalizeBody(bodyOf(note, present))
}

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
  readonly incomplete: number
  readonly total: number

  phase = $state<'ready' | 'running' | 'finished'>('ready')
  done = $state(0)
  imported = $state(0)
  completed = $state(0)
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
    this.incomplete = sources.filter(({ existing }) => existing).length
  }

  /** `files` can be parts of one export. An image may be in a different part than its note. */
  static async open(files: File[], store: NotesStore): Promise<TakeoutImport> {
    const entries = await readEntries(files)
    const findFile = fileIndex(entries)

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
      const folder = folderOf(pathKey(entry.filename))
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
      if (sources.has(id) || here.has(id)) continue
      const images: Source['images'] = []
      const problems: Problem[] = []
      note.attachments.forEach(({ name, isImage }, index) => {
        const file = isImage ? findFile(folder, name) : undefined
        if (file) {
          const image = `${stableId(note.created, `${source}\n${index}`)}.webp`
          images.push({ ref: { noteId: id, file: image }, file, name })
        } else {
          const text = t(isImage ? 'importMissingFile' : 'importNotImage', { name })
          problems.push({ title: nameOf(note), text })
        }
      })
      const existing = store.get(id)
      if (
        existing &&
        !lacksImages(
          existing,
          note,
          images.map(({ ref }) => ref),
        )
      ) {
        here.add(id)
        continue
      }
      missing.push(...problems)
      sources.set(id, { id, note, images, ...(existing && { existing }) })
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
    this.problems = [...this.problems, { title: nameOf(note), text }]
  }

  async #importNote({ id, note, images, existing }: Source) {
    const refs: AttachmentRef[] = []
    for (const { ref, file, name } of images) {
      let data: Blob
      try {
        data = await file.getData(new BlobWriter())
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        this.#report(note, t('importUnreadableFile', { name, reason }))
        continue
      }
      const refused = await this.#send(() => this.#store.api.uploadImage(ref, data))
      if (refused) this.#report(note, t('importUnsupportedFile', { name }))
      else refs.push(ref)
      if (this.#stopped) return
    }
    const title = titleOf(note)
    const body = bodyOf(note, refs)
    if (!title && !body) return
    if (existing) {
      // The images may have failed again.
      if (normalizeBody(body) === existing.body) return
      const { updated, hash } = existing
      const content = { title, body, baseHash: hash }
      // An edit made meanwhile stays, the server refuses this one as a conflict.
      if (!(await this.#send(() => this.#store.api.putNote(id, { content, updated }))))
        this.completed += 1
      return
    }
    const labels: string[] = []
    for (const label of note.labels) {
      const clean = cleanLabel(label, [...this.#store.labels, ...this.#labels])
      this.#labels.add(clean)
      if (clean && !labels.includes(clean)) labels.push(clean)
    }
    const { color, pinned, archived, created, updated } = note
    const refused = await this.#send(() =>
      this.#store.api.putNote(id, {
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
