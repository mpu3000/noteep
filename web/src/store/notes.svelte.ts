import { SvelteMap, SvelteSet } from 'svelte/reactivity'
import { newId } from '../../../shared/ids.ts'
import { normalizeBody, normalizeTitle } from '../../../shared/normalize.ts'
import type { Note, User } from '../../../shared/types.ts'
import { api, ApiError } from '../api.ts'
import { t } from '../i18n.ts'
import { DraftStorage, type Draft } from './draft-storage.ts'

const SAVE_DELAY_MS = 1000
const SYNC_INTERVAL_MS = 60_000
const RETRY_MIN_MS = 2000
const RETRY_MAX_MS = 60_000
/** Browsers limit requests that outlive the page to 64 KB. */
const KEEPALIVE_MAX_LENGTH = 15_000
const MAX_SENT = 5

export type SaveStatus = 'saved' | 'saving' | 'retrying' | 'rejected'

type Text = { title: string; body: string }

const sameText = (a: Text, b: Text) =>
  normalizeTitle(a.title) === normalizeTitle(b.title) &&
  normalizeBody(a.body) === normalizeBody(b.body)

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
  #cursor = ''
  #syncing: Promise<void> | null = null
  #retryDelay = RETRY_MIN_MS
  #retryTimer: ReturnType<typeof setTimeout> | undefined
  #failing = $state(false)
  loaded = $state(false)

  readonly status: SaveStatus = $derived.by(() => {
    if (this.#drafts.size === 0) return 'saved'
    if (this.#rejected.size > 0) return 'rejected'
    return this.#failing ? 'retrying' : 'saving'
  })

  /** Notes for the main view, last edited first. */
  readonly list: Note[] = $derived.by(() =>
    [...new Set([...this.#notes.keys(), ...this.#drafts.keys()])]
      .map((id) => this.get(id)!)
      .filter((note) => !note.trashedAt && !note.archived)
      .sort((a, b) => b.updated.localeCompare(a.updated) || b.id.localeCompare(a.id)),
  )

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
      if (this.#drafts.size > 0 && !this.#storage.reliable) event.preventDefault()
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

  /** The note as the user sees it, including text that is not saved yet. */
  get(id: string): Note | undefined {
    const note = this.#notes.get(id)
    const draft = this.#drafts.get(id)
    if (!draft) return note
    const { title, body, created, updated } = draft
    return {
      id,
      color: 'default',
      labels: [],
      pinned: false,
      archived: false,
      revision: 0,
      hash: '',
      broken: false,
      created,
      ...note,
      // An edit brings a note back from the trash.
      trashedAt: null,
      title,
      body,
      updated,
    }
  }

  edit(id: string, text: Text) {
    const note = this.#notes.get(id)
    const previous = this.#drafts.get(id)
    const isNew = !note && !this.#saving.has(id)
    if (isNew && isEmpty(text)) {
      if (previous) this.#dropDraft(id, previous)
      return
    }
    if (!previous && note && sameText(note, text)) return
    const now = new Date().toISOString()
    this.#setDraft(id, {
      baseHash: note?.hash ?? null,
      created: note?.created ?? now,
      ...previous,
      ...text,
      updated: now,
    })
    this.#rejected.delete(id)
    this.#schedule(id, SAVE_DELAY_MS)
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

  /** Throws when the server did not confirm it. */
  async remove(id: string): Promise<void> {
    await this.save(id)
    if (this.#drafts.has(id)) throw new ApiError('network')
    if (!this.#notes.has(id)) return
    try {
      this.#accept(await api.putNote(id, { meta: { trashedAt: new Date().toISOString() } }))
    } catch (error) {
      if (error instanceof ApiError && error.code === 'unauthorized') this.#events.onSignedOut()
      throw error
    }
  }

  sync(): Promise<void> {
    return (this.#syncing ??= this.#sync().finally(() => (this.#syncing = null)))
  }

  /** Returns false when something could not be saved. */
  async saveEverything(): Promise<boolean> {
    await Promise.all([...this.#drafts.keys()].map((id) => this.save(id)))
    return this.#drafts.size === 0
  }

  /** Removes everything this user has in the browser. */
  forget() {
    for (const timer of this.#timers.values()) clearTimeout(timer)
    this.#drafts.clear()
    this.#storage.clear()
  }

  async #sync() {
    try {
      const { cursor, reset, notes } = await api.sync(this.#cursor)
      if (reset) {
        const ids = new Set(notes.map((note) => note.id))
        for (const id of [...this.#notes.keys()]) if (!ids.has(id)) this.#notes.delete(id)
      }
      for (const note of notes) {
        // A save may have finished while this answer was on its way.
        const newer = (this.#notes.get(note.id)?.revision ?? 0) > note.revision
        if (reset || !newer) this.#notes.set(note.id, note)
      }
      this.#cursor = cursor
      this.loaded = true
    } catch (error) {
      if (error instanceof ApiError && error.code === 'unauthorized') this.#events.onSignedOut()
    }
  }

  async #send(id: string, draft: Draft, keepalive: boolean): Promise<void> {
    const { title, body, baseHash, created } = draft
    // Remember what goes out: without an answer nobody knows whether it was saved.
    const sending = { ...draft, sent: [{ title, body }, ...(draft.sent ?? [])].slice(0, MAX_SENT) }
    this.#setDraft(id, sending)
    try {
      const note = await api.putNote(
        id,
        { content: { title, body, baseHash }, created },
        keepalive && title.length + body.length < KEEPALIVE_MAX_LENGTH,
      )
      this.#accept(note)
      this.#recovered()
      const current = this.#drafts.get(id)
      if (current === sending) this.#dropDraft(id, sending)
      else if (current) this.#rebase(id, current, note)
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      if (error.code === 'conflict' && error.note) {
        this.#accept(error.note)
        this.#recovered()
        const current = this.#drafts.get(id)
        // The other version is our own earlier text, only the answer got lost.
        const isOurs = current?.sent?.slice(1).some((text) => sameText(text, error.note!))
        if (current && isOurs) this.#rebase(id, current, error.note)
        else if (current) this.#splitCopy(id, current)
      } else if (error.code === 'unauthorized') this.#events.onSignedOut()
      else if (['bad_request', 'too_large', 'note_broken'].includes(error.code)) {
        this.#rejected.add(id)
      } else this.#retryLater()
    }
  }

  /** Continues a draft on top of a newer server version. */
  #rebase(id: string, draft: Draft, note: Note) {
    const { sent: _, ...rest } = draft
    this.#setDraft(id, { ...rest, baseHash: note.hash })
    this.#schedule(id, SAVE_DELAY_MS)
  }

  #splitCopy(id: string, draft: Draft) {
    const copyId = newId()
    const { title, body, updated } = draft
    this.#setDraft(copyId, {
      title: t('conflictTitle', { title }).trim(),
      body,
      baseHash: null,
      created: updated,
      updated,
    })
    this.#dropDraft(id, draft)
    this.#schedule(copyId, 0)
    this.#events.onConflict(id, copyId)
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
