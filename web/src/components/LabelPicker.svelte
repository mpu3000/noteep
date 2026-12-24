<script lang="ts">
  import { MAX_LABEL_LENGTH } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import { cleanLabel } from '../labels.ts'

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

{#each all as label (label)}
  <label>
    <input type="checkbox" checked={value.includes(label)} onchange={() => toggle(label)} />
    <span>{label}</span>
  </label>
{/each}
<form onsubmit={add}>
  <input
    type="text"
    aria-label={t('newLabel')}
    placeholder={t('newLabel')}
    maxlength={MAX_LABEL_LENGTH}
    bind:value={text}
  />
  <button disabled={!text.trim()}>{t('addLabel')}</button>
</form>

<style>
  label {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 4px;
    overflow-wrap: anywhere;
  }
  input[type='checkbox'] {
    flex: none;
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--text);
  }
  form {
    display: flex;
    gap: 8px;
    margin-top: 4px;
  }
  input[type='text'] {
    width: 180px;
    padding: 7px 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
  }
  @media (pointer: coarse) {
    label {
      min-height: 44px;
    }
  }
</style>
