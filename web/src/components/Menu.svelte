<script lang="ts">
  import { COLORS } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import { hrefTo, route, type View } from '../route.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon, { type IconName } from './Icon.svelte'

  interface Props {
    notes: NotesStore
    /** Something was chosen. */
    onchoose: () => void
    oneditlabels: () => void
  }
  let { notes, onchoose, oneditlabels }: Props = $props()

  const current = $derived(hrefTo(route.view))
  const isCurrent = (view: View) => (hrefTo(view) === current ? 'page' : undefined)
</script>

{#snippet item(view: View, icon: IconName, text: string)}
  <a href={hrefTo(view)} aria-current={isCurrent(view)} onclick={onchoose}>
    <Icon name={icon} />
    <span>{text}</span>
  </a>
{/snippet}

<nav aria-label={t('menu')}>
  {@render item({ name: 'notes' }, 'notes', t('viewNotes'))}

  <h2>{t('labels')}</h2>
  {#each notes.labels as label (label)}
    {@render item({ name: 'label', label }, 'label', label)}
  {/each}
  <button onclick={oneditlabels}>
    <Icon name="edit" />
    <span>{t('editLabels')}</span>
  </button>

  <h2>{t('colors')}</h2>
  <div class="colors">
    {#each COLORS.filter((color) => color !== 'default') as color (color)}
      <a
        class="color"
        href={hrefTo({ name: 'color', color })}
        data-color={color}
        aria-label={t(`color_${color}`)}
        title={t(`color_${color}`)}
        aria-current={isCurrent({ name: 'color', color })}
        onclick={onchoose}
      >
        {#if isCurrent({ name: 'color', color })}<Icon name="check" />{/if}
      </a>
    {/each}
  </div>

  <div class="places">
    {@render item({ name: 'archive' }, 'archive', t('viewArchive'))}
    {@render item({ name: 'trash' }, 'trash', t('viewTrash'))}
  </div>
  <div class="last">{@render item({ name: 'settings' }, 'settings', t('viewSettings'))}</div>
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 100%;
    padding: 12px;
  }
  a,
  button {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 9px 12px;
    border: 0;
    border-radius: var(--radius);
    color: inherit;
    text-align: left;
    text-decoration: none;
  }
  a:hover {
    background: var(--hover);
  }
  a[aria-current] {
    background: var(--pressed);
    font-weight: 600;
  }
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  h2 {
    padding: 16px 12px 6px;
    color: var(--text-muted);
    font-size: 13px;
    font-weight: 600;
  }
  .colors {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 6px;
    padding: 0 12px;
  }
  .color {
    justify-content: center;
    height: 34px;
    padding: 0;
    border: 1px solid var(--border-strong);
    background: var(--surface) !important;
  }
  .places {
    margin-top: 16px;
  }
  .last {
    margin-top: auto;
    padding-top: 16px;
  }
</style>
