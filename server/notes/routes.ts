import { isObject } from '../../shared/is-object.ts'
import { Hono, type Context } from 'hono'
import { isId } from '../../shared/ids.ts'
import {
  COLORS,
  LABEL_ICONS,
  MAX_BODY_LENGTH,
  MAX_COLOR_NAME_LENGTH,
  MAX_LABEL_LENGTH,
  MAX_LABELS,
  MAX_TITLE_LENGTH,
  isAccent,
  type Color,
  type LabelIcon,
  type NoteMeta,
  type PutNoteRequest,
  type SyncResponse,
} from '../../shared/types.ts'
import { fail, limitBody, readJson, smallBody, type AppEnv } from '../http/context.ts'
import { cleanLabels } from './format.ts'
import type { LookStore } from './looks.ts'
import type { Text } from './merge.ts'
import type { NoteService, PutResult } from './service.ts'

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value) && !!Date.parse(value)

const isPlace = (value: unknown): value is number | null =>
  value === null || (Number.isSafeInteger(value) && (value as number) >= 0)

const parseMeta = (value: unknown): Partial<NoteMeta> | null => {
  if (!isObject(value)) return null
  const meta: Partial<NoteMeta> = {}
  for (const [key, item] of Object.entries(value)) {
    if ((key === 'pinned' || key === 'archived') && typeof item === 'boolean') meta[key] = item
    else if (key === 'color' && COLORS.includes(item as Color)) meta.color = item as Color
    else if (key === 'pinOrder' && isPlace(item)) meta.pinOrder = item
    else if (key === 'trashedAt' && (item === null || isDate(item))) meta.trashedAt = item
    else if (
      key === 'labels' &&
      Array.isArray(item) &&
      item.length <= MAX_LABELS &&
      item.every((label) => typeof label === 'string' && label.length <= MAX_LABEL_LENGTH)
    ) {
      meta.labels = cleanLabels(item)
    } else return null
  }
  return meta
}

/** Returns null for anything that is not exactly the expected shape. */
const parsePutRequest = (value: unknown): PutNoteRequest | null => {
  if (!isObject(value)) return null
  const request: PutNoteRequest = {}
  if (value.content !== undefined) {
    if (!isObject(value.content) || !isText(value.content)) return null
    const { title, body, baseHash, base } = value.content as Record<string, unknown> & Text
    if (baseHash !== null && typeof baseHash !== 'string') return null
    request.content = { title, body, baseHash }
    if (base === null) request.content.base = null
    else if (base !== undefined) {
      if (!isText(base)) return null
      request.content.base = { title: base.title, body: base.body }
    }
  }
  if (value.meta !== undefined) {
    const meta = parseMeta(value.meta)
    if (!meta) return null
    request.meta = meta
  }
  if (value.created !== undefined) {
    if (!isDate(value.created)) return null
    request.created = value.created
  }
  if (value.updated !== undefined) {
    if (!isDate(value.updated)) return null
    request.updated = value.updated
  }
  if (value.edit !== undefined) {
    if (!isId(value.edit)) return null
    request.edit = value.edit
  }
  if (value.revision !== undefined) {
    if (!Number.isSafeInteger(value.revision) || (value.revision as number) < 0) return null
    request.revision = value.revision as number
  }
  return request.content || request.meta ? request : null
}

const parseLabel = (value: unknown): string | null => {
  const [label] = typeof value === 'string' ? cleanLabels([value]) : []
  return label && label.length <= MAX_LABEL_LENGTH ? label : null
}

const isText = (value: unknown): value is { title: string; body: string } =>
  isObject(value) &&
  typeof value.title === 'string' &&
  value.title.length <= MAX_TITLE_LENGTH &&
  typeof value.body === 'string' &&
  value.body.length <= MAX_BODY_LENGTH

const answer = (c: Context<AppEnv>, result: PutResult) => {
  if (result.status === 'ok') return c.json(result.note)
  if (result.status === 'conflict') {
    const { note, edits } = result
    return fail(c, 409, 'conflict', { note, edits })
  }
  if (result.status === 'broken') return fail(c, 422, 'note_broken')
  return fail(c, 404, 'not_found')
}

/** Mounted behind `requireUser`. Every call is limited to the signed-in user's folder. */
export const noteRoutes = (notes: NoteService, looks: LookStore) => {
  const app = new Hono<AppEnv>()

  app.use('/notes/:id/*', async (c, next) =>
    isId(c.req.param('id')) ? next() : fail(c, 404, 'not_found'),
  )

  /** Colors, labels and preferences are a part of `sync`, so other devices have to know. */
  const saved = (c: Context<AppEnv>) => {
    notes.changes.notify(c.get('user').id)
    return c.body(null, 204)
  }

  app.get('/sync', (c) => {
    const { id } = c.get('user')
    return c.json<SyncResponse>({
      ...notes.sync(id, c.req.query('since')),
      colorNames: looks.colorNames(id),
      labelIcons: looks.labelIcons(id),
      keptLabels: looks.keptLabels(id),
      preferences: looks.preferences(id),
    })
  })

  app.put('/color-names/:color', smallBody, async (c) => {
    const color = c.req.param('color') as Color
    const { name } = (await readJson(c)) ?? {}
    if (!COLORS.includes(color) || color === 'default' || typeof name !== 'string') {
      return fail(c, 400, 'bad_request')
    }
    const clean = name.trim().replace(/\s+/g, ' ')
    if (clean.length > MAX_COLOR_NAME_LENGTH) return fail(c, 400, 'bad_request')
    looks.setColorName(c.get('user').id, color, clean)
    return saved(c)
  })

  app.put('/label-icons', smallBody, async (c) => {
    const { label, icon } = (await readJson(c)) ?? {}
    const clean = parseLabel(label)
    if (!clean || !LABEL_ICONS.includes(icon as LabelIcon)) {
      return fail(c, 400, 'bad_request')
    }
    looks.setLabelIcon(c.get('user').id, clean, icon as LabelIcon)
    return saved(c)
  })

  app.put('/kept-labels', smallBody, async (c) => {
    const { label, keep } = (await readJson(c)) ?? {}
    const clean = parseLabel(label)
    if (!clean || typeof keep !== 'boolean') return fail(c, 400, 'bad_request')
    looks.keepLabel(c.get('user').id, clean, keep)
    return saved(c)
  })

  app.put('/preferences', smallBody, async (c) => {
    const change = Object.entries((await readJson(c)) ?? {})
    const isValid = ([name, value]: [string, unknown]) =>
      name === 'accent'
        ? isAccent(value)
        : ['twoOnPhone', 'swipeDeletes'].includes(name) && typeof value === 'boolean'
    if (change.length === 0 || !change.every(isValid)) return fail(c, 400, 'bad_request')
    looks.setPreferences(c.get('user').id, Object.fromEntries(change))
    return saved(c)
  })

  app.put(
    '/notes/:id',
    // Two texts, up to 4 bytes per character plus JSON escapes.
    limitBody(MAX_BODY_LENGTH * 12),
    async (c) => {
      const id = c.req.param('id')
      const request = parsePutRequest(await readJson(c))
      if (!request) return fail(c, 400, 'bad_request')
      return answer(c, await notes.put(c.get('user').id, id, request))
    },
  )

  app.get('/notes/:id/versions', async (c) => {
    const id = c.req.param('id')
    return c.json(await notes.versions(c.get('user').id, id))
  })

  app.post('/notes/:id/versions/:version/restore', smallBody, async (c) => {
    const { id, version } = c.req.param()
    const { baseHash } = (await readJson(c)) ?? {}
    if (typeof baseHash !== 'string') return fail(c, 400, 'bad_request')
    return answer(c, await notes.restoreVersion(c.get('user').id, id, version, baseHash))
  })

  app.get('/notes/:id/conflict', async (c) => {
    const id = c.req.param('id')
    const other = await notes.conflict(c.get('user').id, id)
    return other ? c.json(other) : fail(c, 404, 'not_found')
  })

  app.post('/notes/:id/conflict', smallBody, async (c) => {
    const noteId = c.req.param('id')
    const { id, keep, baseHash } = (await readJson(c)) ?? {}
    if (
      !isDate(id) ||
      typeof baseHash !== 'string' ||
      (keep !== 'this' && keep !== 'other' && keep !== 'both')
    ) {
      return fail(c, 400, 'bad_request')
    }
    const userId = c.get('user').id
    return answer(c, await notes.resolveConflict(userId, noteId, { id, keep, baseHash }))
  })

  app.delete('/notes/:id', async (c) => {
    const id = c.req.param('id')
    const status = await notes.deleteForever(c.get('user').id, id)
    if (status === 'not_in_trash') return fail(c, 409, 'not_in_trash')
    return c.body(null, 204)
  })

  return app
}
