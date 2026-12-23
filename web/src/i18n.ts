import type en from '../../locales/en.json'
import { settings } from './settings.svelte.ts'

export type TextKey = keyof typeof en

// A new language is only a new file in locales/. Missing texts fall back to English.
const files = import.meta.glob<Partial<Record<TextKey, string>>>('../../locales/*.json', {
  eager: true,
  import: 'default',
})
const texts = Object.fromEntries(
  Object.entries(files).map(([path, value]) => [/([^/]+)\.json$/.exec(path)![1]!, value]),
)

export const languages = Object.entries(texts).map(([code, { language: name }]) => ({
  code,
  name: name ?? code,
}))

export const language =
  [settings.language ?? '', ...navigator.languages]
    .flatMap((tag) => [tag, tag.split('-')[0]!])
    .find((tag) => tag in texts) ?? 'en'

export const t = (key: TextKey, values: Record<string, string | number> = {}): string =>
  (texts[language]?.[key] ?? texts.en![key]!).replace(/\{(\w+)\}/g, (match, name: string) =>
    String(values[name] ?? match),
  )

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
