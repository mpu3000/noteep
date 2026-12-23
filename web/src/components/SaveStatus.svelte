<script lang="ts">
  import { formatTime, t } from '../i18n.ts'
  import type { SaveStatus } from '../store/notes.svelte.ts'

  interface Props {
    status: SaveStatus
    /** Time of the last edit of the open note. Without it only problems are shown. */
    savedAt?: string
  }
  let { status, savedAt }: Props = $props()

  const isProblem = $derived(status === 'retrying' || status === 'rejected')
  const text = $derived.by(() => {
    if (status === 'retrying') return t('statusRetrying')
    if (status === 'rejected') return t('statusRejected')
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
