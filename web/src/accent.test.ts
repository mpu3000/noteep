import { expect, it } from 'vitest'
import { accentOf, contrast } from './accent.ts'

const random = () =>
  `#${Math.floor(Math.random() * 0x1000000)
    .toString(16)
    .padStart(6, '0')}`

it('makes readable shades from any color', () => {
  const chosen = ['#000000', '#ffffff', '#ffff00', '#0000ff', '#808080', '#a84a08']
  for (const hex of [...chosen, ...Array.from({ length: 500 }, random)]) {
    const shades = accentOf(hex)
    for (const [style, page] of ['#ffffff', '#131517'].entries()) {
      const [accent, onAccent, current, onCurrent] = [
        shades.accent[style]!,
        shades['on-accent'][style]!,
        shades.current[style]!,
        shades['on-current'][style]!,
      ]
      expect(contrast(accent, page), `${hex} on the page`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(accent, onAccent), `text on ${hex}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(current, onCurrent), `current ${hex}`).toBeGreaterThanOrEqual(4.5)
    }
  }
})

it('keeps a color that can be read', () => {
  expect(accentOf('#0b4f96').accent[0]).toBe('#0b4f96')
  expect(accentOf('#9cc8f7').accent[1]).toBe('#9cc8f7')
})
