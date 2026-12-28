export const COLORS = [
  'default',
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
  'brown',
  'gray',
] as const
export type Color = (typeof COLORS)[number]
/** Only the colors that the user has named. */
export type ColorNames = Partial<Record<Color, string>>

/** Icons for labels, the first one is the usual one. */
export const LABEL_ICONS = [
  'label',
  'star',
  'heart',
  'idea',
  'task',
  'goal',
  'calendar',
  'clock',
  'quote',
  'document',
  'lock',
  'code',
  'home',
  'bed',
  'cleaning',
  'tool',
  'plant',
  'pet',
  'people',
  'kids',
  'gift',
  'health',
  'clothes',
  'cart',
  'money',
  'receipt',
  'chart',
  'work',
  'school',
  'book',
  'food',
  'recipe',
  'coffee',
  'wine',
  'music',
  'film',
  'photo',
  'art',
  'game',
  'computer',
  'phone',
  'sport',
  'bike',
  'nature',
  'travel',
  'car',
  'place',
  'globe',
] as const
export type LabelIcon = (typeof LABEL_ICONS)[number]

export interface NoteMeta {
  color: Color
  labels: string[]
  pinned: boolean
  /** Place among pinned notes. Those without one come first. */
  pinOrder: number | null
  archived: boolean
  trashedAt: string | null
}

export interface Note extends NoteMeta {
  id: string
  title: string
  body: string
  created: string
  updated: string
  revision: number
  /** Fingerprint of title and body. The client sends it back as `baseHash`. */
  hash: string
  /** Id of a version from another device that could not be merged. The user has to decide. */
  conflict: string | null
  /** The file could not be read. `body` holds its raw text and the note is read-only. */
  broken: boolean
}

export interface PutNoteRequest {
  /** `baseHash` is the hash of the version the edit started from, null for a new note. */
  content?: {
    title: string
    body: string
    baseHash: string | null
    /**
     * The text the edit started from. When it is sent, a newer version on the server does not refuse
     * the edit, both are merged. Null when it is not known, then the user has to choose.
     */
    base?: { title: string; body: string } | null
  }
  meta?: Partial<NoteMeta>
  /** Used only when the note does not exist yet. */
  created?: string
  /** For imported notes, otherwise the edit happens now. */
  updated?: string
  /** Id of this edit. When its answer gets lost, the client learns from `edits` that it was saved. */
  edit?: string
  /** Sent with a note the server has lost, so that its versions keep going up. */
  revision?: number
}

/** What to do with the two versions of a note in conflict. */
export type Resolution = 'this' | 'other' | 'both'

/** What a user has chosen for all their devices. */
export interface Preferences {
  /** Two narrow cards in a row on a phone instead of one. */
  twoOnPhone: boolean
  /** Pulling a card to the left deletes the note instead of archiving it. */
  swipeDeletes: boolean
  /** The color of the app as `#rrggbb`, null for the usual one. */
  accent: string | null
}

export const isAccent = (value: unknown): value is string | null =>
  value === null || (typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value))

export interface SyncResponse {
  cursor: string
  /** The cursor was unknown and `notes` is the full list. */
  reset: boolean
  notes: Note[]
  /** Notes deleted for good. With `reset` all of them since ever. */
  deleted: string[]
  colorNames: ColorNames
  /** Pairs, because a label can be called anything. */
  labelIcons: [string, LabelIcon][]
  /** Labels that exist even when no note has them. */
  keptLabels: string[]
  preferences: Preferences
}

/** An older version of a note. */
export interface Version {
  /** The time when it was replaced. */
  id: string
  /** The time of its last edit. */
  updated: string
  title: string
  body: string
  /** The file was damaged. `body` holds its raw text and it cannot be restored. */
  broken: boolean
}

export interface User {
  id: string
  username: string
  isAdmin: boolean
  /** Signed in with a temporary password. Nothing else works until it is changed. */
  mustChangePassword: boolean
}

/** The user's own security settings. */
export interface AccountResponse {
  twoFactor: boolean
  backupCodesLeft: number
}

/** One account as the admin sees it. */
export interface AccountSummary extends User {
  twoFactor: boolean
}

export interface NewTwoFactorResponse {
  /** For typing into the app by hand. */
  secret: string
  /** For the QR code. */
  uri: string
}

export interface SessionResponse {
  needsSetup: boolean
  user: User | null
  /** The user signed this device out from another one, so it has to delete its copy of notes. */
  signedOut: boolean
}

export type ErrorCode =
  | 'bad_request'
  | 'bad_origin'
  | 'unauthorized'
  | 'bad_credentials'
  | 'code_required'
  | 'bad_code'
  | 'wrong_password'
  | 'same_password'
  | 'password_change_required'
  | 'forbidden'
  | 'username_taken'
  | 'too_many_attempts'
  | 'invalid_username'
  | 'invalid_password'
  | 'setup_done'
  | 'not_found'
  | 'too_large'
  | 'note_broken'
  | 'not_in_trash'
  | 'unsupported_image'
  | 'conflict'
  | 'server_error'

export interface ErrorResponse {
  error: ErrorCode
  /** Current server version, sent with `conflict`. */
  note?: Note
  /** The last edits that this version has, newest last. Forgotten when the server restarts. */
  edits?: string[]
}

export const MAX_TITLE_LENGTH = 1000
export const MAX_BODY_LENGTH = 1_000_000
export const MAX_LABEL_LENGTH = 100
export const MAX_LABELS = 100
export const MAX_COLOR_NAME_LENGTH = 40
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024
export const TRASH_DAYS = 30
/** Id of the user whose data the page shows. */
export const USER_HEADER = 'X-Noteep-User'
export const MIN_PASSWORD_LENGTH = 10
