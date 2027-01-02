import en from '../../locales/en.json'
import { settings } from './settings.svelte.ts'

export type TextKey = keyof typeof en

/** Languages with more plurals give a text for each of them, `other` is for the rest. */
type Text = string | ({ other: string } & Partial<Record<Intl.LDMLPluralRule, string>>)
type Texts = Partial<Record<TextKey, Text>>

// A new language is only a new file in locales/. Missing texts fall back to English.
const files = Object.fromEntries(
  Object.entries(
    import.meta.glob<Texts>(['../../locales/*.json', '!**/en.json'], { import: 'default' }),
  ).map(([path, load]) => [/([^/]+)\.json$/.exec(path)![1]!, load]),
)

/** A language calls itself by its own name. */
const nameOf = (code: string): string => {
  const name = new Intl.DisplayNames(code, { type: 'language' }).of(code) ?? code
  return name.charAt(0).toLocaleUpperCase(code) + name.slice(1)
}

/** Only the settings need the names, and finding them is not free. */
export const allLanguages = () =>
  ['en', ...Object.keys(files)]
    .map((code) => ({ code, name: nameOf(code) }))
    .sort((a, b) => a.name.localeCompare(b.name))

export const language =
  [settings.language ?? '', ...navigator.languages]
    .flatMap((tag) => [tag, tag.split('-')[0]!])
    .find((tag) => tag === 'en' || Object.hasOwn(files, tag)) ?? 'en'

const plurals = new Intl.PluralRules(language)
let texts: Texts = en

/** Only the language in use is loaded. Has to be done before the first `t()`. */
export const loadTexts = async (): Promise<void> => {
  // English is better than an app that does not open.
  texts = (await files[language]?.().catch(() => null)) ?? en
}

export const t = (key: TextKey, values: Record<string, string | number> = {}): string => {
  const text = texts[key] ?? en[key]
  const form =
    typeof text === 'string' ? text : (text[plurals.select(Number(values.count))] ?? text.other)
  return form.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match))
}

/** 12 or 24 hours as the user is used to, regardless of the language of the app. */
const { hourCycle } = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions()
const time = { hour: 'numeric', minute: '2-digit', hourCycle } as const
const date = { day: 'numeric', month: 'short' } as const

/** Only the time for today, with a date for older days. */
export const formatTime = (iso: string): string => {
  const value = new Date(iso)
  const now = new Date()
  const isToday = value.toDateString() === now.toDateString()
  const isThisYear = value.getFullYear() === now.getFullYear()
  return new Intl.DateTimeFormat(language, {
    ...time,
    ...(!isToday && date),
    ...(!isThisYear && { year: 'numeric' }),
  }).format(value)
}

/** Among other days a time alone would not be clear. */
export const formatDayTime = (iso: string): string =>
  new Date(iso).toDateString() === new Date().toDateString()
    ? t('todayAt', { time: formatTime(iso) })
    : formatTime(iso)
