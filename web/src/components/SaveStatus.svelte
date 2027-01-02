<script lang="ts">
  import { TRASH_DAYS } from '../../../shared/types.ts'
  import { formatTime, t } from '../i18n.ts'
  import type { SaveStatus } from '../store/notes.svelte.ts'

  interface Props {
    status: SaveStatus
    /** Number of changes the server does not have yet. */
    waiting: number
    /** Time of the last edit of the open note. Without it only problems are shown. */
    savedAt?: string | undefined
    /** For a note in the trash, which says how long it will stay there. */
    trashedAt?: string | null | undefined
  }
  let { status, waiting, savedAt, trashedAt }: Props = $props()

  const DAY_MS = 24 * 60 * 60 * 1000

  const isProblem = $derived(status === 'retrying' || status === 'rejected')
  const text = $derived.by(() => {
    const count = String(waiting)
    if (status === 'offline') {
      return waiting > 0 ? t('statusOfflineWaiting', { count }) : t('statusOffline')
    }
    if (status === 'retrying') return t('statusRetrying', { count })
    if (status === 'rejected') return t('statusRejected')
    if (trashedAt) {
      const end = new Date(trashedAt).getTime() + TRASH_DAYS * DAY_MS
      const days = Math.ceil((end - Date.now()) / DAY_MS)
      return days > 1 ? t('trashDays', { count: days }) : t('trashSoon')
    }
    if (!savedAt) return ''
    return status === 'saving' ? t('statusSaving') : t('statusSaved', { time: formatTime(savedAt) })
  })
</script>

<span class={{ problem: isProblem }} role={isProblem ? 'alert' : undefined}>{text}</span>

<style>
  span {
    color: var(--text-muted);
    font-size: 13px;
  }
  .problem {
    color: var(--danger);
    font-weight: 600;
  }
</style>
