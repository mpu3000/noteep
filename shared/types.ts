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
  'home',
  'work',
  'school',
  'people',
  'calendar',
  'cart',
  'food',
  'money',
  'gift',
  'heart',
  'star',
  'book',
  'idea',
  'music',
  'game',
  'sport',
  'health',
  'travel',
  'car',
  'pet',
  'plant',
  'tool',
  'code',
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
  /** The file could not be read. `body` holds its raw text and the note is read-only. */
  broken: boolean
}

export interface PutNoteRequest {
  /** `baseHash` is the hash of the version the edit started from, null for a new note. */
  content?: { title: string; body: string; baseHash: string | null }
  meta?: Partial<NoteMeta>
  /** Used only when the note does not exist yet. */
  created?: string
  /** For imported notes, otherwise the edit happens now. */
  updated?: string
}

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
}

export const MAX_TITLE_LENGTH = 1000
export const MAX_BODY_LENGTH = 1_000_000
export const MAX_LABEL_LENGTH = 100
export const MAX_LABELS = 100
export const MAX_COLOR_NAME_LENGTH = 40
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024
export const TRASH_DAYS = 30
export const MIN_PASSWORD_LENGTH = 10
