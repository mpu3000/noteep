import { copyFile, mkdir, readFile, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { isId } from '../../shared/ids.ts'
import { limit } from '../../shared/limit.ts'
import { isMissing, list, syncPath, TEMP_PREFIX, writeFileSafely } from '../fs.ts'
import { log } from '../log.ts'
import { parseNote, serializeNote, type StoredNote } from './format.ts'

const safeId = (id: string) => {
  if (!isId(id)) throw new Error('Invalid id in a file path')
  return id
}

const PARALLEL_READS = 16

/** Snapshot names sort by time and are valid on every file system. */
const toSnapshotName = (time: Date) => `${time.toISOString().replace(/[-:.]/g, '')}.md`

/** Texts from other devices that could not be merged. Unlike snapshots they never expire. */
const CONFLICT_PREFIX = 'conflict-'
const toConflictName = (time: Date) => `${CONFLICT_PREFIX}${toSnapshotName(time)}`

const fromSnapshotName = (name: string): Date | null => {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(\d{3})Z\.md$/.exec(name)
  return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.${m[7]}Z`) : null
}

/** Null when there is no such file. The time is used where the file itself does not say any. */
const readNote = async (id: string, path: string, time?: Date): Promise<StoredNote | null> => {
  try {
    const source = await readFile(path, 'utf8')
    return parseNote(id, source, time ?? (await stat(path)).mtime)
  } catch (error) {
    if (isMissing(error)) return null
    throw error
  }
}

/** All file access to notes. Knows paths and formats, but no rules about edits. */
export class NoteStore {
  readonly #usersDir: string

  constructor(dataDir: string) {
    this.#usersDir = join(dataDir, 'users')
  }

  #notesDir(userId: string) {
    return join(this.#usersDir, safeId(userId), 'notes')
  }

  #notePath(userId: string, noteId: string) {
    return join(this.#notesDir(userId), `${safeId(noteId)}.md`)
  }

  #historyDir(userId: string, noteId: string) {
    return join(this.#usersDir, safeId(userId), 'history', safeId(noteId))
  }

  async userIds(): Promise<string[]> {
    const entries = await list(this.#usersDir)
    return entries.filter((entry) => entry.isDirectory() && isId(entry.name)).map((e) => e.name)
  }

  read(userId: string, noteId: string): Promise<StoredNote | null> {
    return readNote(noteId, this.#notePath(userId, noteId))
  }

  async readAll(userId: string): Promise<StoredNote[]> {
    const dir = this.#notesDir(userId)
    const slot = limit(PARALLEL_READS)
    const reading: Promise<StoredNote | null>[] = []
    for (const entry of await list(dir)) {
      const id = entry.name.replace(/\.md$/, '')
      if (entry.name.startsWith(TEMP_PREFIX)) {
        // Left behind by a crash in the middle of a write. The original file is intact.
        await rm(join(dir, entry.name), { force: true })
      } else if (!entry.isFile() || !entry.name.endsWith('.md') || !isId(id)) {
        log.warn(`Ignoring ${join(dir, entry.name)}: the name is not <note id>.md`)
      } else {
        reading.push(slot(() => this.read(userId, id)))
      }
    }
    const notes = (await Promise.all(reading)).filter((note) => note !== null)
    for (const { id, broken } of notes) {
      if (broken) log.warn(`Damaged frontmatter in ${join(dir, `${id}.md`)}`)
    }
    return notes
  }

  write(userId: string, note: StoredNote): Promise<void> {
    return writeFileSafely(this.#notePath(userId, note.id), serializeNote(note))
  }

  /** Deletes a note with its history. Images are up to the caller. */
  async delete(userId: string, noteId: string): Promise<void> {
    await rm(this.#notePath(userId, noteId), { force: true })
    await syncPath(this.#notesDir(userId))
    await rm(this.#historyDir(userId, noteId), { recursive: true, force: true })
  }

  /** Copies the current file to history, exactly as it is on disk. */
  async snapshot(userId: string, noteId: string, time: Date): Promise<void> {
    const dir = this.#historyDir(userId, noteId)
    await mkdir(dir, { recursive: true })
    const path = join(dir, toSnapshotName(time))
    await copyFile(this.#notePath(userId, noteId), path)
    await syncPath(path)
  }

  /** Snapshot times, newest first. */
  async snapshots(userId: string, noteId: string): Promise<Date[]> {
    const entries = await list(this.#historyDir(userId, noteId))
    return entries
      .map((entry) => fromSnapshotName(entry.name))
      .filter((time) => time !== null)
      .sort((a, b) => b.getTime() - a.getTime())
  }

  readSnapshot(userId: string, noteId: string, time: Date): Promise<StoredNote | null> {
    return readNote(noteId, join(this.#historyDir(userId, noteId), toSnapshotName(time)), time)
  }

  /** Times of texts waiting for a decision, oldest first. */
  async conflicts(userId: string, noteId: string): Promise<Date[]> {
    const entries = await list(this.#historyDir(userId, noteId))
    return entries
      .filter((entry) => entry.name.startsWith(CONFLICT_PREFIX))
      .map((entry) => fromSnapshotName(entry.name.slice(CONFLICT_PREFIX.length)))
      .filter((time) => time !== null)
      .sort((a, b) => a.getTime() - b.getTime())
  }

  async writeConflict(userId: string, note: StoredNote, time: Date): Promise<void> {
    const path = join(this.#historyDir(userId, note.id), toConflictName(time))
    await writeFileSafely(path, serializeNote(note))
  }

  readConflict(userId: string, noteId: string, time: Date): Promise<StoredNote | null> {
    return readNote(noteId, join(this.#historyDir(userId, noteId), toConflictName(time)), time)
  }

  /** A decided conflict becomes an ordinary older version. */
  async conflictToSnapshot(userId: string, noteId: string, time: Date): Promise<void> {
    const dir = this.#historyDir(userId, noteId)
    const taken = new Set((await this.snapshots(userId, noteId)).map((other) => other.getTime()))
    let free = time.getTime()
    while (taken.has(free)) free += 1
    await rename(join(dir, toConflictName(time)), join(dir, toSnapshotName(new Date(free))))
    await syncPath(dir)
  }

  async deleteSnapshots(userId: string, noteId: string, times: Date[]): Promise<void> {
    const dir = this.#historyDir(userId, noteId)
    for (const time of times) await rm(join(dir, toSnapshotName(time)), { force: true })
  }

  /** Raw text of every stored version, one by one. */
  async *historyTexts(userId: string): AsyncGenerator<string> {
    const root = join(this.#usersDir, safeId(userId), 'history')
    for (const { name: noteId } of await list(root)) {
      for (const { name } of await list(join(root, noteId))) {
        if (!name.endsWith('.md')) continue
        // An expired version can disappear meanwhile.
        yield await readFile(join(root, noteId, name), 'utf8').catch((error: unknown) => {
          if (isMissing(error)) return ''
          throw error
        })
      }
    }
  }
}
