import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { ErrorCode, ErrorResponse, User } from '../../shared/types.ts'
import type { Config } from '../config.ts'

export interface AppEnv {
  Variables: { user: User; sessionToken: string }
}

export const fail = (
  c: Context,
  status: ContentfulStatusCode,
  error: ErrorCode,
  extra: Omit<ErrorResponse, 'error'> = {},
) => c.json<ErrorResponse>({ error, ...extra }, status)

export const limitBody = (maxSize: number) =>
  bodyLimit({ maxSize, onError: (c) => fail(c, 413, 'too_large') })

/** For requests without a text of a note. */
export const smallBody = limitBody(10_000)

export const readJson = async (c: Context): Promise<Record<string, unknown> | null> => {
  try {
    const value: unknown = await c.req.json()
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

export const clientIp = (c: Context, config: Config): string => {
  if (config.trustProxy) {
    // The last value was added by our proxy. Anything before it may come from the client.
    const forwarded = c.req.header('X-Forwarded-For')?.split(',').at(-1)?.trim()
    if (forwarded) return forwarded
  }
  try {
    return getConnInfo(c).remote.address ?? 'unknown'
  } catch {
    return 'unknown' // no socket in tests
  }
}

/** Whether the browser talks to us over HTTPS, even when TLS ends at a proxy. */
export const isHttps = (c: Context, config: Config): boolean => {
  // Sent with every write request and already verified by the origin check.
  const origin = c.req.header('Origin')
  if (origin) return origin.startsWith('https://')
  if (config.trustProxy) return c.req.header('X-Forwarded-Proto') === 'https'
  return config.publicUrl?.protocol === 'https:'
}
