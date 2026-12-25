<script lang="ts">
  import { t } from '../i18n.ts'
  import Icon from './Icon.svelte'

  interface Props {
    query: string
    /** Name of the label or the place that is being searched, empty for all notes. */
    place: string
    onfocus: () => void
    oninput: () => void
  }
  let { query = $bindable(), place, onfocus, oninput }: Props = $props()

  let input: HTMLInputElement

  const clear = () => {
    query = ''
    input.focus()
  }

  const onkeydown = (event: KeyboardEvent) => {
    if (event.isComposing) return
    if (event.key === 'Escape') query = ''
    // Results are shown while typing, this only hides the keyboard of a phone.
    if (event.key === 'Escape' || event.key === 'Enter') input.blur()
  }

  const onshortcut = (event: KeyboardEvent) => {
    if (event.key.toLowerCase() !== 'k' || event.altKey || event.shiftKey) return
    if (!(event.ctrlKey || event.metaKey) || document.querySelector('dialog[open]')) return
    event.preventDefault()
    input.select()
  }
</script>

<svelte:window onkeydown={onshortcut} />

<div class="search" role="search">
  <Icon name="search" />
  <input
    bind:this={input}
    type="search"
    enterkeyhint="search"
    autocomplete="off"
    spellcheck="false"
    aria-label={t('search')}
    placeholder={place ? t('searchIn', { name: place }) : t('search')}
    bind:value={query}
    {onfocus}
    {oninput}
    {onkeydown}
  />
  {#if query}
    <button class="icon" aria-label={t('clearSearch')} title={t('clearSearch')} onclick={clear}>
      <Icon name="close" />
    </button>
  {/if}
</div>

<style>
  .search {
    position: relative;
    display: flex;
    flex: 1;
    align-items: center;
    min-width: 0;
    max-width: 560px;
    margin-inline: auto;
    height: 44px;
    padding-left: 12px;
    border-radius: var(--radius);
    /* Quiet, the field for a new note is more important. */
    background: color-mix(in srgb, var(--hover) 50%, transparent);
    color: var(--text-muted);
  }
  .search:focus-within {
    outline: 2px solid var(--focus);
    outline-offset: -1px;
  }
  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0 10px;
    border: 0;
    outline: 0;
    background: none;
    color: var(--text);
    text-overflow: ellipsis;
    appearance: none;
  }
  input::placeholder {
    color: var(--text-muted);
    opacity: 1;
  }
  input::-webkit-search-cancel-button {
    display: none;
  }
</style>
