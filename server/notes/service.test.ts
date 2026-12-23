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
  db.prepare('INSERT INTO users VALUES (?, ?, ?, 0, 0)').run(user, 'user', 'x')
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
    expect(result).toEqual({ status: 'conflict', note: second })
    expect(await readFile(file(), 'utf8')).toContain('two')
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
      { id: '2026-12-18T12:10:00.000Z', updated: '2026-12-18T12:00:00.000Z', hash: first.hash },
    ])
    expect(await service.version(user, id, versions[0]!.id)).toMatchObject({
      title: 'First',
      body: 'one',
      broken: false,
    })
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
    const [newest] = await service.versions(user, id)
    expect(await service.version(user, id, newest!.id)).toMatchObject({ body: 'three' })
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
    expect(await service.version(user, newId(), version!.id)).toBeNull()
    await writeFile(join(dir, 'users', user, 'history', id, (await history())[0]!), 'damaged')
    expect(await service.version(user, id, version!.id)).toMatchObject({ broken: true })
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
