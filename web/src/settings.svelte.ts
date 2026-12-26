export const THEMES = ['system', 'light', 'black'] as const
export type Theme = (typeof THEMES)[number]
/** The color of the app. */
export const ACCENTS = ['rust', 'ginger', 'copper', 'caramel', 'bronze', 'honey'] as const
export type Accent = (typeof ACCENTS)[number]

declare global {
  /** From public/theme.js, which also calls it before the page is drawn. */
  var applyLook: (theme: Theme, accent: Accent) => void
}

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

/** Belongs to the device, not to the account: a phone can be dark and a computer light. */
class Settings {
  #theme = $state<Theme>('system')
  #accent = $state<Accent>('rust')
  readonly language = read(LANGUAGE_KEY)

  constructor() {
    this.#theme = THEMES.find((theme) => theme === read(THEME_KEY)) ?? 'system'
    this.#accent = ACCENTS.find((accent) => accent === read(ACCENT_KEY)) ?? 'rust'
  }

  get theme() {
    return this.#theme
  }

  set theme(theme: Theme) {
    this.#theme = theme
    write(THEME_KEY, theme === 'system' ? null : theme)
    applyLook(theme, this.#accent)
  }

  get accent() {
    return this.#accent
  }

  set accent(accent: Accent) {
    this.#accent = accent
    write(ACCENT_KEY, accent === 'rust' ? null : accent)
    applyLook(this.#theme, accent)
  }

  /** Null follows the browser. Texts are read once, so the page starts again. */
  setLanguage(language: string | null) {
    write(LANGUAGE_KEY, language)
    location.reload()
  }
}

export const settings = new Settings()
