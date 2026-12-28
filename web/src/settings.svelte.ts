export const THEMES = ['system', 'light', 'black'] as const
type Theme = (typeof THEMES)[number]
declare global {
  /** From public/theme.js, which also calls it before the page is drawn. */
  var applyTheme: (theme: Theme) => void
  var applyAccent: (accent: Accent | null) => void
}

/** Every shade for the light and the black style. */
export type Accent = Record<'accent' | 'on-accent' | 'current' | 'on-current', [string, string]>

const THEME_KEY = 'noteep:theme'
const ACCENT_KEY = 'noteep:accent'
const LANGUAGE_KEY = 'noteep:language'

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // The choice lasts until the page closes.
  }
}

/**
 * It belongs to the account, see `accent.ts`. This copy is only for the first paint and leaves the
 * browser with the user.
 */
export const setAccent = (accent: Accent | null) => {
  write(ACCENT_KEY, accent && JSON.stringify(accent))
  applyAccent(accent)
}

/** Belongs to the device, not to the account: a phone can be dark and a computer light. */
class Settings {
  #theme = $state<Theme>('system')
  readonly language = read(LANGUAGE_KEY)

  constructor() {
    this.#theme = THEMES.find((theme) => theme === read(THEME_KEY)) ?? 'system'
  }

  get theme() {
    return this.#theme
  }

  set theme(theme: Theme) {
    this.#theme = theme
    write(THEME_KEY, theme === 'system' ? null : theme)
    applyTheme(theme)
  }

  /** Null follows the browser. Texts are read once, so the page starts again. */
  setLanguage(language: string | null) {
    write(LANGUAGE_KEY, language)
    location.reload()
  }
}

export const settings = new Settings()
