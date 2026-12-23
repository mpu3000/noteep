<script lang="ts">
  let { labels }: { labels: string[] } = $props()
</script>

{#if labels.length > 0}
  <ul>
    {#each labels as label (label)}<li>{label}</li>{/each}
  </ul>
{/if}

<style>
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 0;
    list-style: none;
  }
  li {
    max-width: 100%;
    padding: 1px 8px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
