import { encodeTime } from 'ulid'

const CHARS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** cyrb53. The browser offers real hashes only over HTTPS, and nobody attacks their own import. */
const hash = (text: string, seed: number): [number, number] => {
  let a = 0xdeadbeef ^ seed
  let b = 0x41c6ce57 ^ seed
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return [a >>> 0, b >>> 0]
}

/**
 * The same source always gets the same id, so an import that was cut off or repeated never creates
 * a note twice.
 */
export const stableId = (time: number, source: string): string => {
  const bits = [0, 1].flatMap((seed) => hash(source, seed))
  // Four characters from each 32 bits.
  const random = bits.map((part) =>
    [0, 5, 10, 15].map((shift) => CHARS[(part >>> shift) & 31]).join(''),
  )
  return encodeTime(time) + random.join('')
}
