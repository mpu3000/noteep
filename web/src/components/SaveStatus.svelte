<script lang="ts">
  import { t } from '../i18n.ts'
  import type { SaveStatus } from '../store/notes.svelte.ts'

  /** Saving is normal and stays quiet. Only a problem is always shown. */
  let { status, onlyProblems = false }: { status: SaveStatus; onlyProblems?: boolean } = $props()

  const SHOW_SAVED_MS = 2000
  const SLOW_MS = 2000

  let text = $state('')
  let previous: SaveStatus = 'saved'
  const isProblem = $derived(status === 'retrying' || status === 'rejected')

  $effect(() => {
    const wasSaved = previous === 'saved'
    previous = status
    if (status === 'retrying') text = t('statusRetrying')
    else if (status === 'rejected') text = t('statusRejected')
    else {
      text = !onlyProblems && status === 'saved' && !wasSaved ? t('statusSaved') : ''
      if (onlyProblems) return
      const next = status === 'saved' ? '' : t('statusSaving')
      const timer = setTimeout(() => (text = next), status === 'saved' ? SHOW_SAVED_MS : SLOW_MS)
      return () => clearTimeout(timer)
    }
  })
</script>

<span class={{ problem: isProblem }} role="status">{text}</span>

<style>
  span {
    color: var(--text-muted);
    font-size: 14px;
  }
  .problem {
    color: var(--danger);
    font-weight: 600;
  }
</style>
