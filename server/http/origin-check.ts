import type { MiddlewareHandler } from 'hono'
import type { Config } from '../config.ts'
import { fail } from './context.ts'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * CSRF protection. Browsers send Origin with every write request and a page cannot forge it, so it
 * has to match the host the request came to.
 */
export const originCheck =
  (config: Config): MiddlewareHandler =>
  async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) return next()
    const origin = c.req.header('Origin')
    if (!origin || !URL.canParse(origin)) return fail(c, 403, 'bad_origin')
    const { host } = new URL(origin)
    if (host !== '' && (host === config.publicUrl?.host || host === c.req.header('Host'))) {
      return next()
    }
    return fail(c, 403, 'bad_origin')
  }
