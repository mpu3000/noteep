<script lang="ts">
  import { newId } from '../../../shared/ids.ts'
  import type { Note } from '../../../shared/types.ts'
  import { errorText } from '../api.ts'
  import NoteCard from '../components/NoteCard.svelte'
  import NoteDialog from '../components/NoteDialog.svelte'
  import Notice from '../components/Notice.svelte'
  import SaveStatus from '../components/SaveStatus.svelte'
  import { t } from '../i18n.ts'
  import { masonry } from '../masonry.ts'
  import { route } from '../route.svelte.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'

  let { notes }: { notes: NotesStore } = $props()

  let lastList: Note[] | null = null
  /** Stands still while a note is open, so nothing moves in the background during editing. */
  const list = $derived.by(() => {
    if (route.noteId && lastList) return lastList
    if (notes.loaded) lastList = notes.list
    return notes.list
  })

  const create = () => route.open(newId())

  const remove = async (id: string) => {
    try {
      await notes.remove(id)
      if (route.noteId === id) route.close()
    } catch (error) {
      session.notify(`${t('deleteFailed')} ${errorText(error)}`)
    }
  }

  const onkeydown = (event: KeyboardEvent) => {
    if (event.key !== 'c' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
    const target = event.target as HTMLElement
    if (route.noteId || target.closest('input, textarea, [contenteditable]')) return
    event.preventDefault()
    create()
  }
</script>

<svelte:window {onkeydown} />

<header>
  <span class="name">noteep</span>
  <SaveStatus status={notes.status} />
  <button onclick={() => session.signOut()}>{t('logout')}</button>
</header>

<main>
  <button class="new" onclick={create}>{t('takeNote')}</button>
  {#if list.length > 0}
    <div class="grid" {@attach masonry}>
      {#each list as note (note.id)}
        <NoteCard {note} onopen={() => route.open(note.id)} ondelete={() => remove(note.id)} />
      {/each}
    </div>
  {:else}
    <p class="empty">{t(notes.loaded ? 'emptyList' : 'loading')}</p>
  {/if}
</main>

<!-- A new note must not wait for the others, the first typed letters would get lost. -->
{#if route.noteId && (notes.loaded || route.openedHere)}
  <NoteDialog {notes} id={route.noteId} onclose={() => route.close()} ondelete={remove} />
{/if}

{#if !route.noteId}<Notice />{/if}

<style>
  header {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
  }
  .name {
    margin-right: auto;
    font-size: 18px;
    font-weight: 700;
  }
  main {
    max-width: 1600px;
    margin: 0 auto;
    padding: 24px 16px 64px;
  }
  .new {
    display: block;
    width: 100%;
    max-width: 560px;
    margin: 0 auto 32px;
    padding: 12px 16px;
    border: 1px solid var(--border-strong);
    background: var(--surface);
    color: var(--text-muted);
    text-align: left;
    cursor: text;
  }
  .grid {
    position: relative;
  }
  .empty {
    padding: 48px 0;
    color: var(--text-muted);
    text-align: center;
  }
</style>
