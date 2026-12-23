import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { mkdir, open, readdir, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { isId } from '../shared/ids.ts'

export const TEMP_PREFIX = '.tmp-'

export const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException).code === 'ENOENT'

/** Folder entries, none when the folder does not exist. */
export const list = async (dir: string) => {
  try {
    return await readdir(dir, { withFileTypes: true })
  } catch (error) {
    if (isMissing(error)) return []
    throw error
  }
}

export const syncPath = async (path: string): Promise<void> => {
  const handle = await open(path, 'r')
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

/** Atomic and durable: after a crash the file holds either the old or the new version. */
export const writeFileSafely = async (path: string, data: string | Uint8Array): Promise<void> => {
  const dir = dirname(path)
  await mkdir(dir, { recursive: true })
  const temp = join(dir, `${TEMP_PREFIX}${randomBytes(12).toString('hex')}`)
  try {
    const handle = await open(temp, 'wx', 0o600)
    try {
      await handle.writeFile(data)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(temp, path)
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {})
    throw error
  }
  await syncPath(dir)
}

/** Files of a deleted user are kept, only out of reach of the app. */
export const moveUserToDeleted = (dataDir: string, userId: string): void => {
  if (!isId(userId)) throw new Error('Invalid id in a file path')
  const from = join(dataDir, 'users', userId)
  if (!existsSync(from)) return
  const dir = join(dataDir, 'deleted')
  mkdirSync(dir, { recursive: true })
  const to = join(dir, userId)
  // Left by a crash in the middle of an earlier deletion.
  renameSync(from, existsSync(to) ? `${to}-${Date.now()}` : to)
}
