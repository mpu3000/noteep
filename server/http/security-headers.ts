import type { MiddlewareHandler } from 'hono'
import type { Config } from '../config.ts'
import { isHttps } from './context.ts'

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ')

const RESOURCE_POLICY = 'Cross-Origin-Resource-Policy'

export const securityHeaders =
  (config: Config): MiddlewareHandler =>
  async (c, next) => {
    await next()
    c.header('Content-Security-Policy', CSP)
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('X-Frame-Options', 'DENY')
    c.header('Referrer-Policy', 'same-origin')
    // Without Cross-Origin-Opener-Policy. It works only over HTTPS, the only place where an iPhone did
    // not get the icon for the home screen, so it is a suspect. Frames are forbidden anyway.
    if (!c.res.headers.has(RESOURCE_POLICY)) c.header(RESOURCE_POLICY, 'same-origin')
    if (isHttps(c, config)) c.header('Strict-Transport-Security', 'max-age=31536000')
  }
