/** Same shape on both sides of a save, so an untouched note always has the same hash. */
export const normalizeBody = (body: string): string =>
  body
    .replace(/\r\n?/g, '\n')
    .replace(/^(?:[ \t]*\n)+/, '')
    .trimEnd()

export const normalizeTitle = (title: string): string => title.replace(/\s+/g, ' ').trim()
