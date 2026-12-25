export const THEMES = ['system', 'light', 'dark', 'black'] as const
export type Theme = (typeof THEMES)[number]
/** Colors and shapes of the whole app. */
export const LOOKS = ['default', 'layers', 'blue', 'paper'] as const
export type Look = (typeof LOOKS)[number]

declare global {
  /** From public/theme.js, which also calls it before the page is drawn. */
  var applyLook: (theme: Theme, look: Look) => void
}

const THEME_KEY = 'noteep:theme'
const LOOK_KEY = 'noteep:look'
const LANGUAGE_KEY = 'noteep:language'
const COMPARE_KEY = 'noteep:whole-versions'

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
  #look = $state<Look>('default')
  #compareVersions = $state(read(COMPARE_KEY) === null)
  readonly language = read(LANGUAGE_KEY)

  constructor() {
    this.#theme = THEMES.find((theme) => theme === read(THEME_KEY)) ?? 'system'
    this.#look = LOOKS.find((look) => look === read(LOOK_KEY)) ?? 'default'
  }

  get theme() {
    return this.#theme
  }

  set theme(theme: Theme) {
    this.#theme = theme
    write(THEME_KEY, theme === 'system' ? null : theme)
    applyLook(theme, this.#look)
  }

  get look() {
    return this.#look
  }

  set look(look: Look) {
    this.#look = look
    write(LOOK_KEY, look === 'default' ? null : look)
    applyLook(this.#theme, look)
  }

  /** Older versions show what is different, or just the version itself. */
  get compareVersions() {
    return this.#compareVersions
  }

  set compareVersions(value: boolean) {
    this.#compareVersions = value
    write(COMPARE_KEY, value ? null : '1')
  }

  /** Null follows the browser. Texts are read once, so the page starts again. */
  setLanguage(language: string | null) {
    write(LANGUAGE_KEY, language)
    location.reload()
  }
}

export const settings = new Settings()
