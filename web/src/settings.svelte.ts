export const THEMES = ['system', 'light', 'dark', 'black'] as const
export type Theme = (typeof THEMES)[number]
/** Colors and shapes of the whole app. */
export const LOOKS = [
  'default',
  'layers',
  'blue',
  'yellow',
  'yellowWhite',
  'paper',
  'paperWhite',
  'paperYellow',
  'paperYellowWhite',
] as const
export type Look = (typeof LOOKS)[number]
/** Checked boxes in the color of the style, or black in all of them. */
export const CHECKBOXES = ['style', 'plain'] as const
export type Checkboxes = (typeof CHECKBOXES)[number]

declare global {
  /** From public/theme.js, which also calls it before the page is drawn. */
  var applyLook: (theme: Theme, look: Look, checkboxes: Checkboxes) => void
}

const THEME_KEY = 'noteep:theme'
const LOOK_KEY = 'noteep:look'
const CHECKBOXES_KEY = 'noteep:checkboxes'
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
  #look = $state<Look>('default')
  #checkboxes = $state<Checkboxes>('style')
  readonly language = read(LANGUAGE_KEY)

  constructor() {
    this.#theme = THEMES.find((theme) => theme === read(THEME_KEY)) ?? 'system'
    this.#look = LOOKS.find((look) => look === read(LOOK_KEY)) ?? 'default'
    this.#checkboxes = read(CHECKBOXES_KEY) === 'plain' ? 'plain' : 'style'
  }

  get theme() {
    return this.#theme
  }

  set theme(theme: Theme) {
    this.#theme = theme
    write(THEME_KEY, theme === 'system' ? null : theme)
    this.#apply()
  }

  get look() {
    return this.#look
  }

  set look(look: Look) {
    this.#look = look
    write(LOOK_KEY, look === 'default' ? null : look)
    this.#apply()
  }

  get checkboxes() {
    return this.#checkboxes
  }

  set checkboxes(checkboxes: Checkboxes) {
    this.#checkboxes = checkboxes
    write(CHECKBOXES_KEY, checkboxes === 'style' ? null : checkboxes)
    this.#apply()
  }

  #apply() {
    applyLook(this.#theme, this.#look, this.#checkboxes)
  }

  /** Null follows the browser. Texts are read once, so the page starts again. */
  setLanguage(language: string | null) {
    write(LANGUAGE_KEY, language)
    location.reload()
  }
}

export const settings = new Settings()
