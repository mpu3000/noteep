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
