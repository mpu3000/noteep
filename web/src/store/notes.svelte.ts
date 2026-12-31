import { SvelteMap, SvelteSet } from 'svelte/reactivity'
import { newId } from '../../../shared/ids.ts'
import { normalizeBody, normalizeTitle } from '../../../shared/normalize.ts'
import {
  attachmentPath,
  attachmentUrl,
  findAttachments,
  newAttachmentFile,
  THUMBNAIL_WIDTH,
  type AttachmentRef,
} from '../../../shared/attachments.ts'
import {
  COLORS,
  MAX_IMAGE_BYTES,
  type Color,
  type ColorNames,
  type LabelIcon,
  type Note,
  type NoteMeta,
  type Preferences,
  type Resolution,
  type SyncResponse,
  type User,
} from '../../../shared/types.ts'
import { ApiError, apiFor } from '../api.ts'
import { settleTasks, toggleTask } from '../editor/tasks.ts'
import { t } from '../i18n.ts'
import {
  DraftStorage,
  type Draft,
  type DraftContent,
  type SentText,
  type Text,
} from './draft-storage.ts'
import { limit } from '../../../shared/limit.ts'
import { LocalCopy } from './local-copy.ts'

const SAVE_DELAY_MS = 500
/** Other devices see a text while it is being written, not only after a pause. */
const SAVE_MAX_DELAY_MS = 2000
/** Only for the case that the live connection does not work. */
const SYNC_INTERVAL_MS = 60_000
const RETRY_MIN_MS = 2000
const RETRY_MAX_MS = 60_000
/** Browsers limit requests that outlive the page to 64 KB. */
const KEEPALIVE_MAX_LENGTH = 15_000
const MAX_SENT = 10
const MAX_PARALLEL_SAVES = 4
const SIZES_DELAY_MS = 1000
const UPLOAD_RETRY_MS = [1000, 5000]

export type SaveStatus = 'saved' | 'saving' | 'retrying' | 'offline' | 'rejected'

const sameText = (a: Text, b: Text) =>
  normalizeTitle(a.title) === normalizeTitle(b.title) &&
  normalizeBody(a.body) === normalizeBody(b.body)

const textOf = ({ title, body }: Text): Text => ({ title, body })

const SETTLE_DELAY_MS = 3000

interface ToggledTasks {
  /** The text they belong to. Anything else means that the note was edited meanwhile. */
  body: string
  indexes: number[]
  timer: ReturnType<typeof setTimeout>
}

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** For times and ids. Rules of a language are slow and not needed for them. */
const compare = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1)

const isEmpty = (text: Text) => !text.title.trim() && !text.body.trim()

interface Events {
  /** The server cannot read an image that was added without a connection. */
  onRefusedImage: (error: ApiError) => void
  onSignedOut: () => void
}

/**
 * All notes of the signed-in user. Every edit becomes a draft first and stays one until the server
 * confirms it, so the text is never only on its way.
 */
export class NotesStore {
  readonly user: User
  readonly #events: Events
  readonly #storage: DraftStorage
  readonly #local: LocalCopy
  readonly api: ReturnType<typeof apiFor>
  readonly #notes = new SvelteMap<string, Note>()
  readonly #drafts = new SvelteMap<string, Draft>()
  /** Drafts the server refuses for good, trying again would not help. */
  readonly #rejected = new SvelteSet<string>()
  readonly #saving = new Map<string, Promise<void>>()
  readonly #timers = new Map<string, { timer: ReturnType<typeof setTimeout>; since: number }>()
  /** The server uses it to say that something has changed. */
  #live: EventSource | null = null
  readonly #toggledTasks = new Map<string, ToggledTasks>()
  /** Notes that keep their place although they were changed, by the time they are sorted by. */
  readonly #heldPlaces = new SvelteMap<string, string>()
  #cursor = ''
  #opening: Promise<void> | null = null
  #sendingImages: Promise<void> | null = null
  #keepingThumbnails = false
  #syncing: Promise<void> | null = null
  #retryDelay = RETRY_MIN_MS
  #retryTimer: ReturnType<typeof setTimeout> | undefined
  /** The user is signed out, nothing may be sent any more. */
  #stopped = false
  #failing = $state(false)
  /** The last request got no answer. */
  #offline = $state(false)
  readonly #slot = limit(MAX_PARALLEL_SAVES)
  /** Images on their way to the server. */
  uploads = $state(0)
  /** Images stored in this browser that will be sent when there is a connection. */
  #waitingImages = $state(0)
  loaded = $state(false)
  readonly #imageSizes = new SvelteMap<string, [number, number]>()
  /** Their thumbnails did not load. */
  readonly #unmeasured = new Set<string>()
  #sizesTimer: ReturnType<typeof setTimeout> | undefined
  colorNames = $state.raw<ColorNames>({})
  #labelIcons = $state.raw<[string, LabelIcon][]>([])
  readonly #iconOf = $derived(new Map(this.#labelIcons))
  #keptLabels = $state.raw<string[]>([])
  /** Grows with every change of colors and labels made here. */
  #looksVersion = 0
  #preferences = $state.raw<Preferences>({ twoOnPhone: false, swipeDeletes: false, accent: null })
  /** Choices that the server does not have yet. */
  #unsentPreferences: Partial<Preferences> = {}

  /** Changes that are only in this browser so far. */
  readonly waiting: number = $derived(this.#drafts.size + this.#waitingImages)

  readonly status: SaveStatus = $derived.by(() => {
    if (this.#rejected.size > 0) return 'rejected'
    if (this.#offline) return 'offline'
    if (this.waiting === 0) return this.uploads > 0 ? 'saving' : 'saved'
    return this.#failing ? 'retrying' : 'saving'
  })

  /** All notes, last edited first. */
  readonly all: Note[] = $derived.by(() =>
    [...new Set([...this.#notes.keys(), ...this.#drafts.keys()])]
      .map((id) => this.get(id))
      .filter((note) => note !== undefined)
      .sort((a, b) => compare(this.#order(b), this.#order(a)) || compare(b.id, a.id)),
  )

  /** In the order made by the user. Those pinned since then are first. */
  readonly pinned: Note[] = $derived(
    this.all
      .filter((note) => note.pinned && !note.archived && !note.trashedAt)
      .sort((a, b) => (a.pinOrder ?? -1) - (b.pinOrder ?? -1)),
  )

  /** Notes that wait for a decision between two versions. */
  readonly conflicts: Note[] = $derived(this.all.filter((note) => note.conflict && !note.trashedAt))

  /** Labels of notes and those that were made without a note. */
  readonly labels: string[] = $derived.by(() => {
    const used = this.all.filter((note) => !note.trashedAt).flatMap((note) => note.labels)
    return [...new Set([...this.#keptLabels, ...used])].sort((a, b) => a.localeCompare(b))
  })

  /** Colors that some note has, in the order of the palette. */
  readonly colors: Color[] = $derived.by(() => {
    const used = new Set(this.all.filter((note) => !note.trashedAt).map((note) => note.color))
    return COLORS.filter((color) => color !== 'default' && used.has(color))
  })

  constructor(user: User, events: Events) {
    this.user = user
    this.#events = events
    this.#storage = new DraftStorage(user.id)
    this.#local = new LocalCopy(user.id)
    this.api = apiFor(user.id)
    for (const [id, draft] of this.#storage.load()) this.#drafts.set(id, draft)
  }

  /** Keeps notes in sync while the app is open. Returns a function that stops it. */
  start(): () => void {
    this.#stopped = false
    const refresh = () => {
      if (document.visibilityState === 'hidden') {
        // Nobody is looking, and a browser allows only a few connections for all tabs.
        this.#stopListening()
        return this.#saveAll(true)
      }
      this.#sendAll()
    }
    const goOffline = () => (this.#offline = true)
    const leave = () => this.#saveAll(true)
    const warn = (event: BeforeUnloadEvent) => {
      const unsafeDraft = this.#drafts.size > 0 && !this.#storage.reliable
      if (unsafeDraft || this.uploads > 0) event.preventDefault()
    }
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') this.#sendAll()
    }, SYNC_INTERVAL_MS)
    document.addEventListener('visibilitychange', refresh)
    addEventListener('focus', refresh)
    addEventListener('online', refresh)
    addEventListener('offline', goOffline)
    addEventListener('pagehide', leave)
    addEventListener('beforeunload', warn)
    refresh()
    return () => {
      this.#stopped = true
      this.#stopListening()
      clearInterval(timer)
      clearTimeout(this.#retryTimer)
      this.#retryTimer = undefined
      document.removeEventListener('visibilitychange', refresh)
      removeEventListener('focus', refresh)
      removeEventListener('online', refresh)
      removeEventListener('offline', goOffline)
      removeEventListener('pagehide', leave)
      removeEventListener('beforeunload', warn)
    }
  }

  /** The note as the user sees it, including changes that are not saved yet. */
  get(id: string): Note | undefined {
    const note = this.#notes.get(id)
    const draft = this.#drafts.get(id)
    if (!draft || (!note && !draft.content)) return note
    const { content, meta, created, updated } = draft
    return {
      id,
      title: '',
      body: '',
      color: 'default',
      labels: [],
      pinned: false,
      pinOrder: null,
      archived: false,
      trashedAt: null,
      revision: 0,
      hash: '',
      conflict: null,
      broken: false,
      created,
      updated,
      ...note,
      // An edit brings a note back from the trash.
      ...(content && { title: content.title, body: content.body, updated, trashedAt: null }),
      ...meta,
    }
  }

  /** Changes the text. `initialMeta` is used only when this creates the note. */
  edit(id: string, text: Text, initialMeta?: Partial<NoteMeta>) {
    const note = this.#notes.get(id)
    const previous = this.#drafts.get(id)
    const isNew = !note && !this.#saving.has(id)
    if (isNew && isEmpty(text)) {
      if (previous) this.#dropDraft(id, previous)
      return
    }
    if (!previous?.content && note && sameText(note, text)) return
    const now = new Date().toISOString()
    // An edit brings a note back from the trash.
    if (previous?.meta) delete previous.meta.trashedAt
    this.#change(
      id,
      {
        created: note?.created ?? now,
        ...(!note && !previous && initialMeta && { meta: initialMeta }),
        ...previous,
        content: {
          baseHash: note?.hash ?? null,
          base: note ? textOf(note) : null,
          ...previous?.content,
          ...text,
        },
        updated: now,
        isCopy: false,
      },
      SAVE_DELAY_MS,
    )
  }

  /**
   * Checks or unchecks an item on a card. As in the editor, checked items go to the end of the list
   * after a while. The card itself stays in place, so that several items can be checked in a row.
   */
  toggleTask(id: string, index: number, text: string): boolean {
    const note = this.get(id)
    const result = note && toggleTask(note.body, index, text)
    if (!result) return false
    const waiting = this.#toggledTasks.get(id)
    clearTimeout(waiting?.timer)
    const isCurrent = waiting && normalizeBody(waiting.body) === normalizeBody(note.body)
    const indexes = (isCurrent ? waiting.indexes : []).filter((item) => item !== index)
    indexes.push(index)
    if (!this.#heldPlaces.has(id)) this.#heldPlaces.set(id, note.updated)
    this.edit(id, { title: note.title, body: result.body })
    const timer = setTimeout(() => this.settleTasks(id), SETTLE_DELAY_MS)
    this.#toggledTasks.set(id, { body: result.body, indexes, timer })
    return true
  }

  /** Moves the items checked or unchecked on a card right away. */
  settleTasks(id: string) {
    const waiting = this.#toggledTasks.get(id)
    if (!waiting) return
    clearTimeout(waiting.timer)
    this.#toggledTasks.delete(id)
    const note = this.get(id)
    if (!note || note.trashedAt || waiting.indexes.length === 0) return
    if (normalizeBody(note.body) !== normalizeBody(waiting.body)) return
    const body = settleTasks(note.body, waiting.indexes)
    if (body !== note.body) this.edit(id, { title: note.title, body })
  }

  /** Lets changed notes move to where they belong. */
  releasePlaces() {
    this.#heldPlaces.clear()
  }

  #order(note: Note): string {
    return this.#heldPlaces.get(note.id) ?? note.updated
  }

  /** Changes color, labels and other properties. Shown at once and saved like any other edit. */
  update(id: string, change: Partial<NoteMeta>) {
    // A note pinned again starts at the top.
    const meta = 'pinned' in change ? { pinOrder: null, ...change } : change
    const note = this.#notes.get(id)
    const previous = this.#drafts.get(id)
    if (!note && !previous) return
    const now = new Date().toISOString()
    this.#change(
      id,
      {
        created: note?.created ?? now,
        updated: note?.updated ?? now,
        ...previous,
        meta: { ...previous?.meta, ...meta },
        isCopy: false,
      },
      0,
    )
  }

  /** Puts a pinned note right before or after another one. */
  movePinned(id: string, targetId: string, after: boolean) {
    const ids = this.pinned.map((note) => note.id).filter((other) => other !== id)
    ids.splice(ids.indexOf(targetId) + (after ? 1 : 0), 0, id)
    // From now on all of them have a place, so an edit does not move any.
    ids.forEach((item, pinOrder) => {
      if (this.get(item)?.pinOrder !== pinOrder) this.update(item, { pinOrder })
    })
  }

  labelIcon(label: string): LabelIcon {
    return this.#iconOf.get(label) ?? 'label'
  }

  /** Throws when the server did not save it. */
  async setLabelIcon(label: string, icon: LabelIcon): Promise<void> {
    await this.api.setLabelIcon(label, icon)
    this.#looksVersion++
    this.#labelIcons = [...new Map(this.#labelIcons).set(label, icon)]
  }

  isLabelKept(label: string): boolean {
    return this.#keptLabels.includes(label)
  }

  /** A kept label stays in the menu without any note. Throws when the server did not save it. */
  async keepLabel(label: string, keep: boolean): Promise<void> {
    await this.api.keepLabel(label, keep)
    this.#looksVersion++
    const others = this.#keptLabels.filter((other) => other !== label)
    this.#keptLabels = keep ? [...others, label] : others
  }

  /** Renames a label on all notes, or removes it when `to` is null. */
  changeLabel(from: string, to: string | null) {
    for (const note of this.all) {
      if (!note.labels.includes(from) || note.broken) continue
      const labels = note.labels.flatMap((label) => (label !== from ? label : (to ?? [])))
      this.update(note.id, { labels: [...new Set(labels)] })
    }
  }

  /** Shown at once, the server gets it with the next sync. */
  setPreferences(change: Partial<Preferences>) {
    this.#preferences = { ...this.#preferences, ...change }
    this.#unsentPreferences = { ...this.#unsentPreferences, ...change }
    this.#syncAgain()
  }

  get preferences(): Preferences {
    return this.#preferences
  }

  async #sendPreferences() {
    const change = this.#unsentPreferences
    if (Object.keys(change).length === 0) return
    await this.api.setPreferences(change)
    // They may have been changed again meanwhile.
    if (this.#unsentPreferences === change) this.#unsentPreferences = {}
  }

  #receivePreferences(preferences: Preferences) {
    const next = { ...preferences, ...this.#unsentPreferences }
    if (!isSame(next, this.#preferences)) this.#preferences = next
  }

  colorName(color: Color): string {
    return this.colorNames[color] ?? t(`color_${color}`)
  }

  /** An empty name brings back the usual one. Throws when the server did not save it. */
  async renameColor(color: Color, name: string): Promise<void> {
    await this.api.renameColor(color, name)
    this.#looksVersion++
    const clean = name.trim().replace(/\s+/g, ' ')
    this.colorNames = { ...this.colorNames, [color]: clean || undefined }
  }

  /**
   * Uploads an image to the folder of a note, or copies it there from another one. When the browser
   * can show the image by itself, it is stored first and sent later.
   */
  async addImage(noteId: string, source: File | AttachmentRef): Promise<AttachmentRef> {
    if (source instanceof File && source.size > MAX_IMAGE_BYTES) throw new ApiError('too_large')
    const ref = { noteId, file: newAttachmentFile() }
    if (source instanceof File && (await this.#local.addUpload(ref, source))) {
      this.#waitingImages += 1
      void this.#sendImages()
      return ref
    }
    const send = () =>
      source instanceof File ? this.api.uploadImage(ref, source) : this.api.copyImage(source, ref)
    this.uploads += 1
    try {
      // The same name every time, so a retry never makes a second image.
      for (const delay of UPLOAD_RETRY_MS) {
        try {
          await send()
          return ref
        } catch (error) {
          if (!(error instanceof ApiError) || error.code !== 'network') throw error
          await new Promise((resolve) => setTimeout(resolve, delay))
        }
      }
      await send()
      return ref
    } catch (error) {
      if (error instanceof ApiError && error.code === 'unauthorized') this.#events.onSignedOut()
      throw error
    } finally {
      this.uploads -= 1
    }
  }

  /** Puts images at the end of a note whose editor is already closed. */
  appendImages(id: string, images: AttachmentRef[]) {
    const { title = '', body = '' } = this.get(id) ?? {}
    const lines = images.map((ref) => `![](${attachmentPath(ref)})`)
    this.edit(id, { title, body: [body, ...lines].filter(Boolean).join('\n\n') })
  }

  /** Deletes a note from the trash for good. Throws when the server did not do it. */
  async deleteForever(id: string): Promise<void> {
    await this.save(id)
    try {
      await this.api.deleteNote(id)
    } catch (error) {
      if (error instanceof ApiError && error.code === 'unauthorized') this.#events.onSignedOut()
      throw error
    }
    this.#removeDeleted(id)
  }

  /** Replaces the text by an older version. Throws when the server did not do it. */
  restoreVersion(id: string, version: string): Promise<void> {
    return this.#replaceText(id, (baseHash) => this.api.restoreVersion(id, version, baseHash))
  }

  /** Decides between two versions of a note. Throws when the server did not do it. */
  resolveConflict(id: string, conflict: string, keep: Resolution): Promise<void> {
    return this.#replaceText(id, (baseHash) =>
      this.api.resolveConflict(id, { id: conflict, keep, baseHash }),
    )
  }

  async #replaceText(id: string, request: (baseHash: string) => Promise<Note>): Promise<void> {
    // The server can keep only a text it already has.
    await this.save(id)
    const note = this.#notes.get(id)
    if (!note || this.#drafts.get(id)?.content) throw new ApiError('network')
    try {
      this.#accept(await request(note.hash))
    } catch (error) {
      if (error instanceof ApiError && error.note) this.#accept(error.note)
      if (error instanceof ApiError && error.code === 'unauthorized') this.#events.onSignedOut()
      throw error
    }
  }

  /** Saves right away, without waiting for a pause in typing. */
  save(id: string, keepalive = false): Promise<void> {
    clearTimeout(this.#timers.get(id)?.timer)
    this.#timers.delete(id)
    const running = this.#saving.get(id)
    if (running) return running.then(() => (this.#failing ? undefined : this.save(id)))
    const draft = this.#drafts.get(id)
    if (!draft || this.#stopped || this.#rejected.has(id)) return Promise.resolve()
    const run = this.#send(id, draft, keepalive).finally(() => this.#saving.delete(id))
    this.#saving.set(id, run)
    return run
  }

  sync(): Promise<void> {
    if (this.#stopped) return Promise.resolve()
    return (this.#syncing ??= this.#sync().finally(() => (this.#syncing = null)))
  }

  /** Of its thumbnail. The usual shape until the real one is known. */
  imageSize(file: string): readonly [number, number] {
    return this.#imageSizes.get(file) ?? [THUMBNAIL_WIDTH, THUMBNAIL_WIDTH * 0.75]
  }

  /** Next time the card has its height before the image loads. */
  rememberImageSize(file: string, width: number, height: number) {
    if (width === 0 || this.#imageSizes.has(file)) return
    this.#imageSizes.set(file, [width, height])
    clearTimeout(this.#sizesTimer)
    this.#sizesTimer = setTimeout(() => {
      const used = new Set(
        this.all.flatMap((note) => findAttachments(note.body)).map(({ file }) => file),
      )
      const kept = [...this.#imageSizes].filter(([name]) => used.has(name))
      if (!this.#stopped) void this.#local.saveImageSizes(new Map(kept))
    }, SIZES_DELAY_MS)
  }

  /** Returns false when something could not be saved. */
  async saveEverything(): Promise<boolean> {
    await Promise.all([this.#sendImages(), ...[...this.#drafts.keys()].map((id) => this.save(id))])
    return this.waiting === 0 && this.uploads === 0
  }

  /** Keeps images of an opened note, so that they can be seen without a connection. */
  keepImages(id: string) {
    void this.#local.keepImages(findAttachments(this.get(id)?.body ?? ''))
  }

  /** Removes notes from the browser, except for changes the server does not have. */
  removeCopy(): Promise<void> {
    return this.#local.removeNotes()
  }

  /** Removes everything this user has in the browser. */
  async forget(): Promise<void> {
    this.#stopped = true
    this.#stopListening()
    clearTimeout(this.#retryTimer)
    clearTimeout(this.#sizesTimer)
    for (const { timer } of this.#timers.values()) clearTimeout(timer)
    for (const { timer } of this.#toggledTasks.values()) clearTimeout(timer)
    this.#toggledTasks.clear()
    this.#drafts.clear()
    this.#storage.clear()
    this.#local.close()
    await this.#local.forget()
  }

  /** Starts from the copy in the browser, so that nothing waits for the server. */
  async #open() {
    const copy = await this.#local.load()
    this.#waitingImages = await this.#local.countUploads()
    if (!copy) return
    // A save may have been faster.
    for (const note of copy.notes) if (!this.#notes.has(note.id)) this.#notes.set(note.id, note)
    for (const [file, size] of copy.imageSizes) this.#imageSizes.set(file, size)
    this.colorNames = copy.colorNames
    this.#labelIcons = copy.labelIcons
    this.#keptLabels = copy.keptLabels ?? []
    if (copy.preferences) this.#receivePreferences(copy.preferences)
    this.#cursor = copy.cursor
    this.loaded = true
  }

  async #sync() {
    await (this.#opening ??= this.#open())
    try {
      await this.#sendPreferences()
      const looksVersion = this.#looksVersion
      const answer = await this.api.sync(this.#cursor)
      this.#reached()
      const { cursor, reset, notes, deleted, preferences } = answer
      const lost = reset ? this.#resendLost(answer) : new Set<string>()
      if (looksVersion === this.#looksVersion) {
        const { colorNames, labelIcons, keptLabels } = answer
        if (!isSame(colorNames, this.colorNames)) this.colorNames = colorNames
        if (!isSame(labelIcons, this.#labelIcons)) this.#labelIcons = labelIcons
        if (!isSame(keptLabels, this.#keptLabels)) this.#keptLabels = keptLabels
      } else {
        // Changed here while the answer was on its way, so it may be older.
        this.#syncAgain()
      }
      this.#receivePreferences(preferences)
      if (reset) {
        const ids = new Set(notes.map((note) => note.id))
        for (const id of [...this.#notes.keys()]) {
          if (!ids.has(id) && !lost.has(id)) this.#notes.delete(id)
        }
      }
      const received = notes.filter((note) => {
        // A save may have finished while this answer was on its way.
        const newer = (this.#notes.get(note.id)?.revision ?? 0) > note.revision
        return !lost.has(note.id) && (reset || !newer)
      })
      for (const note of received) this.#notes.set(note.id, note)
      for (const id of deleted) this.#removeDeleted(id)
      this.#cursor = cursor
      this.loaded = true
      // Until the server has the lost notes again, the next start has to compare everything.
      const isComplete = ![...this.#drafts.values()].some((draft) => draft.isCopy)
      await this.#local.saveSync({
        reset,
        keep: lost,
        notes: received,
        deleted,
        cursor: isComplete ? cursor : '',
        colorNames: this.colorNames,
        labelIcons: this.#labelIcons,
        keptLabels: this.#keptLabels,
        preferences: this.#preferences,
      })
      void this.#keepThumbnails()
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      if (error.code === 'unauthorized') this.#events.onSignedOut()
      else this.#retryLater(error)
    }
  }

  /**
   * Notes the server does not have, or has only older, without having deleted them. Its disk may have
   * failed or an old backup was restored. They are sent again and must not disappear here.
   */
  #resendLost({ notes, deleted }: SyncResponse): Set<string> {
    const lost = new Set<string>()
    const gone = new Set(deleted)
    const onServer = new Map(notes.map((note) => [note.id, note]))
    for (const note of this.#notes.values()) {
      const older = onServer.get(note.id)
      if (note.broken || gone.has(note.id)) continue
      if (older && (older.broken || older.revision >= note.revision || older.hash === note.hash)) {
        continue
      }
      lost.add(note.id)
      const draft = this.#drafts.get(note.id)
      const { color, labels, pinned, pinOrder, archived, trashedAt, created, updated } = note
      // Edited on the server since then: both versions are worth keeping, the user will decide.
      const isEdited = older !== undefined && older.updated > updated
      this.#change(
        note.id,
        {
          created,
          updated,
          ...draft,
          isCopy: !draft || draft.isCopy === true,
          lostRevision: note.revision,
          content: {
            ...textOf(draft?.content ?? note),
            baseHash: older && !isEdited ? older.hash : null,
            base: older && !isEdited ? textOf(older) : null,
          },
          meta: { color, labels, pinned, pinOrder, archived, trashedAt, ...draft?.meta },
        },
        0,
      )
    }
    return lost
  }

  async #keepThumbnails() {
    if (this.#keepingThumbnails) return
    this.#keepingThumbnails = true
    const bodies = this.all.filter((note) => !note.broken).map((note) => note.body)
    const images = bodies.flatMap(findAttachments)
    await this.#local.keepThumbnails(images)
    await this.#measureImages(images)
    this.#keepingThumbnails = false
  }

  /** Images further down the page or from another device, before somebody scrolls to them. */
  async #measureImages(images: AttachmentRef[]) {
    if (typeof Image === 'undefined') return
    for (const ref of images) {
      if (this.#stopped || this.#offline) return
      if (this.#imageSizes.has(ref.file) || this.#unmeasured.has(ref.file)) continue
      const image = new Image()
      image.src = attachmentUrl(ref, true)
      try {
        await image.decode()
        this.rememberImageSize(ref.file, image.naturalWidth, image.naturalHeight)
      } catch {
        this.#unmeasured.add(ref.file)
      }
    }
  }

  #sendImages(): Promise<void> {
    return (this.#sendingImages ??= this.#sendWaitingImages().finally(
      () => (this.#sendingImages = null),
    ))
  }

  async #sendWaitingImages() {
    await (this.#opening ??= this.#open())
    while (this.#waitingImages > 0 && !this.#stopped) {
      const next = await this.#local.nextUpload()
      if (!next) {
        this.#waitingImages = 0
        return
      }
      try {
        await this.api.uploadImage(next, next.image)
        this.#reached()
      } catch (error) {
        if (!(error instanceof ApiError)) throw error
        if (error.code === 'unauthorized') return this.#events.onSignedOut()
        if (!['unsupported_image', 'too_large', 'bad_request'].includes(error.code)) {
          return this.#retryLater(error)
        }
        this.#removeImage(next)
        this.#events.onRefusedImage(error)
      }
      await this.#local.finishUpload(next)
      this.#waitingImages -= 1
    }
  }

  /** Takes an image that the server refused out of the text. */
  #removeImage(ref: AttachmentRef) {
    const note = this.get(ref.noteId)
    if (!note) return
    const lines = note.body.split('\n').filter((line) => !line.includes(attachmentPath(ref)))
    this.edit(note.id, { title: note.title, body: lines.join('\n') })
  }

  async #send(id: string, draft: Draft, keepalive: boolean): Promise<void> {
    const { content, meta, created } = draft
    // Remember what goes out: without an answer nobody knows whether it was saved.
    const sending: Draft = content
      ? {
          ...draft,
          content: {
            ...content,
            sent: this.#remember(content),
            // Without an answer the server has to be asked again what it has.
            merge: false,
          },
        }
      : draft
    this.#setDraft(id, sending)
    const edit = sending.content?.sent?.[0]?.id
    const base = content?.merge ? { base: content.base ?? null } : {}
    const request = {
      ...(content && { content: { ...textOf(content), baseHash: content.baseHash, ...base } }),
      ...(meta && { meta }),
      ...(edit && { edit }),
      created,
      ...(draft.isCopy && { updated: draft.updated }),
      ...(draft.lostRevision !== undefined && { revision: draft.lostRevision }),
    }
    const length = [content, base.base].reduce(
      (sum, text) => sum + (text ? text.title.length + text.body.length : 0),
      0,
    )
    const put = () => this.api.putNote(id, request, keepalive && length < KEEPALIVE_MAX_LENGTH)
    try {
      // The page may be closing, there is no time to wait in a queue.
      const note = await (keepalive ? put() : this.#slot(put))
      this.#accept(note)
      this.#reached()
      this.#settle(id, sending, note)
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      if (error.code === 'conflict' && error.note) {
        this.#reached()
        this.#mergeWith(id, error.note, error.edits)
      } else if (error.code === 'unauthorized') this.#events.onSignedOut()
      else if (error.code === 'not_found' && !this.#drafts.get(id)?.content) {
        // Only a color or a label of a note that was meanwhile deleted for good.
        this.#removeDeleted(id)
      } else if (['bad_request', 'too_large', 'note_broken'].includes(error.code)) {
        this.#rejected.add(id)
      } else this.#retryLater(error)
    }
  }

  /** Forgets what the server has just confirmed and keeps what the user changed since. */
  #settle(id: string, sent: Draft, note: Note) {
    const current = this.#drafts.get(id)
    if (!current) return
    const content = current.content === sent.content ? undefined : current.content
    const meta = Object.fromEntries(
      Object.entries(current.meta ?? {}).filter(
        ([key, value]) => !isSame(value, sent.meta?.[key as keyof NoteMeta]),
      ),
    ) as Partial<NoteMeta>
    if (!content && Object.keys(meta).length === 0) return this.#dropDraft(id, current)
    this.#replaceDraft(id, current, content && this.#rebase(content, sent.content, note), meta)
  }

  /** Adds a text to those that were sent. A repeated one keeps its id. */
  #remember(content: DraftContent): SentText[] {
    const [last, ...older] = content.sent ?? []
    if (last?.id && sameText(last, content)) return [last, ...older]
    return [{ ...textOf(content), id: newId() }, ...(content.sent ?? [])].slice(0, MAX_SENT)
  }

  /** The server has a newer version than the one this edit started from. `edits` are parts of it. */
  #mergeWith(id: string, note: Note, edits: string[]) {
    const current = this.#drafts.get(id)
    if (!current?.content) return
    const { content } = current
    // Our own earlier text may be there already, only the answer got lost.
    const saved = content.sent?.find((text) =>
      text.id && edits.includes(text.id) ? true : sameText(text, note),
    )
    const next = saved ? this.#rebase(content, saved, note) : content
    this.#change(id, { ...current, content: { ...next, merge: next.baseHash !== note.hash } }, 0)
  }

  /** Continues an edit on top of what the server has just saved. `sent` was the text sent to it. */
  #rebase(content: DraftContent, sent: Text | undefined, note: Note): DraftContent {
    // Only a color was saved.
    if (!sent) return content
    const text = textOf(content)
    if (sameText(sent, note)) return { ...text, baseHash: note.hash, base: textOf(note) }
    // The server has added changes from another device. This text does not have them yet.
    return { ...text, baseHash: null, base: textOf(sent) }
  }

  #replaceDraft(
    id: string,
    current: Draft,
    content: DraftContent | undefined,
    meta: Partial<NoteMeta> = {},
  ) {
    const { created, updated } = current
    const hasMeta = Object.keys(meta).length > 0
    if (!content && !hasMeta) return this.#dropDraft(id, current)
    this.#change(
      id,
      { ...(content && { content }), ...(hasMeta && { meta }), created, updated },
      SAVE_DELAY_MS,
    )
  }

  /** The note is gone from the server for good. Unsaved text wins and creates it again. */
  #removeDeleted(id: string) {
    this.#notes.delete(id)
    void this.#local.deleteNote(id)
    const draft = this.#drafts.get(id)
    if (draft && !draft.content) this.#dropDraft(id, draft)
  }

  #change(id: string, draft: Draft, delay: number) {
    this.#setDraft(id, draft)
    this.#rejected.delete(id)
    this.#schedule(id, delay)
  }

  #accept(note: Note) {
    this.#notes.set(note.id, note)
    void this.#local.saveNote(note)
  }

  #setDraft(id: string, draft: Draft) {
    this.#drafts.set(id, draft)
    if (!draft.isCopy) this.#storage.save(id, draft)
  }

  #dropDraft(id: string, draft: Draft) {
    this.#drafts.delete(id)
    this.#rejected.delete(id)
    this.#storage.delete(id, draft)
  }

  #schedule(id: string, delay: number) {
    const now = Date.now()
    const { timer, since } = this.#timers.get(id) ?? { since: now }
    clearTimeout(timer)
    const wait = Math.max(0, Math.min(delay, since + SAVE_MAX_DELAY_MS - now))
    this.#timers.set(id, { timer: setTimeout(() => void this.save(id), wait), since })
  }

  /** After a lost connection the browser connects again by itself. */
  #listen() {
    if (this.#stopped || document.visibilityState === 'hidden') return
    if (this.#live && this.#live.readyState !== EventSource.CLOSED) return
    const live = new EventSource('/api/events')
    this.#live = live
    // Something may have changed, or waited to be sent, while there was no connection.
    live.onopen = () => {
      this.#syncAgain()
      void this.#sendImages()
      this.#saveAll()
    }
    live.onmessage = () => this.#syncAgain()
    // Refused by the server or by a proxy. The next request finds out why and takes care of it.
    live.onerror = () => {
      if (live === this.#live && live.readyState === EventSource.CLOSED) this.#syncAgain()
    }
  }

  #stopListening() {
    this.#live?.close()
    this.#live = null
  }

  /** The answer to a request that is already running may not have the latest change. */
  #syncAgain() {
    void (this.#syncing ? this.#syncing.then(() => this.sync()) : this.sync())
  }

  #saveAll(keepalive = false) {
    for (const id of this.#drafts.keys()) void this.save(id, keepalive)
  }

  #sendAll() {
    this.#listen()
    void this.sync()
    void this.#sendImages()
    this.#saveAll()
  }

  /** The server has answered. */
  #reached() {
    this.#offline = false
    this.#failing = false
    this.#retryDelay = RETRY_MIN_MS
  }

  #retryLater(error: ApiError) {
    this.#failing = true
    this.#offline = error.code === 'network'
    // Many changes can fail at once.
    if (this.#stopped || this.#retryTimer !== undefined) return
    this.#retryTimer = setTimeout(() => {
      this.#retryTimer = undefined
      this.#sendAll()
    }, this.#retryDelay)
    this.#retryDelay = Math.min(this.#retryDelay * 2, RETRY_MAX_MS)
  }
}
