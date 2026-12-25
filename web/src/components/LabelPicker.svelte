<script lang="ts">
  import NewLabel from './NewLabel.svelte'

  interface Props {
    all: string[]
    value: string[]
    onchange: (labels: string[]) => void
  }
  let { all, value, onchange }: Props = $props()

  const toggle = (label: string) =>
    onchange(value.includes(label) ? value.filter((item) => item !== label) : [...value, label])
</script>

<div class="picker">
  {#if all.length > 0}
    <div class="list">
      {#each all as label (label)}
        <label>
          <input type="checkbox" checked={value.includes(label)} onchange={() => toggle(label)} />
          <span>{label}</span>
        </label>
      {/each}
    </div>
  {/if}
  <NewLabel
    {all}
    onadd={(label) => {
      if (!value.includes(label)) onchange([...value, label])
    }}
  />
</div>

<style>
  /* Rows reach almost to the edge of the panel, as in a menu. */
  .picker {
    width: 240px;
    margin: -8px;
  }
  .list {
    /* The field for a new one stays in sight. */
    max-height: min(320px, 45dvh);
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
    accent-color: var(--text);
    cursor: inherit;
  }
  @media (pointer: coarse) {
    label {
      min-height: 48px;
    }
  }
</style>
