<script lang="ts">
  import { t } from '../i18n.ts'
  import { hrefTo } from '../route.svelte.ts'
  import Icon from './Icon.svelte'

  interface Props {
    labels: string[]
    /** A click shows all notes with the label. */
    links?: boolean
    /** Less visible, so that the text of a card stands out. */
    quiet?: boolean
    /** Every label gets a button that takes it off the note. */
    onremove?: ((label: string) => void) | undefined
  }
  let { labels, links = false, quiet = false, onremove }: Props = $props()
</script>

{#if labels.length > 0}
  <ul class={{ quiet }}>
    {#each labels as label (label)}
      <li class={{ removable: onremove }}>
        {#if links}
          <a href={hrefTo({ name: 'label', label })}>{label}</a>
        {:else}
          <span>{label}</span>
        {/if}
        {#if onremove}
          <button
            aria-label={t('takeOffLabel', { label })}
            title={t('takeOffLabel', { label })}
            onclick={() => onremove(label)}
          >
            <Icon name="close" />
          </button>
        {/if}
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
  .removable {
    display: flex;
    align-items: center;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
  }
  .removable span {
    border: 0;
    padding-right: 2px;
  }
  button {
    display: grid;
    flex: none;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-muted);
  }
  button:hover {
    background: var(--hover);
    color: var(--text);
  }
  button :global(svg) {
    width: 14px;
    height: 14px;
  }
  /* A finger needs more space than a mouse. */
  @media (pointer: coarse) {
    button {
      position: relative;
      width: 36px;
      height: 32px;
      min-height: 0;
    }
    button::before {
      position: absolute;
      inset: -6px -4px;
      content: '';
    }
  }
  .quiet :is(a, span) {
    padding: 0 6px;
    border-color: var(--border);
    color: var(--text-muted);
    font-size: 12px;
  }
  /* Too small for a finger. A tap opens the note, the labels are in the menu. */
  @media (pointer: coarse) {
    .quiet :is(a, span) {
      font-size: 13px;
      pointer-events: none;
    }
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
