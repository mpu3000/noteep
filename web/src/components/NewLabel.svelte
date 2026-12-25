<script lang="ts">
  import { MAX_LABEL_LENGTH } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import { cleanLabel } from '../labels.ts'
  import Icon from './Icon.svelte'

  interface Props {
    /** Those that exist already. */
    all: string[]
    onadd: (label: string) => void
    /** Ready for writing at once. */
    focused?: boolean
  }
  let { all, onadd, focused = false }: Props = $props()

  let text = $state('')

  const add = (event: SubmitEvent) => {
    event.preventDefault()
    const label = cleanLabel(text, all)
    text = ''
    if (label) onadd(label)
  }
</script>

<form onsubmit={add}>
  <Icon name="add" />
  <input
    type="text"
    aria-label={t('newLabel')}
    placeholder={t('newLabel')}
    maxlength={MAX_LABEL_LENGTH}
    enterkeyhint="done"
    bind:value={text}
    {@attach (input) => {
      if (focused) input.focus()
    }}
  />
  {#if text.trim()}<button>{t('addLabel')}</button>{/if}
</form>

<style>
  form {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 40px;
    padding: 0 4px 0 10px;
    border-radius: var(--radius);
    color: var(--text-muted);
  }
  form:has(input:focus-visible) {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }
  form :global(svg) {
    flex: none;
    width: 18px;
    height: 18px;
  }
  input {
    flex: 1;
    align-self: stretch;
    min-width: 0;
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
    form {
      min-height: 48px;
    }
    button {
      min-height: 40px;
    }
  }
</style>
