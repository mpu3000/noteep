import { Dexie, type Table } from 'dexie'
import { attachmentUrl, type AttachmentRef } from '../../../shared/attachments.ts'
import type { ColorNames, LabelIcon, Note, Preferences } from '../../../shared/types.ts'

/** Some browsers never answer when their storage is damaged. */
const OPEN_TIMEOUT_MS = 3000

export interface Looks {
  colorNames: ColorNames
  labelIcons: [string, LabelIcon][]
  /** These are missing in a copy from an older version. */
  keptLabels?: string[]
  preferences?: Preferences
}

/** An image added without a connection, waiting to be sent. */
interface Upload extends AttachmentRef {
  id: string
  image: Blob
}

/** Width and height by the name of a file. The place for an image is ready before it loads. */
export type ImageSizes = Map<string, [number, number]>

interface Saved extends Looks {
  key: 'sync'
  cursor: string
}

const dbName = (userId: string) => `noteep-${userId}`
/** Read by the service worker, which looks for an image in all caches. */
const cacheName = (userId: string) => `noteep-images-${userId}`

const idOf = ({ noteId, file }: AttachmentRef) => `${noteId}/${file}`

/** Only a page with a service worker shows images without the server, and only over HTTPS. */
const hasImageCache = () => 'caches' in globalThis && !!navigator.serviceWorker?.controller

/** Some browsers have no IndexedDB in private windows or refuse to write when the disk is full. */
const attempt = async <T>(otherwise: T, run: () => PromiseLike<T>): Promise<T> => {
  try {
    return await run()
  } catch {
    return otherwise
  }
}

/** Everything a device keeps about a user, except for unsaved changes in `DraftStorage`. */
export const forgetLocalCopy = async (userId: string): Promise<void> => {
  await Promise.allSettled([
    attempt(undefined, () => Dexie.delete(dbName(userId))),
    'caches' in globalThis ? caches.delete(cacheName(userId)) : null,
  ])
}

/**
 * Notes as the server has confirmed them, in IndexedDB. The app starts from them without waiting for
 * the server. It is only a copy, so an error means a slower start, never lost data.
 */
export class LocalCopy {
  readonly #userId: string
  readonly #db: Dexie
  readonly #notes: Table<Note, string>
  readonly #state: Table<Saved, string>
  /** In the same table, so they are removed together. */
  readonly #sizes: Table<{ key: 'sizes'; imageSizes: ImageSizes }, string>
  readonly #uploads: Table<Upload, string>
  /** Thumbnails the server does not have. */
  readonly #missing = new Set<string>()

  constructor(userId: string) {
    this.#userId = userId
    this.#db = new Dexie(dbName(userId))
    this.#db.version(1).stores({ notes: 'id', state: 'key', uploads: 'id' })
    this.#notes = this.#db.table('notes')
    this.#state = this.#db.table('state')
    this.#sizes = this.#db.table('state')
    this.#uploads = this.#db.table('uploads')
  }

  /** Null when there is no complete copy. */
  async load(): Promise<({ notes: Note[]; imageSizes: ImageSizes } & Saved) | null> {
    const read = attempt(null, () =>
      this.#db.transaction('r', this.#notes, this.#state, async () => {
        const saved = await this.#state.get('sync')
        if (!saved) return null
        const sizes = await this.#sizes.get('sizes')
        const imageSizes = sizes?.imageSizes ?? new Map()
        return { ...saved, notes: await this.#notes.toArray(), imageSizes }
      }),
    )
    const timeout = new Promise<null>((resolve) => setTimeout(resolve, OPEN_TIMEOUT_MS, null))
    return Promise.race([read, timeout])
  }

  /** The notes and the cursor change together, so the next sync continues from the right place. */
  saveSync(
    change: {
      reset: boolean
      /** Notes that are not on the server, but have to stay here. */
      keep: Set<string>
      notes: Note[]
      deleted: string[]
      cursor: string
    } & Looks,
  ): Promise<void> {
    const { reset, keep, notes, deleted, ...state } = change
    return attempt(undefined, () =>
      this.#db.transaction('rw', this.#notes, this.#state, async () => {
        if (reset) await this.#notes.filter((note) => !keep.has(note.id)).delete()
        await this.#notes.bulkDelete(deleted)
        await this.#notes.bulkPut(notes)
        await this.#state.put({ key: 'sync', ...state })
      }),
    )
  }

  saveNote(note: Note): Promise<void> {
    return attempt(undefined, () =>
      this.#db.transaction('rw', this.#notes, async () => {
        // Another tab may have received a newer version.
        const stored = await this.#notes.get(note.id)
        if (!stored || stored.revision < note.revision) await this.#notes.put(note)
      }),
    )
  }

  async saveImageSizes(imageSizes: ImageSizes): Promise<void> {
    await attempt('', () => this.#sizes.put({ key: 'sizes', imageSizes }))
  }

  deleteNote(id: string): Promise<void> {
    return attempt(undefined, () => this.#notes.delete(id))
  }

  close() {
    this.#db.close()
  }

  /** Returns false when this browser cannot keep and show an image that the server does not have. */
  async addUpload(ref: AttachmentRef, image: File): Promise<boolean> {
    if (!hasImageCache()) return false
    try {
      // A file on the disk can change or disappear before it is sent.
      const copy = new Blob([await image.arrayBuffer()], { type: image.type })
      // Whatever the browser cannot read, the server has to judge.
      ;(await createImageBitmap(copy)).close()
      await this.#uploads.put({ id: idOf(ref), ...ref, image: copy })
      const cache = await caches.open(cacheName(this.#userId))
      const response = () => new Response(copy, { headers: { 'Content-Type': copy.type } })
      await cache.put(attachmentUrl(ref), response())
      await cache.put(attachmentUrl(ref, true), response())
      return true
    } catch {
      await this.#deleteUpload(ref)
      return false
    }
  }

  countUploads(): Promise<number> {
    return attempt(0, () => this.#uploads.count())
  }

  nextUpload(): Promise<Upload | undefined> {
    return attempt(undefined, () => this.#uploads.toCollection().first())
  }

  #deleteUpload(ref: AttachmentRef): Promise<void> {
    return attempt(undefined, () => this.#uploads.delete(idOf(ref)))
  }

  /** Images waiting to be sent stay, together with the unsaved texts that show them. */
  async removeNotes(): Promise<void> {
    await attempt(undefined, () =>
      this.#db.transaction('rw', this.#notes, this.#state, async () => {
        await this.#notes.clear()
        await this.#state.clear()
      }),
    )
    await attempt(new Set<string>(), () => this.#removeImages([]))
  }

  /** Removes all images except for these and those waiting to be sent. Returns what is stored. */
  async #removeImages(kept: AttachmentRef[]): Promise<Set<string>> {
    if (!('caches' in globalThis)) return new Set()
    const cache = await caches.open(cacheName(this.#userId))
    const ids = await attempt([], () => this.#uploads.toCollection().primaryKeys())
    const waiting = ids.map((id) => {
      const [noteId, file] = id.split('/')
      return { noteId: noteId!, file: file! }
    })
    const used = new Set(
      [...kept, ...waiting].flatMap((ref) => [attachmentUrl(ref), attachmentUrl(ref, true)]),
    )
    const stored = new Set<string>()
    for (const { url } of await cache.keys()) {
      const { pathname } = new URL(url)
      if (used.has(pathname)) stored.add(pathname)
      else await cache.delete(url)
    }
    return stored
  }

  /** The server has its own, smaller version of the image now. */
  async finishUpload(ref: AttachmentRef): Promise<void> {
    await this.#deleteUpload(ref)
    try {
      const cache = await caches.open(cacheName(this.#userId))
      for (const url of [attachmentUrl(ref), attachmentUrl(ref, true)]) {
        await cache.delete(url)
        await cache.add(url)
      }
    } catch {
      // The next sync downloads the thumbnail again.
    }
  }

  /** Downloads thumbnails for use without a connection and removes images that no note has. */
  async keepThumbnails(refs: AttachmentRef[]): Promise<void> {
    if (!hasImageCache()) return
    try {
      const cache = await caches.open(cacheName(this.#userId))
      const stored = await this.#removeImages(refs)
      for (const ref of refs) {
        const url = attachmentUrl(ref, true)
        if (stored.has(url) || this.#missing.has(url)) continue
        const response = await fetch(url)
        if (response.ok) await cache.put(url, response)
        else if (response.status === 404) this.#missing.add(url)
        else return
      }
    } catch {
      // Without a connection or space. The next sync continues.
    }
  }

  /** Keeps full images of a note that was opened. */
  async keepImages(refs: AttachmentRef[]): Promise<void> {
    if (!hasImageCache()) return
    try {
      const cache = await caches.open(cacheName(this.#userId))
      for (const ref of refs) {
        const url = attachmentUrl(ref)
        if (!(await cache.match(url))) await cache.add(url)
      }
    } catch {
      // It will be tried again when the note is opened again.
    }
  }
}
