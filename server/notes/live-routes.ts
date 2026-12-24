import { Hono } from 'hono'
import type { Sessions } from '../auth/sessions.ts'
import type { AppEnv } from '../http/context.ts'
import type { Changes } from './changes.ts'

/** Many notes can change at once, for example during an import. */
const DELAY_MS = 100
/** Keeps the connection open in proxies and finds out that the other side is gone. */
const HEARTBEAT_MS = 25_000

/**
 * A connection that stays open and only says that something has changed, never what. Mounted behind
 * `requireUser`.
 */
export const liveRoutes = (changes: Changes, sessions: Sessions) => {
  const app = new Hono<AppEnv>()

  app.get('/events', (c) => {
    const { id } = c.get('user')
    const token = c.get('sessionToken')
    const encoder = new TextEncoder()
    let stop = () => {}
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        let timer: ReturnType<typeof setTimeout> | undefined
        const send = (text: string) => controller.enqueue(encoder.encode(text))
        const end = () => {
          stop()
          controller.close()
        }
        const tell = () => {
          timer = undefined
          send('data: change\n\n')
          // Signed out meanwhile. The page asks for changes, learns about it and removes its notes.
          if (!sessions.isValid(token)) end()
        }
        const forget = changes.listen(id, (closing) => {
          if (closing) end()
          else timer ??= setTimeout(tell, DELAY_MS)
        })
        const heartbeat = setInterval(() => {
          if (sessions.isValid(token)) send(':\n\n')
          else tell()
        }, HEARTBEAT_MS)
        stop = () => {
          forget()
          clearTimeout(timer)
          clearInterval(heartbeat)
        }
        send(':\n\n')
      },
      cancel: () => stop(),
    })
    return c.body(body, 200, {
      'Content-Type': 'text/event-stream',
      // Asks nginx not to collect the answer first.
      'X-Accel-Buffering': 'no',
    })
  })

  return app
}
