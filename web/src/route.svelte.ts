import { isId } from '../../shared/ids.ts'
import { COLORS, type Color } from '../../shared/types.ts'

export const SETTINGS_PARTS = ['general', 'account', 'data', 'users'] as const
export type SettingsPart = (typeof SETTINGS_PARTS)[number]

export type View =
  | { name: 'notes' | 'conflicts' | 'archive' | 'trash' }
  /** Without a part it is the first one. */
  | { name: 'settings'; part?: SettingsPart }
  | { name: 'label'; label: string }
  | { name: 'color'; color: Color }

export const hrefTo = (view: View): string => {
  if (view.name === 'notes') return '#/'
  if (view.name === 'label') return `#/label/${encodeURIComponent(view.label)}`
  if (view.name === 'color') return `#/color/${view.color}`
  if (view.name === 'settings' && view.part && view.part !== 'general') {
    return `#/settings/${view.part}`
  }
  return `#/${view.name}`
}

const parseView = (path: string): View => {
  const [name, value = ''] = path.replace(/^#\/?/, '').split('/')
  if (name === 'conflicts' || name === 'archive' || name === 'trash') return { name }
  if (name === 'settings') {
    return { name, part: SETTINGS_PARTS.find((part) => part === value) ?? 'general' }
  }
  if (name === 'color' && COLORS.includes(value as Color)) {
    return { name, color: value as Color }
  }
  if (name === 'label' && value) {
    try {
      return { name, label: decodeURIComponent(value) }
    } catch {
      // A damaged address, show all notes.
    }
  }
  return { name: 'notes' }
}

const read = (): { view: View; noteId: string | null } => {
  const [path = '', query = ''] = location.hash.split('?')
  const id = new URLSearchParams(query).get('note')
  return { view: parseView(path), noteId: isId(id) ? id : null }
}

/** Something above the page that the back button closes first: the open note, a window, a menu. */
interface Layer {
  /** The address while it is the top one. */
  href: string
  /** Returns false when it has to stay open. */
  close: () => unknown
}

/** What the browser remembers about an entry of its history. */
interface Entry {
  /** How many layers are open in it. */
  depth: number
  scroll?: number
}

/** If the browser never answers, for example when the entry is gone. */
const TRAVEL_TIMEOUT_MS = 1000

/**
 * An app on the home screen of an iPhone has no back button. A finger from the edge would only slide
 * whole pages there, so the app stays in one entry and there is nothing to slide to.
 */
const hasBack = !(
  (navigator as { standalone?: boolean }).standalone === true && navigator.maxTouchPoints > 0
)

const entry = (): Entry | null => (history.state as Entry | null) ?? null

/**
 * The view and the open note are in the address. Every open layer has its own entry in the history of
 * the browser, so the back button closes only the top one. The page changes at once and the history
 * follows it, because the browser moves in it only with a delay.
 */
class Route {
  view = $state.raw<View>(read().view)
  noteId = $state(read().noteId)
  /** Opened by a click or a key, not from an address. */
  openedHere = $state(false)
  /** Where the view was left. A new one starts at the top. */
  scroll = entry()?.scroll ?? 0
  readonly #layers: Layer[] = []
  /** A view that does not have its entry yet. */
  #next: { href: string; leftAt: number } | null = null
  #scheduled = false
  #travelling: ReturnType<typeof setTimeout> | null = null

  constructor() {
    history.scrollRestoration = 'manual'
    // After a reload nothing is open except for the note in the address.
    history.replaceState({ ...entry(), depth: 0 }, '')
    addEventListener('popstate', () => this.#onmove())
    addEventListener('hashchange', () => {
      if (!entry()) this.#onmove()
    })
    addEventListener('pagehide', () => {
      if (entry()?.depth === 0) history.replaceState({ depth: 0, scroll: scrollY }, '')
    })
    addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element).closest('a')?.getAttribute('href')
      if (!link?.startsWith('#/')) return
      event.preventDefault()
      this.visit(parseView(link))
    })
  }

  /** Opens another view, with everything above the current one closed. */
  visit(view: View) {
    const href = hrefTo(view)
    const isSame = href === hrefTo(this.view)
    this.#next = isSame ? this.#next : { href, leftAt: this.#next?.leftAt ?? scrollY }
    this.#closeLayers()
    // One opened from an address is not a layer.
    this.noteId = null
    this.openedHere = false
    this.scroll = 0
    if (isSame) scrollTo(0, 0)
    else this.view = view
    this.#schedule()
  }

  /** Changes the view without a way back to the previous one. */
  go(view: View) {
    this.#closeLayers()
    this.noteId = null
    this.openedHere = false
    this.view = view
    this.#schedule()
  }

  open(id: string) {
    this.openedHere = true
    this.noteId = id
    const close = () => {
      this.noteId = null
      this.openedHere = false
    }
    this.#layers.push({ href: `${hrefTo(this.view)}?note=${id}`, close })
    this.#schedule()
  }

  close() {
    if (!this.noteId) return
    if (this.openedHere) this.#layers.splice(this.#layers.findIndex(this.#isNote), 1)
    this.noteId = null
    this.openedHere = false
    this.#schedule()
  }

  /** Adds something that the back button closes. Returns a function to call when it is closed. */
  layer(close: () => unknown): () => void {
    const layer = { href: this.#address(), close }
    this.#layers.push(layer)
    this.#schedule()
    return () => {
      const index = this.#layers.indexOf(layer)
      if (index < 0) return
      this.#layers.splice(index, 1)
      this.#schedule()
    }
  }

  readonly #isNote = ({ href }: Layer) => href.endsWith(`?note=${this.noteId}`)

  #address(): string {
    const href = hrefTo(this.view)
    return this.noteId ? `${href}?note=${this.noteId}` : href
  }

  #closeLayers() {
    for (const { close } of this.#layers.splice(0).reverse()) close()
  }

  /** The user went back or forward, or changed the address. */
  #onmove() {
    if (this.#travelling !== null) {
      clearTimeout(this.#travelling)
      this.#travelling = null
      return this.#settle()
    }
    const state = entry()
    if (!state) this.#closeLayers()
    while (this.#layers.length > (state?.depth ?? 0)) {
      const layer = this.#layers.pop()!
      if (layer.close() === false) {
        this.#layers.push(layer)
        return this.#schedule()
      }
    }
    // A closed layer cannot be opened again by going forward.
    history.replaceState({ ...state, depth: this.#layers.length }, '')
    const { view, noteId } = read()
    this.scroll = state?.scroll ?? 0
    if (hrefTo(view) !== hrefTo(this.view)) this.view = view
    if (noteId !== this.noteId) {
      this.noteId = noteId
      this.openedHere = false
    }
  }

  #schedule() {
    if (this.#scheduled) return
    this.#scheduled = true
    // One menu often closes in the same moment as something else opens.
    queueMicrotask(() => {
      this.#scheduled = false
      this.#settle()
    })
  }

  /** Makes the history of the browser match what is open. */
  #settle() {
    if (this.#travelling !== null) return
    if (!hasBack) {
      this.#next = null
      return this.#showAddress()
    }
    const depth = entry()?.depth ?? 0
    const wanted = this.#next ? 0 : this.#layers.length
    if (depth > wanted) {
      this.#travelling = setTimeout(() => this.#onmove(), TRAVEL_TIMEOUT_MS)
      history.go(wanted - depth)
      return
    }
    if (this.#next) {
      history.replaceState({ depth: 0, scroll: this.#next.leftAt }, '')
      history.pushState({ depth: 0 }, '', this.#next.href)
      this.#next = null
    }
    for (let next = entry()?.depth ?? 0; next < this.#layers.length; next++) {
      history.pushState({ depth: next + 1 }, '', this.#layers[next]!.href)
    }
    this.#showAddress()
  }

  #showAddress() {
    const href = this.#layers.at(-1)?.href ?? this.#address()
    if (location.hash !== href && (location.hash || href !== '#/')) {
      history.replaceState(entry(), '', href)
    }
  }
}

export const route = new Route()
