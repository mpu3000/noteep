<script lang="ts">
  import { MAX_LABEL_LENGTH } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import { cleanLabel } from '../labels.ts'
  import Icon from './Icon.svelte'

  interface Props {
    all: string[]
    value: string[]
    onchange: (labels: string[]) => void
  }
  let { all, value, onchange }: Props = $props()

  let text = $state('')

  const toggle = (label: string) =>
    onchange(value.includes(label) ? value.filter((item) => item !== label) : [...value, label])

  const add = (event: SubmitEvent) => {
    event.preventDefault()
    const label = cleanLabel(text, all)
    text = ''
    if (label && !value.includes(label)) onchange([...value, label])
  }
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
  <form onsubmit={add}>
    <Icon name="add" />
    <input
      type="text"
      aria-label={t('newLabel')}
      placeholder={t('newLabel')}
      maxlength={MAX_LABEL_LENGTH}
      enterkeyhint="done"
      bind:value={text}
    />
    {#if text.trim()}<button>{t('addLabel')}</button>{/if}
  </form>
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
  label,
  form {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 40px;
    padding: 0 10px;
    border-radius: var(--radius);
  }
  label {
    padding-block: 8px;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  label:hover {
    background: var(--hover);
  }
  label:has(:focus-visible),
  form:has(input:focus-visible) {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }
  input[type='checkbox'] {
    flex: none;
    width: 18px;
    height: 18px;
    margin: 0;
    outline: 0;
    accent-color: var(--text);
    cursor: inherit;
  }
  form {
    padding-right: 4px;
    color: var(--text-muted);
  }
  form :global(svg) {
    flex: none;
    width: 18px;
    height: 18px;
  }
  input[type='text'] {
    flex: 1;
    min-width: 0;
    align-self: stretch;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    color: var(--text);
  }
  button {
    padding: 3px 10px;
    border-color: var(--border-strong);
    color: var(--text);
  }
  @media (pointer: coarse) {
    label,
    form {
      min-height: 48px;
    }
    button {
      min-height: 40px;
    }
  }
</style>
