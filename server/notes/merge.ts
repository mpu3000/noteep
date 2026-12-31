import { diffIndices } from 'node-diff3'

export interface Text {
  title: string
  body: string
}

export interface Merged extends Text {
  /** The same text with the other form of every disputed place. Null when there is none. */
  other: Text | null
}

/** Lines `at` to `at + count` of the original are replaced by `lines`. */
interface Change {
  at: number
  count: number
  lines: string[]
}

/** Comparing long texts would block the server, they are left to the user. */
const MAX_LINES = 5000
/** 500 changed lines, more of them are compared less exactly. */
const MAX_PAIRS = 250_000
/** The same for long lines, by how many characters would be compared. */
const MAX_COMPARED = 50_000_000

const isListItem = (line: string) => /^\s*(?:[-*+]|\d+[.)])\s/.test(line)

/** The place where the texts differ as one change. Null when they are the same. */
const changedPart = (from: string[], to: string[]): Change | null => {
  let start = 0
  while (start < from.length && start < to.length && from[start] === to[start]) start++
  let end = 0
  const rest = Math.min(from.length, to.length) - start
  while (end < rest && from.at(-1 - end) === to.at(-1 - end)) end++
  const change = {
    at: start,
    count: from.length - end - start,
    lines: to.slice(start, to.length - end),
  }
  return change.count + change.lines.length > 0 ? change : null
}

const diff = (from: string[], to: string[]): Change[] => {
  const part = changedPart(from, to)
  if (!part) return []
  const before = from.slice(part.at, part.at + part.count)
  return diffIndices(before, part.lines).map(({ buffer1: [at, count], buffer2Content }) => ({
    at: part.at + at,
    count,
    lines: buffer2Content,
  }))
}

const withoutMarker = (line: string) => line.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '')

interface Line {
  line: string
  isEmpty: boolean
  /** All items of a list start the same. */
  text: string
}
const toLine = (line: string): Line => ({
  line,
  isEmpty: !line.trim(),
  text: withoutMarker(line),
})

/** How likely one line is an edit of the other. Lines are equal, edited (below 1) or unrelated. */
const similarity = (a: Line, b: Line): number => {
  // More than two edited lines, so that a list never shifts by one.
  if (a.line === b.line) return 2
  // An empty line only separates paragraphs.
  if (a.isEmpty || b.isEmpty) return 0
  const [x, y] = [a.text, b.text]
  const shorter = Math.min(x.length, y.length)
  let start = 0
  while (start < shorter && x.charCodeAt(start) === y.charCodeAt(start)) start++
  let end = 0
  while (
    end < shorter - start &&
    x.charCodeAt(x.length - 1 - end) === y.charCodeAt(y.length - 1 - end)
  ) {
    end++
  }
  // Even different lines are rather an edit than a deletion next to an addition.
  if (shorter === 0) return 0.01
  const common = start + end
  // Mostly by the shorter one, a line can grow a lot by an edit.
  return 0.01 + (0.9 * common) / shorter + (0.05 * common) / Math.max(x.length, y.length)
}

/** Finds which new line comes from which old one, in the same order. -1 means a new line. */
const pairLines = (from: string[], to: string[]): number[] => {
  const [before, after] = [from.map(toLine), to.map(toLine)]
  const [n, m] = [before.length, after.length]
  const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const both = similarity(before[i]!, after[j]!)
      const skipped = Math.max(best[i + 1]![j]!, best[i]![j + 1]!)
      best[i]![j] = both > 0 ? Math.max(skipped, both + best[i + 1]![j + 1]!) : skipped
    }
  }
  const pairs: number[] = []
  let i = 0
  for (let j = 0; j < m;) {
    if (i < n && best[i]![j] === best[i + 1]![j]) i++
    else if (i < n && best[i]![j] !== best[i]![j + 1]) {
      pairs.push(i++)
      j++
    } else {
      pairs.push(-1)
      j++
    }
  }
  return pairs
}

const lengthOf = (lines: string[]) => lines.reduce((sum, line) => sum + line.length, 0)
const isTooLong = (before: string[], after: string[]): boolean =>
  before.length * after.length > MAX_PAIRS ||
  Math.min(lengthOf(before) * after.length, lengthOf(after) * before.length) > MAX_COMPARED

/** One change for each line. Neighbors changed on two devices, like items of a list, do not clash. */
const changedLines = (base: string[], to: string[]): Change[] => {
  const part = changedPart(base, to)
  if (!part) return []
  // Pairing is more exact than a usual comparison, which is misled by empty lines.
  const before = base.slice(part.at, part.at + part.count)
  const changes = isTooLong(before, part.lines) ? diff(base, to) : [part]
  return changes.flatMap(({ at, count, lines }) => {
    const before = base.slice(at, at + count)
    const pairs = isTooLong(before, lines)
      ? lines.map((_, j) => (j < count ? j : -1))
      : pairLines(before, lines)
    const replaced = Array.from({ length: count }, (): string[] => [])
    const single: Change[] = []
    let next = 0
    pairs.forEach((from, j) => {
      const line = lines[j]!
      if (from === -1) single.push({ at: at + next, count: 0, lines: [line] })
      else {
        replaced[from] = [line]
        next = from + 1
      }
    })
    replaced.forEach((line, i) => {
      if (!isSame(line, [base[at + i]!])) single.push({ at: at + i, count: 1, lines: line })
    })
    return single
  })
}

const isSame = (a: string[], b: string[]) =>
  a.length === b.length && a.every((line, i) => line === b[i])

const contains = (whole: string[], part: string[]) => {
  let found = 0
  for (const line of whole) if (line === part[found]) found++
  return found === part.length
}

/** Common lines once, where they differ the first ones go before the others. */
const union = (first: string[], second: string[], separate: boolean): string[] => {
  const result: string[] = []
  let at = 0
  for (const change of diff(first, second)) {
    result.push(...first.slice(at, change.at + change.count))
    const [last, next] = [result.at(-1), change.lines[0]]
    // Two lines right after each other would become one paragraph.
    if (separate && change.count > 0 && last && next && !(isListItem(last) && isListItem(next))) {
      result.push('')
    }
    result.push(...change.lines)
    at = change.at + change.count
  }
  return [...result, ...first.slice(at)]
}

/** Both devices added something to the same place. */
const joinAdded = (ours: string[], theirs: string[]): string[] => {
  if (contains(ours, theirs)) return ours
  if (contains(theirs, ours)) return theirs
  const areItems = [...ours, ...theirs].every((line) => isListItem(line) || !line.trim())
  return areItems ? union(ours, theirs, false) : [...ours, ...theirs]
}

const mergeLines = (base: string[], ours: string[], theirs: string[]) => {
  const merged: string[] = []
  const other: string[] = []
  let clash = false
  const add = (lines: string[]) => {
    merged.push(...lines)
    other.push(...lines)
  }
  // At most one replaced line and one addition before it for each place.
  const index = (to: string[]) => {
    const [added, replaced] = [new Map<number, string[]>(), new Map<number, string[]>()]
    for (const { at, count, lines } of changedLines(base, to)) {
      const map = count === 0 ? added : replaced
      map.set(at, [...(map.get(at) ?? []), ...lines])
    }
    return { added, replaced }
  }
  const [a, b] = [index(ours), index(theirs)]
  for (let at = 0; at <= base.length; at++) {
    add(joinAdded(a.added.get(at) ?? [], b.added.get(at) ?? []))
    if (at === base.length) break
    const line = [base[at]!]
    const [mine, their] = [a.replaced.get(at), b.replaced.get(at)]
    if (mine && their && !isSame(mine, their)) {
      clash = true
      merged.push(...mine)
      other.push(...their)
    } else add(mine ?? their ?? line)
  }
  return { merged, other, clash }
}

const toLines = (text: string) => (text ? text.split('\n') : [])

/**
 * Three-way merge by lines. `ours` is what the server has, `theirs` came from a device that started
 * from `base`. Where both changed the same line, the text keeps ours and `other` has theirs. Without
 * a known base nothing can be merged.
 */
export const mergeTexts = (base: Text | null, ours: Text, theirs: Text): Merged => {
  const whole = { ...ours, other: theirs }
  if (!base) return whole
  const lines = [base.body, ours.body, theirs.body].map(toLines)
  if (lines.some((list) => list.length > MAX_LINES)) return whole
  const { merged, other, clash } = mergeLines(lines[0]!, lines[1]!, lines[2]!)
  const titleClash =
    ours.title !== base.title && theirs.title !== base.title && ours.title !== theirs.title
  const title = ours.title === base.title ? theirs.title : ours.title
  return {
    title,
    body: merged.join('\n'),
    other:
      clash || titleClash
        ? { title: titleClash ? theirs.title : title, body: other.join('\n') }
        : null,
  }
}

/** Everything from both versions, for a conflict the user does not want to decide. */
export const joinTexts = (current: Text, other: Text): Text => {
  const titles = [current.title, other.title].filter(Boolean)
  const [ours, theirs] = [toLines(current.body), toLines(other.body)]
  const isLong = ours.length > MAX_LINES || theirs.length > MAX_LINES
  return {
    title: [...new Set(titles)].join(' / '),
    body: isLong ? `${current.body}\n\n${other.body}` : union(ours, theirs, true).join('\n'),
  }
}
