import { randomInt } from 'node:crypto'

// Without characters that are easy to mix up.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

/** Easy to copy by hand, for example `h7kqp-2mxw9`. Each group has almost 25 bits. */
export const randomCode = (groups: number): string =>
  Array.from({ length: groups }, () =>
    Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''),
  ).join('-')

export const temporaryPassword = (): string => randomCode(4)
