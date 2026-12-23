<script lang="ts">
  import type { Snippet } from 'svelte'

  let {
    title,
    text = '',
    children,
  }: { title: string; text?: string; children?: Snippet } = $props()
</script>

<div class="row">
  <div class="about">
    <p>{title}</p>
    {#if text}<p class="text">{text}</p>{/if}
  </div>
  <div class="buttons">{@render children?.()}</div>
</div>

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    max-width: 620px;
    padding: 12px 0;
    border-bottom: 1px solid var(--border);
  }
  .about {
    flex: 1 1 140px;
    overflow-wrap: anywhere;
  }
  .text {
    font-size: 14px;
    color: var(--text-muted);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .buttons :global(button) {
    border-color: var(--border-strong);
  }
</style>
