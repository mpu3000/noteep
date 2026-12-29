import { setAccent, type Accent } from './settings.svelte.ts'

/** The same as in `tokens.css`, there it has its own shades. */
export const USUAL_ACCENT = '#a84a08'

type Rgb = [number, number, number]

const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [0, 0, 0]
/** Cards in the black style, see `tokens.css`. */
const BLACK_PAGE: Rgb = [19, 21, 23]

const parse = (hex: string) =>
  [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)) as Rgb
const format = (color: Rgb) =>
  `#${color.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`
/** A part of the second color in the first one. */
const mix = (color: Rgb, other: Rgb, part: number) =>
  color.map((value, index) => value + (other[index]! - value) * part) as Rgb

const luminance = (color: Rgb) => {
  const [r, g, b] = color.map((part) => {
    const value = Math.round(part) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrastOf = (a: Rgb, b: Rgb) => {
  const [low, high] = [luminance(a), luminance(b)].toSorted((x, y) => x - y)
  return (high! + 0.05) / (low! + 0.05)
}
export const contrast = (a: string, b: string) => contrastOf(parse(a), parse(b))

/** Moves the color towards another one, only as far as it takes to be readable on the background. */
const readable = (color: Rgb, towards: Rgb, background: Rgb, wanted: number) => {
  for (let part = 0; part < 1; part += 0.02) {
    const result = mix(color, towards, part)
    if (contrastOf(result, background) >= wanted) return result
  }
  return towards
}

/**
 * All shades of the app made from the one that was chosen. Any color can be chosen, so they are moved
 * until their text can be read.
 */
export const accentOf = (hex: string): Accent => {
  const chosen = parse(hex)
  const light = readable(chosen, BLACK, WHITE, 4.8)
  const black = readable(chosen, WHITE, BLACK_PAGE, 7)
  // Closer to what was chosen, so that a yellow does not become gray.
  const lightCurrent = mix(mix(chosen, light, 0.3), WHITE, 0.75)
  const blackCurrent = mix(black, BLACK, 0.7)
  return {
    accent: [format(light), format(black)],
    'on-accent': ['#ffffff', format(readable(mix(chosen, BLACK, 0.8), BLACK, black, 6))],
    current: [format(lightCurrent), format(blackCurrent)],
    'on-current': [
      format(readable(light, BLACK, lightCurrent, 5.5)),
      format(readable(black, WHITE, blackCurrent, 5.5)),
    ],
  }
}

/** Null brings back the usual color. */
export const showAccent = (hex: string | null) => setAccent(hex === null ? null : accentOf(hex))

/** Only until something is chosen. */
export const previewAccent = (hex: string) => applyAccent(accentOf(hex))
