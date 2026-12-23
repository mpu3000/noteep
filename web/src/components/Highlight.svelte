<script lang="ts">
  import type { Part } from '../search.ts'

  let { parts }: { parts: Part[] } = $props()
</script>

{#each parts as { text, found }, index (index)}{#if found}<mark>
      {text}
    </mark>{:else}{text}{/if}{/each}

<style>
  mark {
    border-radius: 2px;
    background: var(--mark);
    color: var(--mark-text);
  }
</style>
