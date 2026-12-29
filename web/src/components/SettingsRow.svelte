<script lang="ts">
  import type { Snippet } from 'svelte'

  interface Props {
    title: string
    /** A snippet when there is a link in it. */
    text?: string | Snippet
    /** On a phone the choice is as wide as the page, under its title. */
    wide?: boolean
    children?: Snippet
  }
  let { title, text = '', wide = false, children }: Props = $props()
</script>

<div class="row">
  <p class="title">{title}</p>
  {#if text}
    <p class="text">
      {#if typeof text === 'string'}{text}{:else}{@render text()}{/if}
    </p>
  {/if}
  {#if children}<div class={['buttons', { beside: text, wide }]}>{@render children()}</div>{/if}
</div>

<style>
  .row {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    column-gap: 16px;
    padding: 14px 0;
  }
  :global(.row) + .row {
    border-top: 1px solid var(--border);
  }
  .title {
    overflow-wrap: anywhere;
  }
  .text {
    font-size: 14px;
    color: var(--text-muted);
  }
  .buttons {
    grid-row: 1;
    grid-column: 2;
    display: flex;
    gap: 8px;
  }
  .beside {
    grid-row: 1 / 3;
  }
  .buttons :global(> button) {
    border-color: var(--border-strong);
  }
  /* The text would be only a narrow column beside the button. */
  @media (max-width: 599px) {
    .beside {
      grid-row: 1;
    }
    .wide {
      grid-row: 2;
      grid-column: 1 / 3;
      margin-top: 8px;
    }
    .wide :global(> *) {
      flex: 1;
    }
    .text {
      grid-column: 1 / 3;
      margin-top: 4px;
    }
  }
</style>
