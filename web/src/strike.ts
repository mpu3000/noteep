import { isStill } from './motion.ts'

const MS = 180

/**
 * Crosses out the text of a checked item from left to right, line by line. At the end the usual line
 * takes over. Nothing is added to the page, because the editor would take it for a change of the text.
 */
export const strike = (text: Element | null | undefined) => {
  if (!text || isStill()) return
  const box = text.getBoundingClientRect()
  const range = document.createRange()
  range.selectNodeContents(text)
  const lines: { left: number; right: number; top: number; height: number }[] = []
  for (const { left, right, top, height } of range.getClientRects()) {
    const line = lines.at(-1)
    if (line && top < line.top + line.height / 2) {
      line.left = Math.min(line.left, left)
      line.right = Math.max(line.right, right)
    } else lines.push({ left, right, top, height })
  }
  const length = lines.reduce((sum, { left, right }) => sum + right - left, 0)
  if (length === 0) return
  const { color, fontSize } = getComputedStyle(text)
  const thickness = Math.max(1, Math.round(parseFloat(fontSize) / 16))
  const each = (value: (line: (typeof lines)[number]) => string) => lines.map(value).join(', ')
  const frame = (done: number) => {
    let rest = done * length
    return {
      offset: done,
      backgroundSize: each(({ left, right }) => {
        const width = Math.min(right - left, Math.max(0, rest))
        rest -= right - left
        return `${width}px ${thickness}px`
      }),
      backgroundImage: each(() => `linear-gradient(${color}, ${color})`),
      backgroundPosition: each(
        ({ left, top, height }) => `${left - box.left}px ${top - box.top + height * 0.56}px`,
      ),
      backgroundRepeat: 'no-repeat',
      textDecorationColor: 'transparent',
    }
  }
  let done = 0
  const frames = [frame(0)]
  for (const { left, right } of lines) frames.push(frame((done += right - left) / length))
  text.animate(frames, { duration: MS })
}
