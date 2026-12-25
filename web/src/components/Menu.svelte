<script lang="ts">
  import { t } from '../i18n.ts'
  import { hrefTo, route, type View } from '../route.svelte.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon, { type IconName } from './Icon.svelte'
  import NewLabel from './NewLabel.svelte'
  import Popover from './Popover.svelte'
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
  const addLabel = async (label: string) => {
    try {
      if (!notes.labels.includes(label)) await notes.keepLabel(label, true)
    } catch (error) {
      return session.notify(session.explain(error))
    }
    // A note written there gets the label at once.
    const view: View = { name: 'label', label }
    onchoose(view)
    route.go(view)
  }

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

  <!-- Takes the place of the space between groups, so labels are not pushed down by it. -->
  <div class="divider" data-row>
    <Popover icon="add" label={t('newLabel')}>
      {#snippet children(close)}
        <div class="field">
          <NewLabel
            all={notes.labels}
            focused
            onadd={(label) => {
              close()
              void addLabel(label)
            }}
          />
        </div>
      {/snippet}
    </Popover>
  </div>
  {#if notes.labels.length > 0}
    <div class="group labels" role="group" aria-label={t('labels')}>
      {#each notes.labels as label (label)}
        {@render item({ name: 'label', label }, notes.labelIcon(label), label)}
      {/each}
    </div>
  {/if}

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
    <UserMenu user={notes.user} onusers={() => onchoose({ name: 'users' })} />
  </div>
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 100%;
    padding: 12px;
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
    background: var(--pressed);
    font-weight: 600;
  }
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .divider {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 28px;
    padding-left: 12px;
    color: var(--text-muted);
  }
  .divider::before {
    flex: 1;
    border-top: 1px solid var(--border);
    content: '';
  }
  .divider :global(button.icon) {
    padding: 4px;
  }
  /* Icons stand under each other. */
  .field :global(form) {
    padding-left: 8px;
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
  .labels {
    margin-top: 0;
  }
  .colors {
    display: flex;
    flex-wrap: wrap;
    padding: 0 7px;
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
      padding: 12px;
    }
    .colors {
      padding: 0;
    }
    /* The button reaches over the rows around it. */
    .divider :global(button.icon) {
      position: relative;
      padding: 12px;
      background: none;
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
