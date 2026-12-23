import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId } from '../../shared/ids.ts'
import type { Note } from '../../shared/types.ts'
import { attachmentPath, newAttachmentFile } from '../../shared/attachments.ts'
import { AttachmentStore } from '../attachments/store.ts'
import { cleanUp } from '../cleanup.ts'
import { openAppDb, type AppDb } from '../db/app-db.ts'
import { DeletedNotes } from '../db/deleted-notes.ts'
import { UnusedAttachments } from '../db/unused-attachments.ts'
import { NoteService } from './service.ts'
import { NoteStore } from './store.ts'

let dir: string
let now: Date
let service: NoteService
let db: AppDb
let attachments: AttachmentStore
const user = newId()
const id = newId()

const start = async () => {
  const created = new NoteService(
    { store: new NoteStore(dir), attachments, deleted: new DeletedNotes(db) },
    { historyVersions: 20, historyDays: 5, now: () => now },
  )
  await created.load()
  return created
}
const file = () => join(dir, 'users', user, 'notes', `${id}.md`)
const history = () => readdir(join(dir, 'users', user, 'history', id)).catch(() => [])
const save = async (body: string, baseHash: string | null, title = 'T'): Promise<Note> => {
  const result = await service.put(user, id, { content: { title, body, baseHash } })
  if (result.status !== 'ok') throw new Error(result.status)
  return result.note
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'noteep-'))
  now = new Date('2026-12-18T12:00:00Z')
  db = openAppDb(dir)
  db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, 0)').run(
    user,
    'user',
    'x',
  )
  attachments = new AttachmentStore(dir)
  service = await start()
})
afterEach(async () => {
  db.close()
  await rm(dir, { recursive: true, force: true })
})

describe('put', () => {
  it('creates, edits and reloads a note', async () => {
    const first = await save('one', null)
    const second = await save('two', first.hash)
    expect(second).toMatchObject({ body: 'two', revision: 2 })
    expect((await start()).sync(user, undefined).notes).toEqual([second])
  })

  it('refuses an edit based on an old version and leaves the note alone', async () => {
    const first = await save('one', null)
    const second = await save('two', first.hash)
    const result = await service.put(user, id, {
      content: { title: 'T', body: 'other', baseHash: first.hash },
    })
    expect(result).toEqual({ status: 'conflict', note: second, edits: [] })
    expect(await readFile(file(), 'utf8')).toContain('two')
  })

  it('tells which edits the current version has', async () => {
    const [mine, refused] = [newId(), newId()]
    const put = (body: string, baseHash: string | null, edit?: string) =>
      service.put(user, id, { content: { title: 'T', body, baseHash }, edit })
    await put('one', null, mine)
    await put('refused', null, refused)
    const { hash } = service.list(user)[0]!
    await put('one two', hash)
    expect(await put('one three', hash)).toMatchObject({ status: 'conflict', edits: [mine] })
  })

  it('accepts a repeated request after a lost response', async () => {
    const first = await save('one', null)
    const second = await save('two', first.hash)
    expect(await save('two', first.hash)).toEqual(second)
  })

  it('handles parallel edits one by one', async () => {
    const first = await save('one', null)
    const results = await Promise.all(
      ['a', 'b', 'c'].map((body) =>
        service.put(user, id, { content: { title: 'T', body, baseHash: first.hash } }),
      ),
    )
    expect(results.map((result) => result.status)).toEqual(['ok', 'conflict', 'conflict'])
  })

  it('changes metadata without touching the text or its base', async () => {
    const first = await save('one', null)
    const result = await service.put(user, id, { meta: { pinned: true } })
    expect(result).toMatchObject({
      status: 'ok',
      note: { pinned: true, body: 'one', hash: first.hash, updated: first.updated },
    })
    await save('two', first.hash)
  })

  it('brings a deleted note back when it is edited elsewhere', async () => {
    const first = await save('one', null)
    await service.put(user, id, { meta: { trashedAt: now.toISOString() } })
    expect((await save('one', first.hash)).trashedAt).not.toBeNull()
    expect((await save('two', first.hash)).trashedAt).toBeNull()
  })

  it('does not overwrite a manual edit made while the app runs', async () => {
    const first = await save('one', null)
    await writeFile(file(), (await readFile(file(), 'utf8')).replace('one', 'by hand'))
    const result = await service.put(user, id, {
      content: { title: 'T', body: 'two', baseHash: first.hash },
    })
    expect(result).toMatchObject({ status: 'conflict', note: { body: 'by hand' } })
  })

  it('never writes to a file with damaged frontmatter', async () => {
    const first = await save('one', null)
    await writeFile(file(), 'damaged')
    const result = await service.put(user, id, {
      content: { title: 'T', body: 'two', baseHash: first.hash },
    })
    expect(result.status).toBe('broken')
    expect(await readFile(file(), 'utf8')).toBe('damaged')
    expect((await start()).sync(user, undefined).notes[0]).toMatchObject({
      broken: true,
      body: 'damaged',
    })
  })

  it('keeps the old version when writing fails', async () => {
    const first = await save('one', null)
    const notesDir = join(dir, 'users', user, 'notes')
    await rm(join(dir, 'users', user, 'history'), { recursive: true, force: true })
    // A file in place of the history folder makes the snapshot fail, even for root.
    await writeFile(join(dir, 'users', user, 'history'), '')
    await expect(save('two', first.hash)).rejects.toThrow()
    expect(await readFile(file(), 'utf8')).toContain('one')
    expect(await readdir(notesDir)).toEqual([`${id}.md`])
    expect(service.sync(user, undefined).notes[0]!.body).toBe('one')
  })
})

describe('older versions', () => {
  const minutes = (count: number) => (now = new Date(now.getTime() + count * 60_000))

  it('lists them by the time of their last edit and restores one with its title', async () => {
    const first = await save('one', null, 'First')
    minutes(10)
    const second = await save('two', first.hash, 'Second')
    minutes(10)
    const versions = await service.versions(user, id)
    expect(versions).toEqual([
      {
        id: '2026-12-18T12:10:00.000Z',
        updated: '2026-12-18T12:00:00.000Z',
        title: 'First',
        body: 'one',
        broken: false,
      },
    ])
    const result = await service.restoreVersion(user, id, versions[0]!.id, second.hash)
    expect(result).toMatchObject({ status: 'ok', note: { title: 'First', body: 'one' } })
    expect(await service.versions(user, id)).toHaveLength(2)
  })

  it('keeps the replaced text even right after another version', async () => {
    const first = await save('one', null)
    const second = await save('two', first.hash)
    minutes(0.1)
    const third = await save('three', second.hash)
    minutes(0.1)
    const [version] = await service.versions(user, id)
    await service.restoreVersion(user, id, version!.id, third.hash)
    expect((await service.versions(user, id))[0]).toMatchObject({ body: 'three' })
  })

  it('keeps colors and labels when restoring', async () => {
    const first = await save('one', null)
    const second = await save('two', first.hash)
    await service.put(user, id, { meta: { color: 'red', labels: ['A'], pinned: true } })
    const [version] = await service.versions(user, id)
    expect(await service.restoreVersion(user, id, version!.id, second.hash)).toMatchObject({
      note: { body: 'one', color: 'red', labels: ['A'], pinned: true },
    })
  })

  it('refuses an old base, an unknown and a damaged version', async () => {
    const first = await save('one', null)
    const second = await save('two', first.hash)
    const [version] = await service.versions(user, id)
    const restore = (versionId: string, hash = second.hash) =>
      service.restoreVersion(user, id, versionId, hash)
    expect(await restore(version!.id, 'old')).toMatchObject({ status: 'conflict' })
    expect(await restore('../../notes')).toEqual({ status: 'not_found' })
    expect(await service.versions(user, newId())).toEqual([])
    await writeFile(join(dir, 'users', user, 'history', id, (await history())[0]!), 'damaged')
    expect(await service.versions(user, id)).toMatchObject([{ broken: true, body: 'damaged' }])
    expect(await restore(version!.id)).toEqual({ status: 'broken' })
    expect(await readFile(file(), 'utf8')).toContain('two')
  })
})

describe('history', () => {
  it('stores the text from before an edit, at most once a minute', async () => {
    let note = await save('one', null)
    expect(await history()).toEqual([])
    note = await save('two', note.hash)
    expect(await history()).toEqual(['20261218T120000000Z.md'])
    now = new Date('2026-12-18T12:00:30Z')
    note = await save('three', note.hash)
    expect(await history()).toHaveLength(1)
    now = new Date('2026-12-18T12:01:01Z')
    await save('four', note.hash)
    const versions = await history()
    expect(versions).toHaveLength(2)
    const read = (name: string) => readFile(join(dir, 'users', user, 'history', id, name), 'utf8')
    expect(await read(versions.sort()[0]!)).toContain('one')
    expect(await read(versions.sort()[1]!)).toContain('three')
  })

  it('stores no version for metadata changes', async () => {
    await save('one', null)
    await service.put(user, id, { meta: { pinned: true } })
    expect(await history()).toEqual([])
  })
})

describe('sync', () => {
  it('returns only changes since the cursor', async () => {
    await save('one', null)
    const { cursor, reset } = service.sync(user, undefined)
    expect(reset).toBe(true)
    expect(service.sync(user, cursor)).toEqual({ cursor, reset: false, notes: [], deleted: [] })
    await service.put(user, newId(), { content: { title: '', body: 'new', baseHash: null } })
    expect(service.sync(user, cursor).notes.map((note) => note.body)).toEqual(['new'])
  })

  it('sends everything after a restart', async () => {
    await save('one', null)
    const { cursor } = service.sync(user, undefined)
    expect((await start()).sync(user, cursor)).toMatchObject({
      reset: true,
      notes: [{ body: 'one' }],
    })
  })

  it('never returns notes of another user', async () => {
    await save('one', null)
    expect(service.sync(newId(), undefined).notes).toEqual([])
  })
})

it('ignores foreign files and cleans up after a crash', async () => {
  await save('one', null)
  const notesDir = join(dir, 'users', user, 'notes')
  await writeFile(join(notesDir, '.tmp-x'), 'half')
  await writeFile(join(notesDir, 'readme.md'), 'x')
  expect((await start()).sync(user, undefined).notes).toHaveLength(1)
  expect((await readdir(notesDir)).sort()).toEqual([`${id}.md`, 'readme.md'].sort())
})

describe('deleting for good', () => {
  const image = { full: Buffer.from('full'), thumbnail: Buffer.from('thumb') }
  const upload = async (noteId = id) => {
    const ref = { noteId, file: newAttachmentFile() }
    await attachments.write(user, ref, image)
    return ref
  }
  const text = (...refs: { noteId: string; file: string }[]) =>
    refs.map((ref) => `![](${attachmentPath(ref)})`).join('\n\n')
  const trash = () => service.put(user, id, { meta: { trashedAt: now.toISOString() } })
  const clean = () =>
    cleanUp({
      userIds: [user],
      notes: service,
      attachments,
      unused: new UnusedAttachments(db),
      now,
    })
  const daysLater = (days: number) => {
    now = new Date(now.getTime() + days * 86_400_000)
  }

  it('works only from the trash and removes history and images', async () => {
    const ref = await upload()
    const note = await save(text(ref), null)
    await save('without the image', note.hash)
    expect(await service.deleteForever(user, id)).toBe('not_in_trash')
    await trash()
    const { cursor } = service.sync(user, undefined)
    expect(await service.deleteForever(user, id)).toBe('ok')
    expect(await readdir(join(dir, 'users', user, 'notes'))).toEqual([])
    expect(await history()).toEqual([])
    expect(await attachments.exists(user, ref)).toBe(false)
    expect(service.sync(user, cursor)).toMatchObject({ notes: [], deleted: [id] })
    expect((await start()).sync(user, cursor)).toMatchObject({ reset: true, deleted: [id] })
  })

  it('keeps an image that another note or its history uses', async () => {
    const [inNote, inHistory, unused] = [await upload(), await upload(), await upload()]
    await save(text(inNote, inHistory, unused), null)
    const other = newId()
    const put = (body: string, baseHash: string | null) =>
      service.put(user, other, { content: { title: '', body, baseHash } })
    const first = await put(text(inNote, inHistory), null)
    await put(text(inNote), first.status === 'ok' ? first.note.hash : null)
    await trash()
    await service.deleteForever(user, id)
    expect(await attachments.exists(user, inNote)).toBe(true)
    expect(await attachments.exists(user, inHistory)).toBe(true)
    expect(await attachments.exists(user, unused)).toBe(false)
  })

  it('an edit from elsewhere creates the note again', async () => {
    const note = await save('one', null)
    await trash()
    await service.deleteForever(user, id)
    expect((await service.put(user, id, { meta: { pinned: true } })).status).toBe('not_found')
    await save('two', note.hash)
    expect(service.sync(user, undefined)).toMatchObject({ deleted: [], notes: [{ body: 'two' }] })
  })

  it('a file restored from a backup is not deleted again', async () => {
    await save('one', null)
    const backup = await readFile(file(), 'utf8')
    await trash()
    await service.deleteForever(user, id)
    await writeFile(file(), backup)
    expect((await start()).sync(user, undefined)).toMatchObject({
      deleted: [],
      notes: [{ body: 'one' }],
    })
  })

  it('happens by itself after 30 days in the trash', async () => {
    await save('one', null)
    await trash()
    daysLater(29)
    await clean()
    expect(service.sync(user, undefined).notes).toHaveLength(1)
    daysLater(2)
    await clean()
    expect(service.sync(user, undefined)).toMatchObject({ notes: [], deleted: [id] })
  })

  it('unused images go after 30 days without use', async () => {
    const [used, dropped, returned] = [await upload(), await upload(), await upload()]
    let note = await save(text(used), null)
    await clean()
    daysLater(20)
    note = await save(text(used, returned), note.hash)
    await clean()
    note = await save(text(used), note.hash)
    // The version with the image stays in history, drop it as if it had expired.
    await rm(join(dir, 'users', user, 'history'), { recursive: true })
    daysLater(11)
    await clean()
    expect(await attachments.exists(user, dropped)).toBe(false)
    expect(await attachments.exists(user, returned)).toBe(true)
    daysLater(31)
    await clean()
    expect(await attachments.exists(user, returned)).toBe(false)
    expect(await attachments.exists(user, used)).toBe(true)
  })

  it('a damaged file still protects its images', async () => {
    const ref = await upload()
    await save(text(ref), null)
    await writeFile(file(), (await readFile(file(), 'utf8')).replace('title:', 'title: ['))
    service = await start()
    await clean()
    daysLater(60)
    await clean()
    expect(await attachments.exists(user, ref)).toBe(true)
  })
})

describe('merging', () => {
  const conflicts = async () => (await history()).filter((name) => name.startsWith('conflict-'))
  const merge = async (body: string, base: string | null, title = 'T') => {
    const result = await service.put(user, id, {
      content: {
        title,
        body,
        baseHash: 'old',
        base: base === null ? null : { title: 'T', body: base },
      },
    })
    if (result.status !== 'ok') throw new Error(result.status)
    return result.note
  }
  const resolve = (note: Note, keep: 'this' | 'other' | 'both') =>
    service.resolveConflict(user, id, { id: note.conflict!, keep, baseHash: note.hash })
  /** `ours` is on the server, `theirs` comes from a device that has seen only `base`. */
  const clash = async (base = 'a\nb', ours = 'a\nours', theirs = 'a\ntheirs') => {
    const first = await save(base, null)
    await save(ours, first.hash)
    return merge(theirs, base)
  }

  it('joins edits of different lines and keeps both originals in history', async () => {
    const note = await clash('- [ ] a\n- [ ] b', '- [x] a\n- [ ] b', '- [ ] a\n- [x] b')
    expect(note).toMatchObject({ body: '- [x] a\n- [x] b', conflict: null, revision: 3 })
    expect(await conflicts()).toEqual([])
    const versions = await service.versions(user, id)
    expect(versions[0]).toMatchObject({ body: '- [x] a\n- [ ] b' })
  })

  it('marks edits of the same line and loses neither', async () => {
    const note = await clash()
    expect(note).toMatchObject({ body: 'a\nours', conflict: now.toISOString() })
    expect(await service.conflict(user, id)).toMatchObject({ body: 'a\ntheirs' })
    expect(await readFile(file(), 'utf8')).toContain(`conflict: ${now.toISOString()}`)
    // It survives a restart and an edit.
    service = await start()
    expect(service.sync(user, undefined).notes[0]!.conflict).toBe(note.conflict)
    expect((await save('a\nours!', note.hash)).conflict).toBe(note.conflict)
  })

  it('does not store the same version twice when the answer got lost', async () => {
    const note = await clash()
    now = new Date('2026-12-18T12:05:00Z')
    expect(await merge('a\ntheirs', 'a\nb')).toEqual(note)
    expect(await conflicts()).toHaveLength(1)
  })

  it.each([
    ['this', 'a\nours', 'a\ntheirs'],
    ['other', 'a\ntheirs', 'a\nours'],
    ['both', 'a\nours\n\ntheirs', 'a\ntheirs'],
  ] as const)('keeps %s and puts the rest to history', async (keep, body, older) => {
    const note = await clash()
    expect(await resolve(note, keep)).toMatchObject({
      status: 'ok',
      note: { body, conflict: null },
    })
    expect(await conflicts()).toEqual([])
    expect((await service.versions(user, id)).map((version) => version.body)).toContain(older)
    expect(await readFile(file(), 'utf8')).not.toContain('conflict')
  })

  it('goes through more conflicts one by one', async () => {
    const first = await clash()
    now = new Date('2026-12-18T12:05:00Z')
    const second = await merge('a\nthird', 'a\nb')
    expect(second.conflict).toBe(first.conflict)
    const result = await resolve(second, 'this')
    expect(result).toMatchObject({ note: { conflict: now.toISOString() } })
    expect(await service.conflict(user, id)).toMatchObject({ body: 'a\nthird' })
  })

  it('decides nothing about a text the user has not seen', async () => {
    const note = await clash()
    await save('a\nnewer', note.hash)
    expect(await resolve(note, 'other')).toMatchObject({
      status: 'conflict',
      note: { body: 'a\nnewer', conflict: note.conflict },
    })
    expect(await conflicts()).toHaveLength(1)
  })

  it('can be closed when the other version was deleted from the disk', async () => {
    const note = await clash()
    await rm(join(dir, 'users', user, 'history', id), { recursive: true })
    expect(await service.conflict(user, id)).toBeNull()
    expect(await resolve(note, 'other')).toEqual({ status: 'not_found' })
    expect(await resolve(note, 'this')).toMatchObject({ status: 'ok', note: { conflict: null } })
  })

  it('leaves the choice to the user when the original is not known', async () => {
    await save('ours', null)
    expect(await merge('theirs', null)).toMatchObject({ body: 'ours', conflict: now.toISOString() })
  })

  it('brings a deleted note back when another device edited it', async () => {
    const first = await save('a\nb', null)
    await save('a\nours', first.hash)
    await service.put(user, id, { meta: { trashedAt: now.toISOString() } })
    expect(await merge('a\ntheirs', 'a\nb')).toMatchObject({ trashedAt: null })
  })

  it('keeps images that only the other version mentions', async () => {
    const ref = { noteId: id, file: newAttachmentFile() }
    const image = { full: Buffer.from('x'), thumbnail: Buffer.from('x') }
    await attachments.write(user, ref, image)
    await clash('a', 'ours', `![](${attachmentPath(ref)})`)
    expect(await service.unreferenced(user, [ref])).toEqual([])
  })

  it('continues the numbering of a note the server has lost', async () => {
    const content = { title: 'T', body: 'x', baseHash: null, base: null }
    expect(await service.put(user, id, { content, revision: 8 })).toMatchObject({
      note: { revision: 9 },
    })
  })
})
