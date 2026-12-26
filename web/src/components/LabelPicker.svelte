<script lang="ts">
  import NewLabel from './NewLabel.svelte'

  interface Props {
    all: string[]
    /** Those that at least one of the notes has. */
    some: string[]
    /** Those that all the notes have. */
    everywhere: string[]
    onchange: (label: string, on: boolean) => void
  }
  let { all, some, everywhere, onchange }: Props = $props()
</script>

<div class="picker">
  {#if all.length > 0}
    <div class="list">
      {#each all as label (label)}
        <label>
          <input
            type="checkbox"
            checked={everywhere.includes(label)}
            indeterminate={some.includes(label) && !everywhere.includes(label)}
            onchange={() => onchange(label, !everywhere.includes(label))}
          />
          <span>{label}</span>
        </label>
      {/each}
    </div>
  {/if}
  <NewLabel {all} onadd={(label) => onchange(label, true)} />
</div>

<style>
  /* Rows reach almost to the edge of the panel, as in a menu. */
  .picker {
    width: 240px;
    margin: -8px;
  }
  .list {
    /* The field for a new one stays in sight. */
    max-height: min(320px, var(--visible-height, 100dvh) * 0.45);
    margin-bottom: 4px;
    padding-bottom: 4px;
    border-bottom: 1px solid var(--border);
    overflow-y: auto;
  }
  label {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 40px;
    padding: 8px 10px;
    border-radius: var(--radius);
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  label:hover {
    background: var(--hover);
  }
  label:has(:focus-visible) {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }
  input {
    flex: none;
    width: 18px;
    height: 18px;
    margin: 0;
    outline: 0;
    cursor: inherit;
  }
  @media (pointer: coarse) and (max-width: 640px) {
    .picker {
      width: auto;
    }
  }
  @media (pointer: coarse) {
    label {
      min-height: 48px;
    }
  }
</style>
