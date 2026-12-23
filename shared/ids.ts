import { ulid } from 'ulid'

export const newId = (): string => ulid()

/** File paths are built from ids, so nothing but a strict ULID may pass. */
export const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value)
