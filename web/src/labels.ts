import { MAX_LABEL_LENGTH } from '../../shared/types.ts'

/** Text typed by the user as a label. An existing one is used when only letter case differs. */
export const cleanLabel = (text: string, existing: string[]): string => {
  const label = text.trim().replace(/\s+/g, ' ').slice(0, MAX_LABEL_LENGTH)
  const lower = label.toLocaleLowerCase()
  return (
    existing.find((item) => item === label) ??
    existing.find((item) => item.toLocaleLowerCase() === lower) ??
    label
  )
}
