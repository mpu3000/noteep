<script lang="ts">
  import { hrefTo } from '../route.svelte.ts'

  /** With links a click shows all notes with the label. */
  let { labels, links = false }: { labels: string[]; links?: boolean } = $props()
</script>

{#if labels.length > 0}
  <ul>
    {#each labels as label (label)}
      <li>
        {#if links}<a href={hrefTo({ name: 'label', label })}>{label}</a>{:else}<span>
            {label}
          </span>{/if}
      </li>
    {/each}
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
  }
  a,
  span {
    display: block;
    padding: 1px 8px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  a {
    position: relative;
    color: inherit;
    text-decoration: none;
  }
  a:hover {
    background: var(--hover);
  }
</style>
