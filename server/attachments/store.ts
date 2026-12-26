import { readFile, rm, rmdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { isAttachmentFile, type AttachmentRef } from '../../shared/attachments.ts'
import { isId } from '../../shared/ids.ts'
import { isMissing, list, TEMP_PREFIX, writeFileSafely } from '../fs.ts'
import type { ProcessedImage } from './images.ts'

const TEMP_MAX_AGE_MS = 3_600_000

/** All file access to images. Paths are built only from checked names. */
export class AttachmentStore {
  readonly #usersDir: string

  constructor(dataDir: string) {
    this.#usersDir = join(dataDir, 'users')
  }

  #userDir(userId: string) {
    if (!isId(userId)) throw new Error('Invalid id in a file path')
    return join(this.#usersDir, userId, 'attachments')
  }

  #path(userId: string, { noteId, file }: AttachmentRef, thumbnail = false) {
    if (!isId(noteId) || !isAttachmentFile(file)) throw new Error('Invalid name in a file path')
    return join(this.#userDir(userId), noteId, `${thumbnail ? 'thumb_' : ''}${file}`)
  }

  async exists(userId: string, ref: AttachmentRef, thumbnail = false): Promise<boolean> {
    try {
      return (await stat(this.#path(userId, ref, thumbnail))).isFile()
    } catch (error) {
      if (isMissing(error)) return false
      throw error
    }
  }

  async read(userId: string, ref: AttachmentRef, thumbnail: boolean): Promise<Buffer | null> {
    try {
      return await readFile(this.#path(userId, ref, thumbnail))
    } catch (error) {
      if (isMissing(error)) return null
      throw error
    }
  }

  async write(userId: string, ref: AttachmentRef, image: ProcessedImage): Promise<void> {
    // The full image goes last, its presence means that the upload is complete.
    await writeFileSafely(this.#path(userId, ref, true), image.thumbnail)
    await writeFileSafely(this.#path(userId, ref), image.full)
  }

  /** Returns false when the original does not exist. */
  async copy(userId: string, from: AttachmentRef, to: AttachmentRef): Promise<boolean> {
    const full = await this.read(userId, from, false)
    const thumbnail = await this.read(userId, from, true)
    if (!full || !thumbnail) return false
    await this.write(userId, to, { full, thumbnail })
    return true
  }

  async delete(userId: string, ref: AttachmentRef): Promise<void> {
    await rm(this.#path(userId, ref), { force: true })
    await rm(this.#path(userId, ref, true), { force: true })
    // Fails when other files are left, that is fine.
    await rmdir(join(this.#userDir(userId), ref.noteId)).catch(() => {})
  }

  /** Images in one note folder, or in all of them. Also removes leftovers of a crash. */
  async list(userId: string, onlyNoteId?: string): Promise<AttachmentRef[]> {
    const refs: AttachmentRef[] = []
    const noteIds = onlyNoteId
      ? [onlyNoteId]
      : (await list(this.#userDir(userId))).filter((e) => e.isDirectory()).map((e) => e.name)
    for (const noteId of noteIds.filter(isId)) {
      const dir = join(this.#userDir(userId), noteId)
      for (const { name } of await list(dir)) {
        if (isAttachmentFile(name)) refs.push({ noteId, file: name })
        else if (name.startsWith(TEMP_PREFIX)) {
          const info = await stat(join(dir, name)).catch(() => null)
          if (info && Date.now() - info.mtimeMs > TEMP_MAX_AGE_MS) {
            await rm(join(dir, name), { force: true })
          }
        }
      }
    }
    return refs
  }
}
