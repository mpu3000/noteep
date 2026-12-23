<script lang="ts">
  import { t } from '../i18n.ts'

  let { text }: { text: string } = $props()
  let copied = $state(false)

  // Browsers offer the clipboard only over HTTPS and on localhost.
  const { clipboard } = navigator as { clipboard?: Clipboard }
</script>

{#if clipboard}
  <button
    type="button"
    onclick={async () => {
      await clipboard.writeText(text).catch(() => {})
      copied = true
    }}
  >
    {t(copied ? 'copied' : 'copy')}
  </button>
{/if}
