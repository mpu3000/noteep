import { SvelteMap, SvelteSet } from 'svelte/reactivity'
import { newId } from '../../../shared/ids.ts'
import { normalizeBody, normalizeTitle } from '../../../shared/normalize.ts'
import {
  attachmentPath,
  newAttachmentFile,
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
  type User,
} from '../../../shared/types.ts'
import { api, ApiError } from '../api.ts'
import { sinkTasks, toggleTask } from '../editor/tasks.ts'
import { t } from '../i18n.ts'
import { DraftStorage, type Draft, type DraftContent, type Text } from './draft-storage.ts'
import { limit } from './limit.ts'

const SAVE_DELAY_MS = 1000
const SYNC_INTERVAL_MS = 60_000
const RETRY_MIN_MS = 2000
const RETRY_MAX_MS = 60_000
/** Browsers limit requests that outlive the page to 64 KB. */
const KEEPALIVE_MAX_LENGTH = 15_000
const MAX_SENT = 5
const MAX_PARALLEL_SAVES = 4
const UPLOAD_RETRY_MS = [1000, 5000]

export type SaveStatus = 'saved' | 'saving' | 'retrying' | 'rejected'

const sameText = (a: Text, b: Text) =>
  normalizeTitle(a.title) === normalizeTitle(b.title) &&
  normalizeBody(a.body) === normalizeBody(b.body)

const SINK_DELAY_MS = 3000

interface CheckedTasks {
  /** The text they belong to. Anything else means that the note was edited meanwhile. */
  body: string
  indexes: number[]
  timer: ReturnType<typeof setTimeout>
}

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const isEmpty = (text: Text) => !text.title.trim() && !text.body.trim()

interface Events {
  /** The text continues in another note, because the original was changed elsewhere. */
  onConflict: (from: string, to: string) => void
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
  readonly #notes = new SvelteMap<string, Note>()
  readonly #drafts = new SvelteMap<string, Draft>()
  /** Drafts the server refuses for good, trying again would not help. */
  readonly #rejected = new SvelteSet<string>()
  readonly #saving = new Map<string, Promise<void>>()
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>()
  readonly #checkedTasks = new Map<string, CheckedTasks>()
  /** Notes that keep their place although they were changed, by the time they are sorted by. */
  readonly #heldPlaces = new SvelteMap<string, string>()
  #cursor = ''
  #syncing: Promise<void> | null = null
  #retryDelay = RETRY_MIN_MS
  #retryTimer: ReturnType<typeof setTimeout> | undefined
  #failing = $state(false)
  readonly #slot = limit(MAX_PARALLEL_SAVES)
  /** Images on their way to the server. */
  uploads = $state(0)
  loaded = $state(false)
  colorNames = $state.raw<ColorNames>({})
  #labelIcons = $state.raw<[string, LabelIcon][]>([])
  readonly #iconOf = $derived(new Map(this.#labelIcons))

  readonly status: SaveStatus = $derived.by(() => {
    if (this.#drafts.size === 0) return this.uploads > 0 ? 'saving' : 'saved'
    if (this.#rejected.size > 0) return 'rejected'
    return this.#failing ? 'retrying' : 'saving'
  })

  /** All notes, last edited first. */
  readonly all: Note[] = $derived.by(() =>
    [...new Set([...this.#notes.keys(), ...this.#drafts.keys()])]
      .map((id) => this.get(id))
      .filter((note) => note !== undefined)
      .sort((a, b) => this.#order(b).localeCompare(this.#order(a)) || b.id.localeCompare(a.id)),
  )

  /** In the order made by the user. Those pinned since then are first. */
  readonly pinned: Note[] = $derived(
    this.all
      .filter((note) => note.pinned && !note.archived && !note.trashedAt)
      .sort((a, b) => (a.pinOrder ?? -1) - (b.pinOrder ?? -1)),
  )

  /** Labels exist only on notes, there is no separate list. */
  readonly labels: string[] = $derived(
    [...new Set(this.all.filter((note) => !note.trashedAt).flatMap((note) => note.labels))].sort(
      (a, b) => a.localeCompare(b),
    ),
  )

  /** Colors that some note has, in the order of the palette. */
  readonly colors: Color[] = $derived.by(() => {
    const used = new Set(this.all.filter((note) => !note.trashedAt).map((note) => note.color))
    return COLORS.filter((color) => color !== 'default' && used.has(color))
  })

  constructor(user: User, events: Events) {
    this.user = user
    this.#events = events
    this.#storage = new DraftStorage(user.id)
    for (const [id, draft] of this.#storage.load()) this.#drafts.set(id, draft)
  }

  /** Keeps notes in sync while the app is open. Returns a function that stops it. */
  start(): () => void {
    const refresh = () => {
      if (document.visibilityState === 'hidden') return this.#saveAll(true)
      void this.sync()
      this.#saveAll()
    }
    const leave = () => this.#saveAll(true)
    const warn = (event: BeforeUnloadEvent) => {
      const unsafeDraft = this.#drafts.size > 0 && !this.#storage.reliable
      if (unsafeDraft || this.uploads > 0) event.preventDefault()
    }
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void this.sync()
    }, SYNC_INTERVAL_MS)
    document.addEventListener('visibilitychange', refresh)
    addEventListener('focus', refresh)
    addEventListener('online', refresh)
    addEventListener('pagehide', leave)
    addEventListener('beforeunload', warn)
    refresh()
    return () => {
      clearInterval(timer)
      clearTimeout(this.#retryTimer)
      document.removeEventListener('visibilitychange', refresh)
      removeEventListener('focus', refresh)
      removeEventListener('online', refresh)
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
        content: { baseHash: note?.hash ?? null, ...previous?.content, ...text },
        updated: now,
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
    const waiting = this.#checkedTasks.get(id)
    clearTimeout(waiting?.timer)
    const isCurrent = waiting && normalizeBody(waiting.body) === normalizeBody(note.body)
    const indexes = (isCurrent ? waiting.indexes : []).filter((item) => item !== index)
    if (result.checked) indexes.push(index)
    if (!this.#heldPlaces.has(id)) this.#heldPlaces.set(id, note.updated)
    this.edit(id, { title: note.title, body: result.body })
    const timer = setTimeout(() => this.sinkCheckedTasks(id), SINK_DELAY_MS)
    this.#checkedTasks.set(id, { body: result.body, indexes, timer })
    return true
  }

  /** Moves the items checked on a card right away. */
  sinkCheckedTasks(id: string) {
    const waiting = this.#checkedTasks.get(id)
    if (!waiting) return
    clearTimeout(waiting.timer)
    this.#checkedTasks.delete(id)
    const note = this.get(id)
    if (!note || note.trashedAt || waiting.indexes.length === 0) return
    if (normalizeBody(note.body) !== normalizeBody(waiting.body)) return
    this.edit(id, { title: note.title, body: sinkTasks(note.body, waiting.indexes) })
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
    await api.setLabelIcon(label, icon)
    this.#labelIcons = [...new Map(this.#labelIcons).set(label, icon)]
  }

  /** Renames a label on all notes, or removes it when `to` is null. */
  changeLabel(from: string, to: string | null) {
    for (const note of this.all) {
      if (!note.labels.includes(from) || note.broken) continue
      const labels = note.labels.flatMap((label) => (label !== from ? label : (to ?? [])))
      this.update(note.id, { labels: [...new Set(labels)] })
    }
  }

  colorName(color: Color): string {
    return this.colorNames[color] ?? t(`color_${color}`)
  }

  /** An empty name brings back the usual one. Throws when the server did not save it. */
  async renameColor(color: Color, name: string): Promise<void> {
    await api.renameColor(color, name)
    const clean = name.trim().replace(/\s+/g, ' ')
    this.colorNames = { ...this.colorNames, [color]: clean || undefined }
  }

  /** Uploads an image to the folder of a note, or copies it there from another one. */
  async addImage(noteId: string, source: File | AttachmentRef): Promise<AttachmentRef> {
    if (source instanceof File && source.size > MAX_IMAGE_BYTES) throw new ApiError('too_large')
    const ref = { noteId, file: newAttachmentFile() }
    const send = () =>
      source instanceof File ? api.uploadImage(ref, source) : api.copyImage(source, ref)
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
      await api.deleteNote(id)
    } catch (error) {
      if (error instanceof ApiError && error.code === 'unauthorized') this.#events.onSignedOut()
      throw error
    }
    this.#removeDeleted(id)
  }

  /** Replaces the text by an older version. Throws when the server did not do it. */
  async restoreVersion(id: string, version: string): Promise<void> {
    // The server can keep only a text it already has.
    await this.save(id)
    const note = this.#notes.get(id)
    if (!note || this.#drafts.get(id)?.content) throw new ApiError('network')
    try {
      this.#accept(await api.restoreVersion(id, version, note.hash))
    } catch (error) {
      if (error instanceof ApiError && error.note) this.#accept(error.note)
      if (error instanceof ApiError && error.code === 'unauthorized') this.#events.onSignedOut()
      throw error
    }
  }

  /** Saves right away, without waiting for a pause in typing. */
  save(id: string, keepalive = false): Promise<void> {
    clearTimeout(this.#timers.get(id))
    this.#timers.delete(id)
    const running = this.#saving.get(id)
    if (running) return running.then(() => (this.#failing ? undefined : this.save(id)))
    const draft = this.#drafts.get(id)
    if (!draft || this.#rejected.has(id)) return Promise.resolve()
    const run = this.#send(id, draft, keepalive).finally(() => this.#saving.delete(id))
    this.#saving.set(id, run)
    return run
  }

  sync(): Promise<void> {
    return (this.#syncing ??= this.#sync().finally(() => (this.#syncing = null)))
  }

  /** Returns false when something could not be saved. */
  async saveEverything(): Promise<boolean> {
    await Promise.all([...this.#drafts.keys()].map((id) => this.save(id)))
    return this.#drafts.size === 0 && this.uploads === 0
  }

  /** Removes everything this user has in the browser. */
  forget() {
    for (const timer of this.#timers.values()) clearTimeout(timer)
    for (const { timer } of this.#checkedTasks.values()) clearTimeout(timer)
    this.#checkedTasks.clear()
    this.#drafts.clear()
    this.#storage.clear()
  }

  async #sync() {
    try {
      const { cursor, reset, notes, deleted, colorNames, labelIcons } = await api.sync(this.#cursor)
      if (!isSame(colorNames, this.colorNames)) this.colorNames = colorNames
      if (!isSame(labelIcons, this.#labelIcons)) this.#labelIcons = labelIcons
      if (reset) {
        const ids = new Set(notes.map((note) => note.id))
        for (const id of [...this.#notes.keys()]) if (!ids.has(id)) this.#notes.delete(id)
      }
      for (const note of notes) {
        // A save may have finished while this answer was on its way.
        const newer = (this.#notes.get(note.id)?.revision ?? 0) > note.revision
        if (reset || !newer) this.#notes.set(note.id, note)
      }
      for (const id of deleted) this.#removeDeleted(id)
      this.#cursor = cursor
      this.loaded = true
    } catch (error) {
      if (error instanceof ApiError && error.code === 'unauthorized') this.#events.onSignedOut()
    }
  }

  async #send(id: string, draft: Draft, keepalive: boolean): Promise<void> {
    const { content, meta, created } = draft
    // Remember what goes out: without an answer nobody knows whether it was saved.
    const sending: Draft = content
      ? {
          ...draft,
          content: {
            ...content,
            sent: [{ title: content.title, body: content.body }, ...(content.sent ?? [])].slice(
              0,
              MAX_SENT,
            ),
          },
        }
      : draft
    this.#setDraft(id, sending)
    const length = (content?.title.length ?? 0) + (content?.body.length ?? 0)
    const request = {
      ...(content && {
        content: { title: content.title, body: content.body, baseHash: content.baseHash },
      }),
      ...(meta && { meta }),
      created,
    }
    const put = () => api.putNote(id, request, keepalive && length < KEEPALIVE_MAX_LENGTH)
    try {
      // The page may be closing, there is no time to wait in a queue.
      const note = await (keepalive ? put() : this.#slot(put))
      this.#accept(note)
      this.#recovered()
      this.#settle(id, sending, note)
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      if (error.code === 'conflict' && error.note) {
        this.#accept(error.note)
        this.#recovered()
        this.#resolveConflict(id, error.note)
      } else if (error.code === 'unauthorized') this.#events.onSignedOut()
      else if (error.code === 'not_found' && !this.#drafts.get(id)?.content) {
        // Only a color or a label of a note that was meanwhile deleted for good.
        this.#removeDeleted(id)
      } else if (['bad_request', 'too_large', 'note_broken'].includes(error.code)) {
        this.#rejected.add(id)
      } else this.#retryLater()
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
    this.#replaceDraft(id, current, content && this.#rebase(content, note), meta)
  }

  #resolveConflict(id: string, note: Note) {
    const current = this.#drafts.get(id)
    if (!current?.content) return
    // The other version may be our own earlier text, only the answer got lost.
    if (current.content.sent?.slice(1).some((text) => sameText(text, note))) {
      this.#replaceDraft(id, current, this.#rebase(current.content, note), current.meta)
      return
    }
    const copyId = newId()
    const { title, body } = current.content
    const { color, labels } = this.get(id)!
    this.#change(
      copyId,
      {
        content: { title: t('conflictTitle', { title }).trim(), body, baseHash: null },
        meta: { color, labels },
        created: current.updated,
        updated: current.updated,
      },
      0,
    )
    this.#replaceDraft(id, current, undefined, current.meta)
    this.#events.onConflict(id, copyId)
  }

  /** Continues an edit on top of a newer server version. */
  #rebase({ title, body }: DraftContent, note: Note): DraftContent {
    return { title, body, baseHash: note.hash }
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
  }

  #setDraft(id: string, draft: Draft) {
    this.#drafts.set(id, draft)
    this.#storage.save(id, draft)
  }

  #dropDraft(id: string, draft: Draft) {
    this.#drafts.delete(id)
    this.#rejected.delete(id)
    this.#storage.delete(id, draft)
  }

  #schedule(id: string, delay: number) {
    clearTimeout(this.#timers.get(id))
    this.#timers.set(
      id,
      setTimeout(() => void this.save(id), delay),
    )
  }

  #saveAll(keepalive = false) {
    for (const id of this.#drafts.keys()) void this.save(id, keepalive)
  }

  #recovered() {
    this.#failing = false
    this.#retryDelay = RETRY_MIN_MS
  }

  #retryLater() {
    this.#failing = true
    clearTimeout(this.#retryTimer)
    this.#retryTimer = setTimeout(() => this.#saveAll(), this.#retryDelay)
    this.#retryDelay = Math.min(this.#retryDelay * 2, RETRY_MAX_MS)
  }
}
