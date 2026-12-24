<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity'
  import { onMount } from 'svelte'
  import { newId } from '../../../shared/ids.ts'
  import { TRASH_DAYS, type Note, type NoteMeta } from '../../../shared/types.ts'
  import ColorNameDialog from '../components/ColorNameDialog.svelte'
  import Icon from '../components/Icon.svelte'
  import LabelsDialog from '../components/LabelsDialog.svelte'
  import Menu from '../components/Menu.svelte'
  import NoteCard from '../components/NoteCard.svelte'
  import NoteDialog from '../components/NoteDialog.svelte'
  import Notice from '../components/Notice.svelte'
  import SaveStatus from '../components/SaveStatus.svelte'
  import SearchField from '../components/SearchField.svelte'
  import UserSettings from '../components/UserSettings.svelte'
  import { t, type TextKey } from '../i18n.ts'
  import { masonry } from '../masonry.ts'
  import { reorder } from '../reorder.ts'
  import { hrefTo, route, type View } from '../route.svelte.ts'
  import { search, searchWords } from '../search.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import { swipeMenu } from '../swipe.ts'
  import Settings from './Settings.svelte'

  let { notes }: { notes: NotesStore } = $props()

  /** Only for small screens, on a wide one the menu is always there. */
  let menuOpen = $state(false)
  const phone = new MediaQuery('max-width: 451px')
  let menu: HTMLElement
  let shade: HTMLElement
  let scrollY = $state(0)
  /** The field for a new note is out of sight. */
  const scrolled = $derived(scrollY > 80)
  let editingLabels = $state(false)
  let namingColor = $state(false)
  let query = $state('')
  const words = $derived(searchWords(query))
  const isSearching = $derived(query.trim() !== '')

  interface Section {
    title: TextKey
    notes: Note[]
  }

  const split = (list: Note[]): Section[] => [
    { title: 'pinned', notes: notes.pinned.filter((note) => list.includes(note)) },
    { title: 'others', notes: list.filter((note) => !note.pinned && !note.archived) },
  ]

  const sections = $derived.by((): Section[] => {
    const { view } = route
    const found = search(notes.all, query)
    if (view.name === 'trash') {
      const trashed = found.filter((note) => note.trashedAt)
      trashed.sort((a, b) => b.trashedAt!.localeCompare(a.trashedAt!))
      return [{ title: 'viewTrash', notes: trashed }]
    }
    const existing = found.filter((note) => !note.trashedAt)
    if (view.name === 'conflicts') {
      return [{ title: 'viewConflicts', notes: existing.filter((note) => note.conflict) }]
    }
    const archived = existing.filter((note) => note.archived)
    if (view.name === 'archive') return [{ title: 'viewArchive', notes: archived }]
    if (view.name === 'notes' && !isSearching) return split(existing)
    const matches = (note: Note) =>
      view.name === 'notes' ||
      (view.name === 'label' && note.labels.includes(view.label)) ||
      (view.name === 'color' && note.color === view.color)
    return [
      ...split(existing.filter(matches)),
      { title: 'viewArchive', notes: archived.filter(matches) },
    ]
  })

  let last: { href: string; sections: Section[] } | null = null
  /** Stands still while a note is open, so nothing moves in the background during editing. */
  const shown = $derived.by(() => {
    const href = `${hrefTo(route.view)} ${query}`
    if (route.noteId && last?.href === href) return last.sections
    const visible = sections.filter((section) => section.notes.length > 0)
    if (notes.loaded) last = { href, sections: visible }
    return visible
  })
  const hasTitles = $derived(shown.some(({ title }) => title === 'pinned') || shown.length > 1)

  const heading = $derived.by(() => {
    const { view } = route
    if (view.name === 'conflicts') return t('viewConflicts')
    if (view.name === 'archive') return t('viewArchive')
    if (view.name === 'trash') return t('viewTrash')
    if (view.name === 'label') return view.label
    if (view.name === 'color') return notes.colorName(view.color)
    return ''
  })
  const emptyText = $derived.by((): TextKey => {
    if (!notes.loaded) return 'loading'
    if (isSearching) return 'emptySearch'
    const { name } = route.view
    if (name === 'conflicts') return 'emptyConflicts'
    if (name === 'archive') return 'emptyArchive'
    if (name === 'trash') return 'emptyTrash'
    return name === 'notes' ? 'emptyNotes' : 'emptyFilter'
  })

  const inSettings = $derived(route.view.name === 'settings' || route.view.name === 'users')
  const canCreate = $derived(
    !inSettings && !['conflicts', 'archive', 'trash'].includes(route.view.name),
  )
  /** A note created in a filtered view belongs to it. */
  const initialMeta = $derived.by((): Partial<NoteMeta> | undefined => {
    const { view } = route
    if (view.name === 'label') return { labels: [view.label] }
    return view.name === 'color' ? { color: view.color } : undefined
  })

  const canReorder = ({ title, notes }: Section) => title === 'pinned' && notes.length > 1
  /** Other pinned notes can be hidden by a filter, so the place is given by a neighbor. */
  const movePinned = (from: number, to: number, after: boolean) => {
    const list = shown.find(({ title }) => title === 'pinned')!.notes
    if (from !== to) notes.movePinned(list[from]!.id, list[to]!.id, after)
  }

  const open = (id: string) => {
    // The list must not change under the cursor later.
    notes.sinkCheckedTasks(id)
    route.open(id)
  }

  $effect(() => {
    void hrefTo(route.view)
    void route.noteId
    void query
    notes.releasePlaces()
  })

  /** The new note starts as a checklist. */
  let checklist = $state(false)
  const create = (asChecklist = false) => {
    checklist = asChecklist
    // A new note would not be among the results.
    query = ''
    route.open(newId())
  }

  const choose = (view: View) => {
    menuOpen = false
    // Other places can be combined with the search.
    if (['notes', 'settings', 'users'].includes(view.name)) query = ''
  }

  const startSearch = () => {
    if (inSettings) route.go({ name: 'notes' })
    scrollTo(0, 0)
  }

  const onkeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') menuOpen = false
    if (event.key !== 'c' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
    const target = event.target as HTMLElement
    if (route.noteId || menuOpen || !canCreate) return
    if (target.closest('input, select, textarea, dialog, [contenteditable], [popover]')) return
    event.preventDefault()
    create()
  }

  // A file dropped next to the text would otherwise replace the whole page.
  const ignoreFiles = (event: DragEvent) => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
  }

  onMount(() => {
    const wide = matchMedia('(min-width: 900px)')
    const close = () => {
      if (wide.matches) menuOpen = false
    }
    wide.addEventListener('change', close)
    const stopSwiping = swipeMenu({
      menu,
      shade,
      isOpen: () => menuOpen,
      setOpen: (open) => (menuOpen = open),
    })
    return () => {
      wide.removeEventListener('change', close)
      stopSwiping()
    }
  })
</script>

<svelte:window bind:scrollY {onkeydown} ondragover={ignoreFiles} ondrop={ignoreFiles} />

<header>
  <button
    class="icon hamburger"
    aria-label={t('menu')}
    title={t('menu')}
    aria-expanded={menuOpen}
    aria-controls="menu"
    onclick={() => (menuOpen = !menuOpen)}
  >
    <Icon name="menu" />
  </button>
  <div class="name">
    <a href={hrefTo({ name: 'notes' })} onclick={() => choose({ name: 'notes' })}>noteep</a>
  </div>
  <SearchField
    bind:query
    place={heading}
    onfocus={() => (menuOpen = false)}
    oninput={startSearch}
  />
  {#if !inSettings}
    <button
      class="icon columns"
      aria-label={t(notes.twoOnPhone ? 'oneColumn' : 'twoColumns')}
      title={t(notes.twoOnPhone ? 'oneColumn' : 'twoColumns')}
      onclick={() => notes.setTwoOnPhone(!notes.twoOnPhone)}
    >
      <Icon name={notes.twoOnPhone ? 'oneColumn' : 'twoColumns'} />
    </button>
  {/if}
  <div class="status"><SaveStatus status={notes.status} waiting={notes.waiting} /></div>
</header>

<!-- On a small screen it slides over the notes, the bar with its button stays visible. -->
<aside id="menu" class={{ open: menuOpen }} bind:this={menu}>
  <Menu {notes} onchoose={choose} />
</aside>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  class={['shade', { open: menuOpen }]}
  bind:this={shade}
  onclick={() => (menuOpen = false)}
></div>

<main inert={menuOpen}>
  <div class="page">
    {#if route.view.name === 'users' && notes.user.isAdmin}
      <UserSettings user={notes.user} />
    {:else if inSettings}
      <Settings {notes} />
    {:else}
      {#if canCreate && !isSearching}
        <div class="new">
          <button class="text" onclick={() => create()}>{t('takeNote')}</button>
          <button
            class="icon"
            aria-label={t('newChecklist')}
            title={t('newChecklist')}
            onclick={() => create(true)}
          >
            <Icon name="taskList" />
          </button>
        </div>
      {/if}
      {#if heading}
        <div class="heading">
          <h1>{heading}</h1>
          {#if route.view.name === 'label' && notes.labels.includes(route.view.label)}
            <button
              class="icon"
              aria-label={t('editLabels')}
              title={t('editLabels')}
              onclick={() => (editingLabels = true)}
            >
              <Icon name="edit" />
            </button>
          {:else if route.view.name === 'color'}
            <button
              class="icon"
              aria-label={t('nameColor')}
              title={t('nameColor')}
              onclick={() => (namingColor = true)}
            >
              <Icon name="edit" />
            </button>
          {/if}
        </div>
      {/if}
      {#if route.view.name === 'trash'}
        <p class="hint">{t('trashHint', { days: TRASH_DAYS })}</p>
      {/if}
      {#each shown as section (section.title)}
        <section>
          {#if hasTitles}<h2>{t(section.title)}</h2>{/if}
          <div
            class="grid"
            {@attach masonry(notes.twoOnPhone)}
            {@attach canReorder(section) && reorder(movePinned)}
          >
            {#each section.notes as note (note.id)}
              <NoteCard
                narrow={phone.current && notes.twoOnPhone}
                {notes}
                {note}
                {words}
                movable={canReorder(section)}
                onopen={() => open(note.id)}
              />
            {/each}
          </div>
        </section>
      {:else}
        <p class="empty">{t(emptyText)}</p>
      {/each}
    {/if}
  </div>
</main>

{#if canCreate && !menuOpen}
  <button
    class={['primary add', { scrolled }]}
    aria-label={t('takeNote')}
    title={t('takeNote')}
    onclick={() => create()}
  >
    <Icon name="add" />
  </button>
  <button
    class={['add checklist', { scrolled }]}
    aria-label={t('newChecklist')}
    title={t('newChecklist')}
    onclick={() => create(true)}
  >
    <Icon name="taskList" />
  </button>
{/if}

<!-- A new note must not wait for the others, the first typed letters would get lost. -->
{#if route.noteId && (notes.loaded || route.openedHere)}
  <NoteDialog {notes} id={route.noteId} {initialMeta} {checklist} onclose={() => route.close()} />
{/if}

{#if namingColor && route.view.name === 'color'}
  <ColorNameDialog {notes} color={route.view.color} onclose={() => (namingColor = false)} />
{/if}

{#if editingLabels}<LabelsDialog {notes} onclose={() => (editingLabels = false)} />{/if}

{#if !route.noteId}<div class={{ raised: canCreate }}><Notice /></div>{/if}

<style>
  header {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 56px;
    padding: 0 16px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
  }
  .name {
    /* With the padding and the gap as wide as the menu, so the search is above the middle of notes. */
    width: 224px;
    font-size: 18px;
    font-weight: 700;
  }
  .name a {
    color: inherit;
    text-decoration: none;
  }
  .hamburger {
    margin-left: -8px;
  }
  .columns {
    margin-right: -8px;
  }
  /* The same width as in `masonry.ts`, there it is without the padding of the page. */
  @media (min-width: 452px) {
    .columns {
      display: none;
    }
  }
  .status {
    position: absolute;
    right: 16px;
  }
  /* There is no room beside the search, a problem gets its own line. */
  @media (max-width: 1299px) {
    .status {
      top: 100%;
      right: 0;
      left: 0;
      padding: 0 16px;
      background: var(--surface);
    }
  }
  @media (max-width: 899px) {
    .name {
      display: none;
    }
  }
  @media (min-width: 900px) {
    header {
      padding-right: 0;
    }
    .status {
      margin-left: 248px;
      padding-left: 24px;
    }
  }
  aside {
    position: fixed;
    top: 56px;
    bottom: 0;
    left: 0;
    width: 248px;
    border-right: 1px solid var(--border);
    background: var(--surface);
    overflow-y: auto;
  }
  .shade {
    position: fixed;
    inset: 56px 0 0;
    z-index: 3;
    background: rgb(0 0 0 / 45%);
    opacity: 0;
    pointer-events: none;
    touch-action: none;
  }
  .shade.open {
    opacity: 1;
    pointer-events: auto;
  }
  /* On a small screen it waits beside the screen, see `swipe.ts`. */
  @media (max-width: 899px) {
    aside {
      z-index: 4;
      width: min(300px, 85vw);
      transform: translateX(-100%);
      visibility: hidden;
      overscroll-behavior: contain;
      touch-action: pan-y;
    }
    aside.open {
      transform: none;
      visibility: visible;
    }
    aside:global([data-moving]) {
      visibility: visible;
    }
    main {
      touch-action: pan-y pinch-zoom;
    }
  }
  @media (max-width: 899px) and (prefers-reduced-motion: no-preference) {
    aside:not(:global([data-moving])) {
      transition:
        transform 200ms ease-out,
        visibility 200ms;
    }
    .shade:not(:global([data-moving])) {
      transition: opacity 200ms ease-out;
    }
  }
  main {
    padding: 24px 16px 96px;
  }
  .page {
    max-width: 1600px;
    margin: 0 auto;
  }
  @media (min-width: 900px) {
    .hamburger {
      display: none;
    }
    .shade {
      display: none;
    }
    main {
      margin-left: 248px;
      padding-inline: 24px;
    }
  }
  .new {
    display: flex;
    align-items: center;
    max-width: 560px;
    margin: 0 auto 32px;
    padding-right: 6px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    color: var(--text-muted);
  }
  .new .text {
    flex: 1;
    padding: 12px 16px;
    text-align: left;
    cursor: text;
  }
  .new .text:hover {
    background: none;
  }
  .add {
    position: fixed;
    right: 16px;
    bottom: 16px;
    z-index: 2;
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    padding: 0;
  }
  .primary.add:hover {
    background: var(--text);
  }
  .checklist,
  .checklist:hover {
    right: 80px;
    bottom: 20px;
    width: 48px;
    height: 48px;
    border-color: var(--border-strong);
    background: var(--surface);
  }
  /* A wide screen has the field above the notes and needs the buttons only below it. */
  @media (min-width: 900px) {
    .add:not(.scrolled) {
      display: none;
    }
  }
  @media (max-width: 899px) {
    .new {
      display: none;
    }
    .raised {
      --notice-bottom: 84px;
    }
  }
  .heading {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 36px;
    margin-bottom: 16px;
    color: var(--text-muted);
  }
  h1 {
    min-width: 0;
    color: var(--text);
    font-size: 24px;
    overflow-wrap: anywhere;
  }
  .hint {
    margin-bottom: 16px;
    color: var(--text-muted);
  }
  section + section {
    margin-top: 32px;
  }
  section h2 {
    margin-bottom: 10px;
    color: var(--text-muted);
    font-size: 14px;
    font-weight: 600;
  }
  .grid {
    position: relative;
  }
  .grid:global([data-dragging]) {
    cursor: grabbing;
    user-select: none;
  }
  .grid:global([data-dragging]) > :global(*) {
    pointer-events: none;
  }
  .grid > :global([data-dragged]) {
    z-index: 2;
    box-shadow: 0 4px 16px rgb(0 0 0 / 30%);
  }
  .grid > :global([data-dragged] .actions) {
    display: none;
  }
  /* The others make room for it. */
  @media (prefers-reduced-motion: no-preference) {
    .grid:global([data-sliding]) > :global(:not([data-dragged])) {
      transition:
        left 200ms ease-out,
        top 200ms ease-out;
    }
  }
  .empty {
    padding: 48px 0;
    color: var(--text-muted);
    text-align: center;
  }
</style>
