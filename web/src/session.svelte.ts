import type { User } from '../../shared/types.ts'
import { api, ApiError, errorText } from './api.ts'
import { confirmation } from './confirm.svelte.ts'
import { t } from './i18n.ts'
import type { TakeoutImport } from './import/takeout.svelte.ts'
import { route } from './route.svelte.ts'
import { NotesStore } from './store/notes.svelte.ts'

const NOTICE_MS = 10_000

type View = 'loading' | 'unreachable' | 'setup' | 'login' | 'newPassword' | 'notes'

export interface NoticeAction {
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
    try {
      const { needsSetup, user } = await api.session()
      if (user) this.signIn(user)
      else this.view = needsSetup ? 'setup' : 'login'
    } catch {
      this.view = 'unreachable'
    }
  }

  signIn(user: User) {
    if (user.mustChangePassword) {
      this.user = user
      this.view = 'newPassword'
      return
    }
    if (this.notes?.user.id !== user.id) {
      this.notes = new NotesStore(user, {
        onConflict: (from, to) => {
          if (route.noteId === from) route.replace(to)
          this.notify(t('conflictNotice'))
        },
        onSignedOut: () => this.#expire(),
      })
    }
    this.#stop?.()
    this.#stop = this.notes!.start()
    this.expired = false
    this.view = 'notes'
  }

  async signOut() {
    const saved = await this.notes?.saveEverything()
    if (this.view !== 'notes') return
    if (saved === false && !(await confirmation.ask(t('logoutUnsaved'), t('logout')))) return
    try {
      await api.logout()
    } catch {
      this.notify(t('logoutFailed'))
      return
    }
    this.#stop?.()
    this.notes?.forget()
    this.notes = null
    this.notify('')
    // The next person must not see where this one was.
    route.go({ name: 'notes' })
    this.view = 'login'
  }

  /** Text for an error of a request that needs an account. Shows the sign-in when there is none. */
  explain(error: unknown): string {
    if (error instanceof ApiError && error.code === 'unauthorized') this.#expire()
    return errorText(error)
  }

  /** Shows a message for a while, an empty one hides it. */
  notify(text: string, action: NoticeAction | null = null) {
    clearTimeout(this.#noticeTimer)
    this.notice = text
    this.noticeAction = action
    this.#noticeTimer = setTimeout(() => (this.notice = ''), NOTICE_MS)
  }

  #expire() {
    this.#stop?.()
    confirmation.answer(false)
    this.importJob = null
    this.expired = true
    this.view = 'login'
  }
}

export const session = new Session()
