<script lang="ts">
  import { MediaQuery, SvelteSet } from 'svelte/reactivity'
  import { onMount, tick, untrack } from 'svelte'
  import { newId } from '../../../shared/ids.ts'
  import type { Note, NoteMeta } from '../../../shared/types.ts'
  import { errorText } from '../api.ts'
  import { confirmation } from '../confirm.svelte.ts'
  import { session } from '../session.svelte.ts'
  import Icon, { type IconName } from '../components/Icon.svelte'
  import Menu from '../components/Menu.svelte'
  import NoteActions from '../components/NoteActions.svelte'
  import NoteCard from '../components/NoteCard.svelte'
  import NoteDialog from '../components/NoteDialog.svelte'
  import Notice from '../components/Notice.svelte'
  import SaveStatus from '../components/SaveStatus.svelte'
  import ShortcutsDialog from '../components/ShortcutsDialog.svelte'
  import SearchField from '../components/SearchField.svelte'
  import ViewTitle from '../components/ViewTitle.svelte'
  import { t, type TextKey } from '../i18n.ts'
  import { masonry } from '../masonry.ts'
  import { estimateHeight } from '../preview.ts'
  import { reorder } from '../reorder.ts'
  import { hrefTo, route, type View } from '../route.svelte.ts'
  import { search, searchWords } from '../search.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import { swipeCards, swipeMenu, type SwipedCard } from '../swipe.ts'
  import { watchCards } from '../glide.ts'
  import { longPress } from '../long-press.ts'
  import { moveNotes, type Move } from '../move-notes.ts'
  import Settings from './Settings.svelte'

  let { notes }: { notes: NotesStore } = $props()

  /** Only for small screens, on a wide one the menu is always there. */
  let menuOpen = $state(false)
  let shortcutsOpen = $state(false)
  const twoOnPhone = $derived(notes.preferences.twoOnPhone)
  const phone = new MediaQuery('max-width: 451px')
  let page: HTMLElement
  let menu: HTMLElement
  let shade: HTMLElement
  let scrollY = $state(0)
  let width = $state(0)
  /** The field for a new note is out of sight. */
  const scrolled = $derived(scrollY > 80)
  /** From 0 to 1, how much the bar stands out from the notes that are going under it. */
  const lift = $derived(menuOpen ? 0 : Math.min(1, Math.max(0, scrollY / 40)))
  let query = $state('')
  const words = $derived(searchWords(query))
  const isSearching = $derived(query.trim() !== '')

  interface Section {
    title: TextKey
    notes: Note[]
  }

  const split = (list: Note[]): Section[] => {
    const found = new Set(list)
    return [
      { title: 'pinned', notes: notes.pinned.filter((note) => found.has(note)) },
      { title: 'others', notes: list.filter((note) => !note.pinned && !note.archived) },
    ]
  }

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

  /** The view and the search in it. */
  const place = $derived(`${hrefTo(route.view)} ${query}`)
  let last: { place: string; sections: Section[] } | null = null
  /** Stands still while a note is open, so nothing moves in the background during editing. */
  const shown = $derived.by(() => {
    if (route.noteId && last?.place === place) return last.sections
    const visible = sections.filter((section) => section.notes.length > 0)
    if (notes.loaded) last = { place, sections: visible }
    return visible
  })

  /** Cards are added while the page is scrolled. A phone would need seconds to draw hundreds. */
  const BATCH = 30
  let grown = $state.raw({ place: '', count: BATCH })
  const count = $derived(grown.place === place ? grown.count : BATCH)
  const drawMore = () => (grown = { place, count: count + BATCH })
  const drawn = $derived.by(() => {
    let left = count
    return shown
      .map(({ title, notes }): Section => {
        // Those that can be moved have to be there all.
        const drawn = title === 'pinned' ? notes : notes.slice(0, Math.max(0, left))
        left -= notes.length
        return { title, notes: drawn }
      })
      .filter(({ notes }) => notes.length > 0)
  })
  const isDrawn = $derived(count >= shown.reduce((sum, { notes }) => sum + notes.length, 0))

  /**
   * Space for the cards that are not drawn yet, so the page has its whole length from the start. The
   * drawn ones say how far the estimate is from the truth.
   */
  let space = $state<HTMLElement>()
  const reserve = () =>
    untrack(() => {
      const card = page?.querySelector('article')
      if (!space || !card) return
      const size = {
        width: card.offsetWidth,
        narrow: phone.current && twoOnPhone,
        maxImage: innerWidth < 600 ? innerHeight * 0.6 : 900,
        sizeOf: (file: string) => notes.imageSize(file),
      }
      const sum = (sections: Section[]) =>
        sections
          .flatMap(({ notes }) => notes)
          .reduce((total, note) => total + estimateHeight(note, size), 0)
      const grids = [...page.querySelectorAll<HTMLElement>('.grid')]
      const height = grids.reduce((total, { offsetHeight }) => total + offsetHeight, 0)
      space.style.height = `${height * (sum(shown) / sum(drawn) - 1)}px`
    })

  /** Starts well before the end is seen. */
  const nearEnd = (end: HTMLElement) => {
    // Again after every batch, because the end can stay near.
    void drawn
    // After the new cards get their places.
    queueMicrotask(reserve)
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry!.isIntersecting) drawMore()
      },
      { rootMargin: '2500px' },
    )
    observer.observe(end)
    return () => observer.disconnect()
  }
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
  const empty = $derived.by((): { icon: IconName; text: string } => {
    if (isSearching) return { icon: 'search', text: t('emptySearch') }
    const { view } = route
    if (view.name === 'conflicts') return { icon: 'check', text: t('emptyConflicts') }
    if (view.name === 'archive') return { icon: 'archive', text: t('emptyArchive') }
    if (view.name === 'trash') return { icon: 'trash', text: t('emptyTrash') }
    if (view.name === 'label') return { icon: notes.labelIcon(view.label), text: t('emptyLabel') }
    if (view.name === 'color') return { icon: 'color', text: t('emptyColor') }
    return { icon: 'notes', text: t('emptyNotes') }
  })

  const emptyTrash = async () => {
    const trashed = notes.all.filter((note) => note.trashedAt)
    const question = t('emptyTheTrashConfirm', { count: String(trashed.length) })
    if (!(await confirmation.ask(question, t('emptyTheTrash'), true))) return
    try {
      for (const { id } of trashed) await notes.deleteForever(id)
      // An older offer to undo would not work any more.
      session.notify(t('noticeTrashEmptied'))
    } catch (error) {
      session.notify(`${t('emptyTheTrashFailed')} ${errorText(error)}`)
    }
  }

  const inSettings = $derived(route.view.name === 'settings')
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

  const selected = new SvelteSet<string>()
  /** In the order in which they are shown. Some may have been moved elsewhere meanwhile. */
  const chosen = $derived(
    shown.flatMap((section) => section.notes).filter((note) => selected.has(note.id)),
  )
  const selecting = $derived(chosen.length > 0)
  /** Where a range selected with Shift starts. */
  let lastSelected = ''
  const select = (id: string, on: boolean) => {
    if (on) selected.add(id)
    else selected.delete(id)
    lastSelected = id
  }
  const selectBy = (event: MouseEvent, id: string) => {
    const ids = shown.flatMap((section) => section.notes).map((note) => note.id)
    const [from, to] = [ids.indexOf(lastSelected), ids.indexOf(id)].toSorted((a, b) => a - b)
    if (!event.shiftKey || !selecting || from! < 0) return select(id, !selected.has(id))
    for (const between of ids.slice(from, to! + 1)) {
      if (!notes.get(between)?.broken) selected.add(between)
    }
  }
  $effect(() => {
    void place
    void route.noteId
    selected.clear()
  })
  $effect(() => (selecting ? route.layer(() => selected.clear()) : undefined))

  let swiped = $state.raw<SwipedCard | null>(null)
  const swipeOf = (id: string): Move => {
    if (notes.preferences.swipeDeletes) return 'delete'
    return notes.get(id)?.archived ? 'unarchive' : 'archive'
  }
  const swipeMove = $derived(swiped && swipeOf(swiped.id))
  const swiping = {
    canSwipe: (id: string) => {
      const note = notes.get(id)
      return !!note && !note.trashedAt && !note.broken && !selecting && !menuOpen && !route.noteId
    },
    onchange: (card: SwipedCard | null) => (swiped = card),
    ondone: (id: string) => moveNotes(notes, [notes.get(id)!], swipeOf(id)),
  }

  let previous = { place: '', order: '', noteId: null as string | null }
  // Runs before the page changes, so that the cards can glide from where they are now.
  $effect.pre(() => {
    const now = {
      place,
      order: shown.map(({ title, notes }) => `${title} ${notes.map(({ id }) => id)}`).join(),
      noteId: route.noteId,
    }
    untrack(() => {
      const { order, noteId } = previous
      const isElsewhere = previous.place !== now.place
      previous = now
      const closed = now.noteId ? null : noteId
      if (isElsewhere || (order === now.order && !closed) || !page) return
      const glide = watchCards(page, closed)
      if (glide) void tick().then(glide)
    })
  })

  const onclick = (event: MouseEvent, note: Note) => {
    const wantsMore = selecting || event.ctrlKey || event.metaKey
    if (wantsMore && !note.broken) selectBy(event, note.id)
    else if (!selecting) open(note.id)
  }

  const open = (id: string) => {
    // The list must not change under the cursor later.
    notes.settleTasks(id)
    // It would cover the text.
    session.hideNotice()
    route.open(id)
  }

  $effect(() => {
    void place
    void route.noteId
    notes.releasePlaces()
  })

  /** The new note starts as a checklist. */
  let checklist = $state(false)
  const create = (asChecklist = false) => {
    checklist = asChecklist
    // A new note would not be among the results.
    query = ''
    session.hideNotice()
    route.open(newId())
  }

  const choose = (view: View) => {
    menuOpen = false
    // Other places can be combined with the search.
    if (['notes', 'settings'].includes(view.name)) query = ''
  }

  const startSearch = () => {
    if (inSettings) route.go({ name: 'notes' })
    scrollTo(0, 0)
  }

  $effect(() => (menuOpen ? route.layer(() => (menuOpen = false)) : undefined))

  const restoreScroll = async () => {
    const isShort = () =>
      space && space.getBoundingClientRect().top + scrollY < route.scroll + innerHeight
    while (!isDrawn && isShort()) {
      drawMore()
      await tick()
    }
    scrollTo(0, route.scroll)
  }

  // The cards are in their places before this runs.
  $effect(() => {
    void hrefTo(route.view)
    if (notes.loaded) void untrack(restoreScroll)
  })

  const onkeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      menuOpen = false
      if (!document.querySelector('dialog[open]')) selected.clear()
    }
    const target = event.target as HTMLElement
    if (event.altKey || event.repeat) return
    if (target.closest('input:not([type="checkbox"]), select, textarea, [contenteditable]')) return
    if (event.ctrlKey || event.metaKey) {
      if (event.key === 'z' && session.runNoticeAction()) event.preventDefault()
      return
    }
    if (route.noteId || menuOpen || target.closest('dialog, [popover]')) return
    if (event.key === '?') shortcutsOpen = true
    else if (event.key === 'c' && canCreate) create()
    else return
    event.preventDefault()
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

<header style:--lift={lift}>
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
  {#if !inSettings && notes.loaded}
    <button
      class="icon columns"
      aria-label={t(twoOnPhone ? 'oneColumn' : 'twoColumns')}
      title={t(twoOnPhone ? 'oneColumn' : 'twoColumns')}
      onclick={() => notes.setPreferences({ twoOnPhone: !twoOnPhone })}
    >
      <Icon name={twoOnPhone ? 'oneColumn' : 'twoColumns'} />
    </button>
  {/if}
  <div class="status"><SaveStatus status={notes.status} waiting={notes.waiting} /></div>
  {#if selecting}
    <div class="selection" role="toolbar" aria-label={t('selected', { count: chosen.length })}>
      <button
        class="icon"
        aria-label={t('selectNone')}
        title={t('selectNone')}
        onclick={() => selected.clear()}
      >
        <Icon name="close" />
      </button>
      <!-- Next to six buttons there is no room for more. -->
      <p role="status">
        {phone.current ? chosen.length : t('selected', { count: chosen.length })}
      </p>
      <NoteActions {notes} list={chosen} onmoved={() => selected.clear()} />
    </div>
  {/if}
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
  <div
    class="page"
    bind:this={page}
    bind:clientWidth={width}
    {@attach swipeCards(swiping)}
    {@attach longPress(select)}
  >
    {#if swiped && swipeMove}
      <!-- Lies under the card that is being pulled away. -->
      <div
        class={['under', swipeMove, { far: swiped.isFar }]}
        style:top="{swiped.box.top}px"
        style:left="{swiped.box.left}px"
        style:width="{swiped.box.width}px"
        style:height="{swiped.box.height}px"
      >
        <Icon name={swipeMove === 'delete' ? 'trash' : swipeMove} />
      </div>
    {/if}
    {#if route.view.name === 'settings'}
      <Settings {notes} part={route.view.part} />
    {:else}
      {#if canCreate && !isSearching}
        <div class="new">
          <button class="text" onclick={() => create()}><Icon name="add" />{t('takeNote')}</button>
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
      {#if route.view.name === 'label' || route.view.name === 'color'}
        <ViewTitle {notes} view={route.view} />
      {:else if heading}
        <div class="heading">
          <h1>{heading}</h1>
          {#if route.view.name === 'trash' && notes.all.some((note) => note.trashedAt)}
            <button onclick={emptyTrash}>{t('emptyTheTrash')}</button>
          {/if}
        </div>
      {/if}
      {#each drawn as section (section.title)}
        <section>
          {#if hasTitles}<h2>{t(section.title)}</h2>{/if}
          <div
            class="grid"
            {@attach masonry(twoOnPhone, width, reserve)}
            {@attach canReorder(section) && reorder(movePinned, () => !selecting)}
          >
            {#each section.notes as note (note.id)}
              <NoteCard
                narrow={phone.current && twoOnPhone}
                {notes}
                {note}
                {words}
                movable={canReorder(section)}
                onopen={(event) => onclick(event, note)}
                onselect={note.broken ? undefined : (event) => selectBy(event, note.id)}
                selected={selected.has(note.id)}
                {selecting}
              />
            {/each}
          </div>
        </section>
      {:else}
        {#if notes.loaded}
          <div class="empty">
            <Icon name={empty.icon} />
            <p>{empty.text}</p>
            {#if notes.all.length === 0 && !isSearching && route.view.name === 'notes'}
              <a href={hrefTo({ name: 'settings', part: 'data' })}>{t('importTitle')}</a>
            {/if}
          </div>
        {:else}
          <p class="empty late">{t('loading')}</p>
        {/if}
      {/each}
      {#if !isDrawn}
        <div bind:this={space} {@attach nearEnd}></div>
      {/if}
    {/if}
  </div>
</main>

{#if canCreate && !menuOpen && !selecting}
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

{#if shortcutsOpen}<ShortcutsDialog onclose={() => (shortcutsOpen = false)} />{/if}

{#if !route.noteId}<div class={{ raised: canCreate }}><Notice /></div>{/if}

<style>
  header {
    /* As firmly in its place as the menu. A page pulled over its end would take a sticky one along. */
    position: fixed;
    top: 0;
    right: 0;
    left: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 8px;
    height: var(--header);
    padding: env(safe-area-inset-top) calc(16px + env(safe-area-inset-right)) 0
      calc(16px + env(safe-area-inset-left));
    background: var(--background);
  }
  /* A shadow would not be seen on black, so notes get lost in the color of the bar there. */
  header::after {
    position: absolute;
    inset: 100% 0 auto;
    height: 28px;
    background:
      linear-gradient(
          light-dark(rgb(0 0 0 / 13%), transparent),
          light-dark(rgb(0 0 0 / 4%), transparent) 45%,
          transparent
        )
        0 0 / 100% 12px no-repeat,
      linear-gradient(light-dark(transparent, var(--background)), transparent) no-repeat;
    opacity: var(--lift);
    pointer-events: none;
    content: '';
  }
  .selection {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: env(safe-area-inset-top) calc(8px + env(safe-area-inset-right)) 0
      calc(8px + env(safe-area-inset-left));
    background: var(--background);
  }
  .selection p {
    flex: 1;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .under {
    position: fixed;
    display: grid;
    align-items: center;
    justify-items: end;
    padding-right: 16px;
    border-radius: var(--radius);
    background: var(--pressed);
    color: var(--text-muted);
  }
  .under.far {
    background: var(--accent);
    color: var(--on-accent);
  }
  .under.delete.far {
    background: var(--danger);
    color: var(--page);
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
      /* Right under the search, so that it does not look like a part of the heading below. */
      top: calc(100% - 6px);
      right: 0;
      left: 0;
      padding: 0 16px;
      line-height: 1.2;
      background: var(--background);
    }
  }
  @media (max-width: 899px) {
    .name {
      display: none;
    }
  }
  @media (min-width: 900px) {
    header {
      padding-right: env(safe-area-inset-right);
    }
    /* The menu does not go under the bar. */
    header::after {
      background-position:
        0 0,
        calc(248px + env(safe-area-inset-left)) 0;
    }
    .status {
      margin-left: 248px;
      padding-left: 24px;
    }
  }
  aside {
    position: fixed;
    top: var(--header);
    bottom: 0;
    left: 0;
    box-sizing: content-box;
    width: 248px;
    padding-left: env(safe-area-inset-left);
    background: var(--background);
    overflow-y: auto;
  }
  .shade {
    position: fixed;
    inset: var(--header) 0 0;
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
    padding: calc(var(--header) + 24px) 16px calc(96px + env(safe-area-inset-bottom));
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
    height: 44px;
    margin: 0 auto 28px;
    padding-right: 3px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--page);
    box-shadow: var(--card-shadow);
    font-weight: 500;
  }
  .new .text :global(svg) {
    color: var(--accent);
  }
  .new .text {
    display: flex;
    flex: 1;
    align-items: center;
    align-self: stretch;
    /* The icon and the text are right under those in the search. */
    gap: 10px;
    min-height: 0;
    padding: 0 10px;
    text-align: left;
    cursor: text;
  }
  .new .text:hover {
    background: none;
  }
  .add {
    position: fixed;
    right: calc(16px + env(safe-area-inset-right));
    bottom: calc(8px + var(--bottom));
    z-index: 2;
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    padding: 0;
  }
  .primary.add:hover {
    background: var(--accent);
  }
  .checklist,
  .checklist:hover {
    right: calc(80px + env(safe-area-inset-right));
    bottom: calc(12px + var(--bottom));
    width: 48px;
    height: 48px;
    border-color: var(--border-strong);
    background: var(--surface);
  }
  /* A wide screen has the field above the notes and needs the buttons only below it. */
  @media (min-width: 900px) {
    .add:not(.scrolled) {
      visibility: hidden;
      opacity: 0;
      transform: translateY(12px) scale(0.9);
    }
  }
  @media (min-width: 900px) and (prefers-reduced-motion: no-preference) {
    /* Hidden only at the end, so that they are seen leaving too. */
    .add {
      transition:
        background-color 120ms,
        scale 120ms,
        opacity 160ms ease-out,
        transform 160ms ease-out,
        visibility 160ms;
    }
  }
  @media (max-width: 899px) {
    .new {
      display: none;
    }
    .raised {
      --notice-bottom: calc(76px + var(--bottom));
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
  .heading button {
    margin-left: 16px;
    border-color: var(--border-strong);
    color: var(--text);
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
  .grid > :global([data-swiped]) {
    z-index: 2;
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
    display: grid;
    justify-items: center;
    gap: 16px;
    padding-top: 12vh;
    color: var(--text-muted);
    text-align: center;
  }
  .empty :global(svg) {
    width: 72px;
    height: 72px;
    opacity: 0.5;
  }
  .empty :global(svg path) {
    stroke-width: 1.2;
  }
</style>
