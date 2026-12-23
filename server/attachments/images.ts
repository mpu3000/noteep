import sharp from 'sharp'

const MAX_SIDE = 2560
/** Cards are narrow, so the width decides how sharp a thumbnail is. */
const THUMBNAIL_WIDTH = 400
const THUMBNAIL_MAX_HEIGHT = 1000
/** A small file can unpack to gigabytes. Photos from 108 Mpx phones still fit. */
const MAX_PIXELS = 120_000_000

sharp.cache(false)

const startsWith = (data: Uint8Array, at: number, text: string) =>
  Buffer.from(data.subarray(at, at + text.length)).toString('latin1') === text

/** Decided by content, never by a file name. Keeps formats like SVG away from the decoder. */
export const isSupportedImage = (data: Uint8Array): boolean =>
  startsWith(data, 0, '\xff\xd8\xff') ||
  startsWith(data, 0, '\x89PNG\r\n\x1a\n') ||
  startsWith(data, 0, 'GIF8') ||
  (startsWith(data, 0, 'RIFF') && startsWith(data, 8, 'WEBP'))

export interface ProcessedImage {
  full: Buffer
  thumbnail: Buffer
}

// A large photo takes hundreds of megabytes while it is decoded, so one at a time.
let queue: Promise<unknown> = Promise.resolve()

const convert = async (data: Uint8Array): Promise<ProcessedImage | null> => {
  try {
    const full = await sharp(data, { animated: true, limitInputPixels: MAX_PIXELS })
      .autoOrient()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .keepExif()
      .webp({ quality: 85 })
      .timeout({ seconds: 60 })
      .toBuffer()
    const thumbnail = await sharp(full)
      .resize({
        width: THUMBNAIL_WIDTH,
        height: THUMBNAIL_MAX_HEIGHT,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 75 })
      .toBuffer()
    return { full, thumbnail }
  } catch {
    return null
  }
}

/** Returns null for a damaged file. */
export const processImage = (data: Uint8Array): Promise<ProcessedImage | null> => {
  const run = queue.then(() => convert(data))
  queue = run
  return run
}
