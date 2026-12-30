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
          <a href={hrefTo({ name: 'label', label })} draggable="false"><span>{label}</span></a>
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
    gap: 6px;
    padding: 0;
    list-style: none;
  }
  li {
    max-width: 100%;
  }
  span {
    display: block;
    padding: 1px 8px;
    border: 1px solid var(--border);
    /* They are so low that corners of a card would make them round. */
    border-radius: 6px;
    /* They must not draw the eye from the text. */
    color: var(--text-muted);
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .removable {
    display: flex;
    align-items: center;
    border: 1px solid var(--border);
    border-radius: 6px;
  }
  .removable span {
    border: 0;
    padding: 2px 4px 2px 8px;
  }
  .removable a {
    min-width: 0;
  }
  button {
    display: grid;
    flex: none;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: none;
    color: var(--text-muted);
  }
  button:hover {
    background: var(--hover);
    color: var(--text);
  }
  button :global(svg) {
    width: 12px;
    height: 12px;
    opacity: 0.75;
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
  /* Apart from the text above them. */
  .quiet:not(:first-child) {
    margin-top: 6px;
  }
  .quiet span {
    padding: 1px 7px;
    font-size: 12px;
  }
  a {
    position: relative;
    display: block;
    text-decoration: none;
  }
  a:hover span {
    background: var(--hover);
  }
  /* The place to hit is bigger than the label, but never takes a part of another one. */
  @media (pointer: coarse) {
    a span {
      position: relative;
      z-index: 1;
    }
    a::before {
      position: absolute;
      inset: -8px -4px -12px;
      content: '';
    }
  }
</style>
