import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import en from '../../locales/en.json'

const FOLDER = new URL('../../locales/', import.meta.url)
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()

test.each(readdirSync(FOLDER))('%s has the same texts as English', (file) => {
  const texts = JSON.parse(readFileSync(new URL(file, FOLDER), 'utf8')) as Record<
    string,
    string | Record<string, string>
  >
  expect(Object.keys(texts)).toEqual(Object.keys(en))

  const { pluralCategories } = new Intl.PluralRules(file.replace('.json', '')).resolvedOptions()
  for (const [key, text] of Object.entries(texts)) {
    const forms = typeof text === 'string' ? { other: text } : text
    expect(forms.other, key).toBeTruthy()
    for (const [plural, form] of Object.entries(forms)) {
      expect(pluralCategories, key).toContain(plural)
      expect(placeholders(form), key).toEqual(placeholders(en[key as keyof typeof en]))
      expect(form, key).toBe(form.trim())
    }
  }
})
