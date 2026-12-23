<script lang="ts">
  import { attachmentUrl, findAttachments } from '../../../shared/attachments.ts'
  import type { Note } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon from './Icon.svelte'
  import Labels from './Labels.svelte'
  import NoteActions from './NoteActions.svelte'
  import NoteBody from './NoteBody.svelte'

  let { notes, note, onopen }: { notes: NotesStore; note: Note; onopen: () => void } = $props()

  const MAX_LINES = 20
  const MAX_LENGTH = 800

  const image = $derived(note.broken ? undefined : findAttachments(note.body)[0])
  const text = $derived(note.body.replace(/^[ \t]*!\[[^\]\n]*\]\([^)\n]*\)[ \t]*(\n+|$)/gm, ''))
  const preview = $derived.by(() => {
    const start = text.split('\n').slice(0, MAX_LINES).join('\n')
    if (start.length <= MAX_LENGTH) return start
    // Cut between words, so that a link is not split into halves.
    return start.slice(0, MAX_LENGTH).replace(/\s\S*$/, '')
  })
  const name = $derived(note.title || text.slice(0, 60) || t(image ? 'image' : 'emptyNote'))
</script>

<article data-color={note.color}>
  <button class="open" aria-label={t('openNote', { title: name })} onclick={onopen}></button>
  {#if image}<img src={attachmentUrl(image, true)} alt="" loading="lazy" />{/if}
  <div class="content">
    {#if note.title}<h2>{note.title}</h2>{/if}
    {#if note.broken}
      <p class="warning"><Icon name="warning" /> {t('brokenNote')}</p>
      <p class="file">{note.id}.md</p>
    {:else if text}
      <div class="body">
        <NoteBody body={preview} />
        {#if preview.length < text.length}<p>…</p>{/if}
      </div>
    {:else if !note.title && !image}
      <p class="empty">{t('emptyNote')}</p>
    {/if}
    <Labels labels={note.labels} />
    {#if !note.broken}<div class="actions"><NoteActions {notes} {note} /></div>{/if}
  </div>
</article>

<style>
  article {
    position: relative;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    overflow-wrap: anywhere;
  }
  article:hover {
    border-color: var(--border-strong);
  }
  /* Covers the whole card. Links and actions are above it. */
  .open {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: none;
  }
  img {
    display: block;
    width: 100%;
    max-height: 280px;
    border-radius: calc(var(--radius) - 1px) calc(var(--radius) - 1px) 0 0;
    object-fit: cover;
  }
  .content {
    display: grid;
    gap: 8px;
    padding: 14px 16px 4px;
  }
  h2 {
    font-size: 16px;
    line-height: 1.35;
  }
  .body {
    min-width: 0;
    font-size: 14px;
  }
  .body :global(a) {
    position: relative;
  }
  .empty,
  .file {
    color: var(--text-muted);
    font-size: 14px;
  }
  .warning {
    display: flex;
    gap: 8px;
    color: var(--danger);
    font-size: 14px;
  }
  .actions {
    position: relative;
    width: fit-content;
    margin: 2px 0 0 -8px;
  }
  @media (hover: hover) {
    .actions {
      opacity: 0;
    }
    article:hover .actions,
    article:focus-within .actions {
      opacity: 1;
    }
  }
</style>
