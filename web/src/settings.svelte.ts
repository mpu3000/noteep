export type Theme = 'system' | 'light' | 'dark'

const THEME_KEY = 'noteep:theme'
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
  #compareVersions = $state(read(COMPARE_KEY) === null)
  readonly language = read(LANGUAGE_KEY)

  constructor() {
    const theme = read(THEME_KEY)
    if (theme === 'light' || theme === 'dark') this.#theme = theme
  }

  get theme() {
    return this.#theme
  }

  /** The same is done by public/theme.js before the page is drawn. */
  set theme(theme: Theme) {
    this.#theme = theme
    write(THEME_KEY, theme === 'system' ? null : theme)
    if (theme === 'system') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = theme
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      const dark = theme === 'system' ? meta.media.includes('dark') : theme === 'dark'
      meta.content = dark ? '#1b1d1f' : '#ffffff'
    }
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
