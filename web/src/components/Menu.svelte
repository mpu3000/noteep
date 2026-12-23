<script lang="ts">
  import { t } from '../i18n.ts'
  import { hrefTo, route, type View } from '../route.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon, { type IconName } from './Icon.svelte'

  interface Props {
    notes: NotesStore
    /** Something was chosen. */
    onchoose: (view: View) => void
    oneditlabels: () => void
  }
  let { notes, onchoose, oneditlabels }: Props = $props()

  /** Only those that have something to show, and the one being shown right now. */
  const colors = $derived.by(() => {
    const { view } = route
    if (view.name !== 'color' || notes.colors.includes(view.color)) return notes.colors
    return [...notes.colors, view.color]
  })
  const current = $derived(hrefTo(route.view))
  const isCurrent = (view: View) => (hrefTo(view) === current ? 'page' : undefined)
</script>

{#snippet item(view: View, icon: IconName, text: string)}
  <a href={hrefTo(view)} aria-current={isCurrent(view)} onclick={() => onchoose(view)}>
    <Icon name={icon} />
    <span>{text}</span>
  </a>
{/snippet}

<nav aria-label={t('menu')}>
  {@render item({ name: 'notes' }, 'notes', t('viewNotes'))}

  {#if notes.labels.length > 0}
    <div class="group" role="group" aria-label={t('labels')}>
      {#each notes.labels as label (label)}
        {@render item({ name: 'label', label }, 'label', label)}
      {/each}
      <button class="edit" onclick={oneditlabels}>{t('editLabels')}</button>
    </div>
  {/if}

  {#if colors.length > 0}
    <div class="group colors" role="group" aria-label={t('colors')}>
      {#each colors as color (color)}
        <a
          class="color"
          href={hrefTo({ name: 'color', color })}
          aria-label={t(`color_${color}`)}
          title={t(`color_${color}`)}
          aria-current={isCurrent({ name: 'color', color })}
          onclick={() => onchoose({ name: 'color', color })}
        >
          <span data-color={color}></span>
        </a>
      {/each}
    </div>
  {/if}

  <div class="group">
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
  .group {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-top: 16px;
  }
  /* Under the names of labels, but not as one of them. */
  .edit {
    padding-block: 6px;
    padding-left: 46px;
    color: var(--text-muted);
    font-size: 13px;
  }
  .colors {
    flex-direction: row;
    gap: 0;
    flex-wrap: wrap;
    padding: 0 7px;
  }
  .color {
    padding: 5px;
  }
  .color span {
    width: 20px;
    height: 20px;
    border: 1px solid var(--border-strong);
    border-radius: 4px;
  }
  .color[aria-current] span {
    border-color: var(--text);
    outline: 1px solid var(--text);
  }
  /* A finger needs more space than a mouse. */
  @media (pointer: coarse) {
    .color {
      padding: 9px;
    }
    .colors {
      padding: 0 3px;
    }
  }
  .last {
    margin-top: auto;
    padding-top: 16px;
  }
</style>
