import { TRASH_DAYS } from '../shared/types.ts'
import type { AttachmentStore } from './attachments/store.ts'
import type { UnusedAttachments } from './db/unused-attachments.ts'
import { log } from './log.ts'
import type { NoteService } from './notes/service.ts'

const DAY_MS = 86_400_000
const UNUSED_IMAGE_DAYS = 30

export interface CleanUpDeps {
  userIds: string[]
  notes: NoteService
  attachments: AttachmentStore
  unused: UnusedAttachments
  now?: Date
}

/** Runs once a day. Empties old trash and removes images that nothing has used for a long time. */
export const cleanUp = async (deps: CleanUpDeps): Promise<void> => {
  const { userIds, notes, attachments, unused, now = new Date() } = deps
  const trashedBefore = new Date(now.getTime() - TRASH_DAYS * DAY_MS)
  const unusedBefore = now.getTime() - UNUSED_IMAGE_DAYS * DAY_MS
  for (const userId of userIds) {
    let deletedNotes = 0
    for (const noteId of notes.trashedBefore(userId, trashedBefore)) {
      const status = await notes.deleteForever(userId, noteId, { trashedBefore })
      if (status === 'ok') deletedNotes += 1
    }
    const candidates = await notes.unreferenced(userId, await attachments.list(userId))
    const expired = unused.update(userId, candidates, now.getTime(), unusedBefore)
    for (const ref of expired) {
      await attachments.delete(userId, ref)
      unused.remove(userId, ref)
    }
    if (deletedNotes + expired.length > 0) {
      log.info(`Cleanup removed ${deletedNotes} notes from the trash, ${expired.length} images`)
    }
  }
}
