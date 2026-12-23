import {
  MIN_PASSWORD_LENGTH,
  type ErrorCode,
  type ErrorResponse,
  type Note,
  type PutNoteRequest,
  type SessionResponse,
  type SyncResponse,
  type Version,
  type VersionInfo,
} from '../../shared/types.ts'
import { attachmentUrl, type AttachmentRef } from '../../shared/attachments.ts'
import { t } from './i18n.ts'

const TIMEOUT_MS = 30_000
const UPLOAD_TIMEOUT_MS = 300_000

/** `network` means the server did not answer, so it is not known whether it got the request. */
export class ApiError extends Error {
  readonly code: ErrorCode | 'network'
  readonly note: Note | undefined

  constructor(code: ErrorCode | 'network', note?: Note) {
    super(code)
    this.code = code
    this.note = note
  }
}

const request = async <T>(
  method: string,
  path: string,
  body?: unknown,
  keepalive = false,
): Promise<T> => {
  let response: Response
  let data: unknown
  try {
    response = await fetch(`/api${path}`, {
      method,
      keepalive,
      signal: AbortSignal.timeout(body instanceof Blob ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS),
      ...(body instanceof Blob
        ? { body, headers: { 'Content-Type': 'application/octet-stream' } }
        : body !== undefined && {
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
          }),
    })
    data = response.status === 204 ? undefined : await response.json()
  } catch {
    // Also when a proxy answers with an HTML error page.
    throw new ApiError('network')
  }
  if (response.ok) return data as T
  const { error, note } = data as ErrorResponse
  throw new ApiError(error ?? 'server_error', note)
}

export const api = {
  session: () => request<SessionResponse>('GET', '/auth/session'),
  setup: (username: string, password: string) =>
    request<SessionResponse>('POST', '/auth/setup', { username, password }),
  login: (username: string, password: string) =>
    request<SessionResponse>('POST', '/auth/login', { username, password }),
  logout: () => request<void>('POST', '/auth/logout'),
  sync: (cursor: string) =>
    request<SyncResponse>('GET', `/sync?since=${encodeURIComponent(cursor)}`),
  putNote: (id: string, body: PutNoteRequest, keepalive = false) =>
    request<Note>('PUT', `/notes/${id}`, body, keepalive),
  deleteNote: (id: string) => request<void>('DELETE', `/notes/${id}`),
  versions: (id: string) => request<VersionInfo[]>('GET', `/notes/${id}/versions`),
  version: (id: string, version: string) =>
    request<Version>('GET', `/notes/${id}/versions/${version}`),
  restoreVersion: (id: string, version: string, baseHash: string) =>
    request<Note>('POST', `/notes/${id}/versions/${version}/restore`, { baseHash }),
  copyImage: ({ noteId, file }: AttachmentRef, to: AttachmentRef) =>
    request<void>('POST', attachmentUrl(to).replace('/api', ''), { noteId, file }),
  uploadImage: (ref: AttachmentRef, image: Blob) =>
    request<void>('PUT', attachmentUrl(ref).replace('/api', ''), image),
}

export const errorText = (error: unknown): string => {
  switch (error instanceof ApiError ? error.code : null) {
    case 'bad_origin':
      return t('error_bad_origin')
    case 'bad_credentials':
      return t('error_bad_credentials')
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
