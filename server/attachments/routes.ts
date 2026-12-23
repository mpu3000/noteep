import { createHash } from 'node:crypto'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { isAttachmentFile, type AttachmentRef } from '../../shared/attachments.ts'
import { isId } from '../../shared/ids.ts'
import { MAX_IMAGE_BYTES } from '../../shared/types.ts'
import { fail, type AppEnv } from '../http/context.ts'
import { isSupportedImage, processImage } from './images.ts'
import type { AttachmentStore } from './store.ts'

const toRef = (noteId: string, file: string): AttachmentRef | null =>
  isId(noteId) && isAttachmentFile(file) ? { noteId, file } : null

/** Mounted behind `requireUser`. Images are never served as static files. */
export const attachmentRoutes = (attachments: AttachmentStore) => {
  const app = new Hono<AppEnv>()
  const path = '/notes/:id/attachments/:file'

  app.get(path, async (c) => {
    const name = c.req.param('file')
    const thumbnail = name.startsWith('thumb_')
    const ref = toRef(c.req.param('id'), thumbnail ? name.slice('thumb_'.length) : name)
    const data = ref && (await attachments.read(c.get('user').id, ref, thumbnail))
    if (!data) return fail(c, 404, 'not_found')
    // The browser may keep a copy, but has to ask each time whether the user may still see it.
    const etag = `"${createHash('sha256').update(data).digest('hex').slice(0, 32)}"`
    c.header('Cache-Control', 'private, no-cache')
    c.header('ETag', etag)
    if (c.req.header('If-None-Match') === etag) return c.body(null, 304)
    c.header('Content-Type', 'image/webp')
    return c.body(new Uint8Array(data))
  })

  app.put(
    path,
    bodyLimit({ maxSize: MAX_IMAGE_BYTES, onError: (c) => fail(c, 413, 'too_large') }),
    async (c) => {
      const userId = c.get('user').id
      const ref = toRef(c.req.param('id'), c.req.param('file'))
      if (!ref) return fail(c, 404, 'not_found')
      // An image never changes under the same name, so this is a repeated upload.
      if (await attachments.exists(userId, ref)) return c.body(null, 204)
      const data = new Uint8Array(await c.req.arrayBuffer())
      if (!isSupportedImage(data)) return fail(c, 415, 'unsupported_image')
      const image = await processImage(data)
      if (!image) return fail(c, 415, 'unsupported_image')
      await attachments.write(userId, ref, image)
      return c.body(null, 204)
    },
  )

  // Copies an image of another note, sent as `{ noteId, file }`.
  app.post(path, bodyLimit({ maxSize: 1024 }), async (c) => {
    const userId = c.get('user').id
    const to = toRef(c.req.param('id'), c.req.param('file'))
    const source = (await c.req.json().catch(() => null)) as Partial<AttachmentRef> | null
    const from = toRef(String(source?.noteId), String(source?.file))
    if (!to || !from) return fail(c, 404, 'not_found')
    if (await attachments.exists(userId, to)) return c.body(null, 204)
    if (!(await attachments.copy(userId, from, to))) return fail(c, 404, 'not_found')
    return c.body(null, 204)
  })

  return app
}
