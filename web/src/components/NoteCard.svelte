<script lang="ts">
  import { attachmentUrl, findAttachments } from '../../../shared/attachments.ts'
  import type { Note } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import { parseMarkdown } from '../editor/markdown.ts'
  import { taskItems } from '../editor/tasks.ts'
  import { previewStart, splitByMatches } from '../search.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Highlight from './Highlight.svelte'
  import Icon from './Icon.svelte'
  import Labels from './Labels.svelte'
  import NoteActions from './NoteActions.svelte'
  import NoteBody from './NoteBody.svelte'

  interface Props {
    notes: NotesStore
    note: Note
    /** Words of the search, highlighted on the card. */
    words: string[]
    onopen: () => void
  }
  let { notes, note, words, onopen }: Props = $props()

  const MAX_LINES = 20
  const MAX_LENGTH = 800

  const image = $derived(note.broken ? undefined : findAttachments(note.body)[0])
  /** File whose thumbnail is missing or narrower than the card, the full image is shown instead. */
  let withoutThumbnail = $state('')
  const text = $derived(note.body.replace(/^[ \t]*!\[[^\]\n]*\]\([^)\n]*\)[ \t]*(\n+|$)/gm, ''))
  const cut = (from: number) => {
    const start = text.slice(from).split('\n').slice(0, MAX_LINES).join('\n')
    if (start.length <= MAX_LENGTH) return start
    // Cut between words, so that a link is not split into halves.
    return start.slice(0, MAX_LENGTH).replace(/\s\S*$/, '')
  }
  /** A long note is shown from the place where something was found. */
  const start = $derived(previewStart(note.title, text, cut(0), words))
  const preview = $derived(cut(start))
  const skippedTasks = $derived(start && taskItems(parseMarkdown(text.slice(0, start))).length)
  const name = $derived(note.title || text.slice(0, 60) || t(image ? 'image' : 'emptyNote'))
</script>

<article data-color={note.color}>
  <button class="open" aria-label={t('openNote', { title: name })} onclick={onopen}></button>
  {#if image}
    <img
      src={attachmentUrl(image, withoutThumbnail !== image.file)}
      alt=""
      loading="lazy"
      onerror={() => (withoutThumbnail = image.file)}
      onload={(event) => {
        const { naturalWidth, clientWidth } = event.currentTarget as HTMLImageElement
        if (naturalWidth < clientWidth) withoutThumbnail = image.file
      }}
    />
  {/if}
  <div class="content">
    {#if note.title}<h2><Highlight parts={splitByMatches([note.title], words)[0]!} /></h2>{/if}
    {#if note.broken}
      <p class="warning"><Icon name="warning" /> {t('brokenNote')}</p>
      <p class="file">{note.id}.md</p>
    {:else if text}
      <div class="body">
        {#if start > 0}<p>…</p>{/if}
        <NoteBody
          body={preview}
          {words}
          ontoggle={note.trashedAt
            ? undefined
            : (index, text) => notes.toggleTask(note.id, skippedTasks + index, text)}
        />
        {#if start + preview.length < text.length}<p>…</p>{/if}
      </div>
    {:else if !note.title && !image}
      <p class="empty">{t('emptyNote')}</p>
    {/if}
    <Labels labels={note.labels} links={!note.trashedAt} />
  </div>
  {#if !note.broken}<div class="actions"><NoteActions {notes} {note} /></div>{/if}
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
    /* A screenshot of a phone fits whole. Much longer images show their top, the middle can be blank. */
    max-height: 900px;
    border-bottom: 1px solid var(--border);
    border-radius: calc(var(--radius) - 1px) calc(var(--radius) - 1px) 0 0;
    object-fit: cover;
    object-position: top;
  }
  .content {
    display: grid;
    gap: 8px;
    padding: 14px 16px;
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
  .body :global(input:enabled) {
    position: relative;
    cursor: pointer;
  }
  /* The box is small, the place to hit is not. */
  .body :global(input:enabled::before) {
    position: absolute;
    inset: -4px -8px;
    content: '';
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
  /* On a touch screen the buttons are only in the open note. */
  .actions {
    display: none;
  }
  @media (max-width: 599px) {
    /* One card must not fill the whole screen. */
    img {
      max-height: 60svh;
    }
    .content {
      padding: 12px;
    }
  }
  /* With a mouse they hang below the card, so they take no space until they are needed. */
  @media (hover: hover) {
    .actions {
      display: block;
      position: absolute;
      top: 100%;
      right: -1px;
      left: -1px;
      padding: 0 8px 4px;
      border: 1px solid var(--border-strong);
      border-top: 0;
      border-radius: 0 0 var(--radius) var(--radius);
      background: var(--surface);
      opacity: 0;
      pointer-events: none;
    }
    article:is(:hover, :focus-within, :has(:global(:popover-open))) {
      z-index: 1;
      border-color: var(--border-strong);
      border-bottom-color: transparent;
      border-radius: var(--radius) var(--radius) 0 0;
    }
    article:is(:hover, :focus-within, :has(:global(:popover-open))) .actions {
      opacity: 1;
      pointer-events: auto;
    }
  }
</style>
