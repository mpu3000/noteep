<script lang="ts">
  import { t } from '../i18n.ts'
  import type { SaveStatus } from '../store/notes.svelte.ts'

  let { status }: { status: SaveStatus } = $props()

  const text = $derived(
    {
      saved: t('statusSaved'),
      saving: t('statusSaving'),
      retrying: t('statusRetrying'),
      rejected: t('statusRejected'),
    }[status],
  )
</script>

<span class={{ problem: status === 'retrying' || status === 'rejected' }} role="status">
  {text}
</span>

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
