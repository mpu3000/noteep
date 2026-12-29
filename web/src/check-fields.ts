import { t } from './i18n.ts'

/**
 * What is wrong with the fields of a form, an empty text when nothing is. Without it the browser would
 * say it in its own language and look, so the form has `novalidate`.
 */
export const checkFields = (form: HTMLFormElement): string => {
  const field = [...form.querySelectorAll('input')].find(({ validity }) => !validity.valid)
  if (!field) return ''
  field.focus()
  if (field.validity.tooShort) return t('error_invalid_password', { min: field.minLength })
  return t('fieldEmpty', { name: field.labels?.[0]?.textContent ?? '' })
}
