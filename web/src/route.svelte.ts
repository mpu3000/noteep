import { isId } from '../../shared/ids.ts'
import { COLORS, type Color } from '../../shared/types.ts'

export type View =
  | { name: 'notes' | 'archive' | 'trash' | 'settings' }
  | { name: 'label'; label: string }
  | { name: 'color'; color: Color }

export const hrefTo = (view: View): string => {
  if (view.name === 'notes') return '#/'
  if (view.name === 'label') return `#/label/${encodeURIComponent(view.label)}`
  if (view.name === 'color') return `#/color/${view.color}`
  return `#/${view.name}`
}

const parseView = (path: string): View => {
  const [name, value = ''] = path.replace(/^#\/?/, '').split('/')
  if (name === 'archive' || name === 'trash' || name === 'settings') return { name }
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

/** The view and the open note are in the address, so the back button works as expected. */
class Route {
  view = $state.raw<View>(read().view)
  noteId = $state(read().noteId)
  /** Opened by a click or a key, not from an address. */
  openedHere = $state(false)

  constructor() {
    addEventListener('hashchange', () => {
      const { view, noteId } = read()
      if (hrefTo(view) !== hrefTo(this.view)) this.view = view
      this.noteId = noteId
      if (!noteId) this.openedHere = false
    })
  }

  open(id: string) {
    this.openedHere = true
    location.hash = `${hrefTo(this.view)}?note=${id}`
    this.noteId = id
  }

  /** Switches the open note without a new step in history. */
  replace(id: string) {
    history.replaceState(null, '', `${hrefTo(this.view)}?note=${id}`)
    this.noteId = id
  }

  close() {
    if (!this.noteId) return
    this.noteId = null
    if (this.openedHere) history.back()
    else history.replaceState(null, '', hrefTo(this.view))
    this.openedHere = false
  }

  go(view: View) {
    history.replaceState(null, '', hrefTo(view))
    this.view = view
    this.noteId = null
    this.openedHere = false
  }
}

export const route = new Route()
