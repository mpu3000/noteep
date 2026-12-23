<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements'

  interface Props extends HTMLInputAttributes {
    label: string
    value: string
    hint?: string
  }
  let { label, value = $bindable(), hint, ...rest }: Props = $props()

  const id = $props.id()
</script>

<div>
  <label for={id}>{label}</label>
  <input
    {id}
    maxlength="256"
    aria-describedby={hint ? `${id}-hint` : undefined}
    {...rest}
    bind:value
  />
  {#if hint}<p id="{id}-hint">{hint}</p>{/if}
</div>

<style>
  div {
    display: grid;
    gap: 4px;
    font-size: 14px;
  }
  input {
    min-width: 0;
    padding: 9px 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    font-size: 16px;
  }
  p {
    color: var(--text-muted);
  }
</style>
