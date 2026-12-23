import { isId } from '../../shared/ids.ts'

const read = (): string | null => {
  const id = location.hash.replace(/^#\/note\//, '')
  return isId(id) ? id : null
}

/** The open note is in the address, so the back button closes it. */
class Route {
  noteId = $state(read())
  /** Opened by a click or a key, not from an address. */
  openedHere = $state(false)

  constructor() {
    addEventListener('hashchange', () => {
      this.noteId = read()
      if (!this.noteId) this.openedHere = false
    })
  }

  open(id: string) {
    this.openedHere = true
    location.hash = `/note/${id}`
    this.noteId = id
  }

  /** Switches the open note without a new step in history. */
  replace(id: string) {
    history.replaceState(null, '', `#/note/${id}`)
    this.noteId = id
  }

  close() {
    if (!this.noteId) return
    this.noteId = null
    if (this.openedHere) history.back()
    else history.replaceState(null, '', location.pathname)
    this.openedHere = false
  }
}

export const route = new Route()
