<script lang="ts">
  import { t } from '../i18n.ts'
  import { hrefTo, route, type View } from '../route.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import AddLabel from './AddLabel.svelte'
  import Icon, { type IconName } from './Icon.svelte'
  import UserMenu from './UserMenu.svelte'

  interface Props {
    notes: NotesStore
    /** Something was chosen. */
    onchoose: (view: View) => void
  }
  let { notes, onchoose }: Props = $props()

  /** Only those that have something to show, and the one being shown right now. */
  const colors = $derived.by(() => {
    const { view } = route
    if (view.name !== 'color' || notes.colors.includes(view.color)) return notes.colors
    return [...notes.colors, view.color]
  })
  const unnamed = $derived(colors.filter((color) => !notes.colorNames[color]))
  /** Users are a part of the settings. */
  const current = $derived(hrefTo(route.view.name === 'users' ? { name: 'settings' } : route.view))
  const isCurrent = (view: View) => (hrefTo(view) === current ? 'page' : undefined)
</script>

{#snippet item(view: View, icon: IconName, text: string, count = 0)}
  <a href={hrefTo(view)} aria-current={isCurrent(view)} onclick={() => onchoose(view)}>
    <Icon name={icon} />
    <span>{text}</span>
    {#if count > 0}<span class="count">{count}</span>{/if}
  </a>
{/snippet}

<nav aria-label={t('menu')}>
  {@render item({ name: 'notes' }, 'notes', t('viewNotes'))}
  {#if notes.conflicts.length > 0}
    {@render item({ name: 'conflicts' }, 'warning', t('viewConflicts'), notes.conflicts.length)}
  {/if}

  {#if notes.labels.length > 0}
    <div class="group" role="group" aria-label={t('labels')}>
      {#each notes.labels as label (label)}
        {@render item({ name: 'label', label }, notes.labelIcon(label), label)}
      {/each}
    </div>
  {/if}

  {#if notes.loaded}<div class="add"><AddLabel {notes} /></div>{/if}

  <!-- A color with a name is a place like a label, the others are only small squares. -->
  {#if colors.length > 0}
    <div class="group" role="group" aria-label={t('colors')}>
      {#each colors.filter((color) => notes.colorNames[color]) as color (color)}
        <a
          href={hrefTo({ name: 'color', color })}
          aria-current={isCurrent({ name: 'color', color })}
          onclick={() => onchoose({ name: 'color', color })}
        >
          <span class="square" data-color={color}></span>
          <span>{notes.colorNames[color]}</span>
        </a>
      {/each}
      <div class="colors">
        {#each unnamed as color (color)}
          <a
            class="color"
            href={hrefTo({ name: 'color', color })}
            aria-label={t(`color_${color}`)}
            title={t(`color_${color}`)}
            aria-current={isCurrent({ name: 'color', color })}
            onclick={() => onchoose({ name: 'color', color })}
          >
            <span class="square" data-color={color}></span>
          </a>
        {/each}
      </div>
    </div>
  {/if}

  <div class="group">
    {@render item({ name: 'archive' }, 'archive', t('viewArchive'))}
    {@render item({ name: 'trash' }, 'trash', t('viewTrash'))}
  </div>
  <div class="last">
    {@render item({ name: 'settings' }, 'settings', t('viewSettings'))}
    <UserMenu {notes} onusers={() => onchoose({ name: 'users' })} />
  </div>
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 100%;
    padding: 12px 12px var(--bottom);
  }
  a {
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
    background: var(--current);
    color: var(--on-current);
    font-weight: 600;
  }
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .count {
    flex: none;
    margin-left: auto;
    padding: 0 8px;
    border-radius: var(--radius);
    background: var(--warning);
    font-size: 14px;
    font-weight: 600;
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-top: 16px;
  }
  /* It takes the place of the space between groups. */
  .add + .group {
    margin-top: 0;
  }
  .colors {
    display: flex;
    flex-wrap: wrap;
    /* Seven of them fit in a row. */
    padding-left: 7px;
  }
  .color {
    padding: 5px;
  }
  .square {
    flex: none;
    width: 20px;
    height: 20px;
    border: 1px solid var(--border-strong);
    border-radius: 4px;
  }
  .color[aria-current] .square {
    border-color: var(--text);
    outline: 1px solid var(--text);
  }
  /* A finger needs more space than a mouse. */
  @media (pointer: coarse) {
    nav a:not(.color) {
      min-height: 48px;
    }
    .color {
      padding: 12px 9.5px;
    }
    .colors {
      padding-left: 2px;
    }
  }
  .last {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-top: auto;
    padding-top: 16px;
  }
</style>
