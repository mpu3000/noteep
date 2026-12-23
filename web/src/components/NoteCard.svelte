<script lang="ts">
  import type { Note } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import Icon from './Icon.svelte'
  import NoteBody from './NoteBody.svelte'

  let { note, onopen, ondelete }: { note: Note; onopen: () => void; ondelete: () => void } =
    $props()

  const MAX_LINES = 20
  const MAX_LENGTH = 800

  const preview = $derived.by(() => {
    const text = note.body.split('\n').slice(0, MAX_LINES).join('\n')
    if (text.length <= MAX_LENGTH) return text
    // Cut between words, so that a link is not split into halves.
    return text.slice(0, MAX_LENGTH).replace(/\s\S*$/, '')
  })
  const name = $derived(note.title || note.body.slice(0, 60) || t('emptyNote'))
</script>

<article>
  <button class="open" aria-label={t('openNote', { title: name })} onclick={onopen}></button>
  {#if note.title}<h2>{note.title}</h2>{/if}
  {#if note.broken}
    <p class="warning"><Icon name="warning" /> {t('brokenNote')}</p>
    <p class="file">{note.id}.md</p>
  {:else if note.body}
    <div class="body">
      <NoteBody body={preview} />
      {#if preview.length < note.body.length}<p>…</p>{/if}
    </div>
  {:else if !note.title}
    <p class="empty">{t('emptyNote')}</p>
  {/if}
  {#if !note.broken}
    <div class="actions">
      <button class="icon" aria-label={t('deleteNote')} title={t('deleteNote')} onclick={ondelete}>
        <Icon name="trash" />
      </button>
    </div>
  {/if}
</article>

<style>
  article {
    position: relative;
    padding: 14px 16px 4px;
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
  h2 {
    margin-bottom: 8px;
    font-size: 16px;
    line-height: 1.35;
  }
  .body {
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
    margin-bottom: 8px;
    color: var(--danger);
    font-size: 14px;
  }
  .actions {
    position: relative;
    display: flex;
    width: fit-content;
    margin: 4px 0 0 -8px;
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
