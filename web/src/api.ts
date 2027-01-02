import {
  MIN_PASSWORD_LENGTH,
  USER_HEADER,
  type AccountResponse,
  type AccountSummary,
  type Color,
  type ErrorCode,
  type ErrorResponse,
  type LabelIcon,
  type NewTwoFactorResponse,
  type Note,
  type Preferences,
  type PutNoteRequest,
  type Resolution,
  type SessionResponse,
  type SyncResponse,
  type Version,
} from '../../shared/types.ts'
import { attachmentUrl, type AttachmentRef } from '../../shared/attachments.ts'
import { t } from './i18n.ts'

const TIMEOUT_MS = 30_000
const UPLOAD_TIMEOUT_MS = 300_000

/** `network` means the server did not answer, so it is not known whether it got the request. */
export class ApiError extends Error {
  readonly code: ErrorCode | 'network'
  readonly note: Note | undefined
  /** See `ErrorResponse`. */
  readonly edits: string[]

  constructor(code: ErrorCode | 'network', note?: Note, edits: string[] = []) {
    super(code)
    this.code = code
    this.note = note
    this.edits = edits
  }
}

/** Whose data the page shows. The server refuses the request when someone else is signed in now. */
type Owner = () => string | null

const request = async <T>(
  owner: Owner,
  method: string,
  path: string,
  body?: unknown,
  keepalive = false,
): Promise<T> => {
  let response: Response
  let data: unknown
  const userId = owner()
  const type = body instanceof Blob ? 'application/octet-stream' : 'application/json'
  try {
    response = await fetch(`/api${path}`, {
      method,
      keepalive,
      signal: AbortSignal.timeout(body instanceof Blob ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS),
      headers: {
        ...(userId && { [USER_HEADER]: userId }),
        ...(body !== undefined && { 'Content-Type': type }),
      },
      ...(body !== undefined && { body: body instanceof Blob ? body : JSON.stringify(body) }),
    })
    data = response.status === 204 ? undefined : await response.json()
  } catch {
    // Also when a proxy answers with an HTML error page.
    throw new ApiError('network')
  }
  if (response.ok) return data as T
  const { error, note, edits } = data as ErrorResponse
  throw new ApiError(error ?? 'server_error', note, edits)
}

const apiOf = (owner: Owner) => ({
  session: () => request<SessionResponse>(owner, 'GET', '/auth/session'),
  setup: (username: string, password: string) =>
    request<SessionResponse>(owner, 'POST', '/auth/setup', { username, password }),
  login: (username: string, password: string, second?: { code: string; trustDevice: boolean }) =>
    request<SessionResponse>(owner, 'POST', '/auth/login', { username, password, ...second }),
  logout: () => request<void>(owner, 'POST', '/auth/logout'),
  account: () => request<AccountResponse>(owner, 'GET', '/account'),
  /** The current password is not needed instead of a temporary one. */
  changePassword: (newPassword: string, currentPassword?: string) =>
    request<void>(owner, 'POST', '/account/password', { newPassword, currentPassword }),
  signOutOthers: () => request<void>(owner, 'POST', '/account/sign-out-others'),
  newTwoFactor: () => request<NewTwoFactorResponse>(owner, 'POST', '/account/two-factor/new'),
  turnOnTwoFactor: (body: { secret: string; code: string; password: string }) =>
    request<{ backupCodes: string[] }>(owner, 'POST', '/account/two-factor', body),
  turnOffTwoFactor: (body: { code: string; password: string }) =>
    request<void>(owner, 'DELETE', '/account/two-factor', body),
  users: () => request<AccountSummary[]>(owner, 'GET', '/users'),
  createUser: (username: string) =>
    request<{ password: string }>(owner, 'POST', '/users', { username }),
  /** Changes of other accounts need the password of the admin. */
  resetPassword: (id: string, password: string) =>
    request<{ password: string }>(owner, 'POST', `/users/${id}/password`, { password }),
  turnOffTwoFactorOf: (id: string, password: string) =>
    request<void>(owner, 'DELETE', `/users/${id}/two-factor`, { password }),
  deleteUser: (id: string, password: string) =>
    request<void>(owner, 'DELETE', `/users/${id}`, { password }),
  sync: (cursor: string) =>
    request<SyncResponse>(owner, 'GET', `/sync?since=${encodeURIComponent(cursor)}`),
  renameColor: (color: Color, name: string) =>
    request<void>(owner, 'PUT', `/color-names/${color}`, { name }),
  setLabelIcon: (label: string, icon: LabelIcon) =>
    request<void>(owner, 'PUT', '/label-icons', { label, icon }),
  keepLabel: (label: string, keep: boolean) =>
    request<void>(owner, 'PUT', '/kept-labels', { label, keep }),
  setPreferences: (change: Partial<Preferences>) =>
    request<void>(owner, 'PUT', '/preferences', change),
  putNote: (id: string, body: PutNoteRequest, keepalive = false) =>
    request<Note>(owner, 'PUT', `/notes/${id}`, body, keepalive),
  deleteNote: (id: string) => request<void>(owner, 'DELETE', `/notes/${id}`),
  versions: (id: string) => request<Version[]>(owner, 'GET', `/notes/${id}/versions`),
  restoreVersion: (id: string, version: string, baseHash: string) =>
    request<Note>(owner, 'POST', `/notes/${id}/versions/${version}/restore`, { baseHash }),
  conflict: (id: string) => request<Version>(owner, 'GET', `/notes/${id}/conflict`),
  resolveConflict: (id: string, body: { id: string; keep: Resolution; baseHash: string }) =>
    request<Note>(owner, 'POST', `/notes/${id}/conflict`, body),
  copyImage: ({ noteId, file }: AttachmentRef, to: AttachmentRef) =>
    request<void>(owner, 'POST', attachmentUrl(to).replace('/api', ''), { noteId, file }),
  uploadImage: (ref: AttachmentRef, image: Blob) =>
    request<void>(owner, 'PUT', attachmentUrl(ref).replace('/api', ''), image),
})

let currentUser: string | null = null

export const setApiUser = (userId: string | null) => {
  currentUser = userId
}

/** For whoever is signed in on this page. */
export const api = apiOf(() => currentUser)

/** For work that may still be running when someone else signs in. */
export const apiFor = (userId: string) => apiOf(() => userId)

export const errorText = (error: unknown): string => {
  switch (error instanceof ApiError ? error.code : null) {
    case 'bad_origin':
      return t('error_bad_origin')
    case 'bad_credentials':
      return t('error_bad_credentials')
    case 'bad_code':
      return t('error_bad_code')
    case 'wrong_password':
      return t('error_wrong_password')
    case 'same_password':
      return t('error_same_password')
    case 'username_taken':
      return t('error_username_taken')
    case 'too_many_attempts':
      return t('error_too_many_attempts')
    case 'invalid_username':
      return t('error_invalid_username')
    case 'invalid_password':
      return t('error_invalid_password', { min: MIN_PASSWORD_LENGTH })
    case 'unsupported_image':
      return t('error_unsupported_image')
    case 'conflict':
      return t('error_conflict')
    case 'too_large':
      return t('error_too_large')
    case 'setup_done':
      return t('error_setup_done')
    case 'network':
      return t('error_network')
    default:
      return t('error_other')
  }
}
