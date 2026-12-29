import type { SessionResponse, User } from '../../shared/types.ts'
import { api, ApiError, errorText, setApiUser } from './api.ts'
import { confirmation } from './confirm.svelte.ts'
import { t } from './i18n.ts'
import type { TakeoutImport } from './import/takeout.svelte.ts'
import { route } from './route.svelte.ts'
import { lastUser } from './store/last-user.ts'
import { LocalCopy } from './store/local-copy.ts'
import { NotesStore } from './store/notes.svelte.ts'

const NOTICE_MS = 6000
/** Counted from when the message disappears. Later nobody remembers what Ctrl+Z would undo. */
const ACTION_MS = 60_000
/** With a copy of notes here, the app does not wait for the server any longer. */
const START_TIMEOUT_MS = 300

type View = 'loading' | 'unreachable' | 'setup' | 'login' | 'newPassword' | 'notes'

interface NoticeAction {
  label: string
  run: () => void
}

/** Who is signed in and which screen to show. */
class Session {
  view = $state<View>('loading')
  notes = $state.raw<NotesStore | null>(null)
  /** Has to choose a new password first. */
  user = $state.raw<User | null>(null)
  /** Signed out by the server. Notes stay in memory until the same user comes back. */
  expired = $state(false)
  /** Kept here, so that leaving the settings does not hide a running import. */
  importJob = $state.raw<TakeoutImport | null>(null)
  notice = $state('')
  noticeAction = $state.raw<NoticeAction | null>(null)
  #noticeTimer: ReturnType<typeof setTimeout> | undefined
  #stop: (() => void) | null = null

  async load() {
    this.view = 'loading'
    const known = lastUser.get()
    const answer = api.session().catch(() => null)
    const timeout = new Promise<null>((resolve) => setTimeout(resolve, START_TIMEOUT_MS, null))
    const session = await (known ? Promise.race([answer, timeout]) : answer)
    if (session?.user) this.signIn(session.user)
    else if (session) await this.#showLogin(session)
    // The first request for notes finds out whether the user is still signed in.
    else if (known) this.signIn(known)
    else this.view = 'unreachable'
  }

  async #showLogin({ needsSetup, signedOut }: SessionResponse) {
    this.view = needsSetup ? 'setup' : 'login'
    if (!signedOut) return
    // Signed out from another device, so the notes must not stay on this one.
    const known = lastUser.get()
    lastUser.clear()
    const { notes } = this
    this.notes = null
    if (notes) await notes.removeCopy()
    else if (known) await new LocalCopy(known.id).removeNotes()
  }

  signIn(user: User) {
    setApiUser(user.id)
    if (user.mustChangePassword) {
      this.user = user
      this.view = 'newPassword'
      return
    }
    if (this.notes?.user.id !== user.id) {
      // The next person must not see where this one was.
      if (this.notes) route.go({ name: 'notes' })
      this.notes = new NotesStore(user, {
        onRefusedImage: (error) => this.notify(`${t('uploadFailed')} ${errorText(error)}`),
        onSignedOut: () => void this.#expire(),
      })
    }
    this.#stop?.()
    this.#stop = this.notes!.start()
    this.expired = false
    this.view = 'notes'
    lastUser.set(user)
    // Without this a browser may delete the notes when it needs space.
    void navigator.storage?.persist?.()
  }

  async signOut() {
    const saved = await this.notes?.saveEverything()
    if (this.view !== 'notes') return
    if (saved === false && !(await confirmation.ask(t('logoutUnsaved'), t('logout'), true))) return
    try {
      await api.logout()
    } catch {
      this.notify(t('logoutFailed'))
      return
    }
    this.#stop?.()
    lastUser.clear()
    await this.notes?.forget()
    this.notes = null
    this.notify('')
    // The next person must not see where this one was.
    route.go({ name: 'notes' })
    this.view = 'login'
  }

  /** Text for an error of a request that needs an account. Shows the sign-in when there is none. */
  explain(error: unknown): string {
    if (error instanceof ApiError && error.code === 'unauthorized') void this.#expire()
    return errorText(error)
  }

  /** Shows a message for a while, an empty one hides it. */
  notify(text: string, action: NoticeAction | null = null) {
    clearTimeout(this.#noticeTimer)
    this.notice = text
    this.noticeAction = action
    this.#noticeTimer = setTimeout(() => this.hideNotice(), NOTICE_MS)
  }

  /** Its action still works for a while, for those who press Ctrl+Z. */
  hideNotice() {
    clearTimeout(this.#noticeTimer)
    this.notice = ''
    this.#noticeTimer = setTimeout(() => (this.noticeAction = null), ACTION_MS)
  }

  /** Also works for a while after the message has disappeared. Returns false when there is nothing. */
  runNoticeAction(): boolean {
    const action = this.noticeAction
    if (!action) return false
    this.notify('')
    action.run()
    return true
  }

  async #expire() {
    this.#stop?.()
    confirmation.answer(false)
    this.importJob = null
    this.expired = true
    this.view = 'login'
    const session = await api.session().catch(() => null)
    // The user may have signed in again meanwhile.
    if (!session || !this.expired) return
    // Someone signed in on another tab.
    if (session.user) this.signIn(session.user)
    else await this.#showLogin(session)
  }
}

export const session = new Session()
