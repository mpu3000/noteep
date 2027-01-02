<script lang="ts">
  import { closeAround } from '../close-around.ts'
  import { pullDown } from '../pull-down.ts'
  import { onMount, untrack } from 'svelte'
  import type { AttachmentRef } from '../../../shared/attachments.ts'
  import { MAX_TITLE_LENGTH, type NoteMeta } from '../../../shared/types.ts'
  import { normalizeTitle } from '../../../shared/normalize.ts'
  import Editor from '../editor/Editor.svelte'
  import { errorText } from '../api.ts'
  import { growFromCard } from '../glide.ts'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import ConflictDialog from './ConflictDialog.svelte'
  import HistoryDialog from './HistoryDialog.svelte'
  import Icon from './Icon.svelte'
  import NoteActions from './NoteActions.svelte'
  import Notice from './Notice.svelte'
  import SaveStatus from './SaveStatus.svelte'

  interface Props {
    notes: NotesStore
    id: string
    /** For a new note only. */
    initialMeta: Partial<NoteMeta> | undefined
    /** A new note starts as a checklist. */
    checklist: boolean
    onclose: () => void
  }
  /** Pixels, a title of two lines is higher. */
  const ONE_LINE = 60
  let { notes, id, initialMeta, checklist, onclose }: Props = $props()

  const note = $derived(notes.get(id))
  const isNew = untrack(() => !note)
  let title = $state(untrack(() => note?.title ?? ''))
  let body = untrack(() => note?.body ?? '')
  let dialog: HTMLDialogElement
  let editor = $state<Editor>()
  let titleHeight = $state(0)
  const longTitle = $derived(titleHeight > ONE_LINE)
  let historyOpen = $state(false)
  let conflictOpen = $state(false)

  $effect(() => {
    // Changed on another device.
    const outside = note?.title
    if (outside !== undefined && normalizeTitle(outside) !== normalizeTitle(untrack(() => title))) {
      title = outside
    }
  })
  $effect(() => {
    if (note) body = note.body
  })

  $effect(() => {
    // Deleted for good on another device.
    if (!isNew && !note) onclose()
  })

  $effect(() => {
    void note?.body
    notes.keepImages(id)
  })

  /** A title is one line, however many of them it takes on the screen. */
  const changeTitle = (event: Event & { currentTarget: HTMLTextAreaElement }) => {
    const field = event.currentTarget
    if (field.value.includes('\n')) {
      const { selectionStart, selectionEnd } = field
      field.value = title = field.value.replaceAll('\n', ' ')
      field.setSelectionRange(selectionStart, selectionEnd)
    }
    change()
  }

  /** Enter and the arrow down from the end go to the text. */
  const leaveTitle = (event: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) => {
    const { selectionStart, value } = event.currentTarget
    const isDown = event.key === 'ArrowDown' && (!longTitle || selectionStart === value.length)
    if (event.isComposing || !(event.key === 'Enter' || isDown)) return
    event.preventDefault()
    editor?.focusStart()
  }

  const editable = $derived(!note?.broken && !note?.trashedAt)
  const change = () => notes.edit(id, { title, body }, initialMeta)

  const removeLabel = (label: string) =>
    notes.update(id, { labels: note!.labels.filter((other) => other !== label) })

  const addImage = async (noteId: string, source: File | AttachmentRef) => {
    try {
      return await notes.addImage(noteId, source)
    } catch (error) {
      if (source instanceof File) session.notify(`${t('uploadFailed')} ${errorText(error)}`)
      return null
    }
  }

  onMount(() => {
    dialog.showModal()
    growFromCard(dialog, id)
    // Reading a note must not open the keyboard on a phone.
    if (!isNew) dialog.focus()
    else if (checklist) editor?.startChecklist()
    else editor?.focus()
    // Runs after the editor has handed over its last change.
    return () => queueMicrotask(() => void notes.save(id))
  })
</script>

{#snippet close()}
  <button class="icon" aria-label={t('close')} title={t('close')} onclick={onclose}>
    <Icon name="close" />
  </button>
{/snippet}

{#snippet banner()}
  {#if note?.conflict && editable}
    <div class="conflict" role="status">
      <Icon name="warning" />
      <span>{t('conflictBanner')}</span>
      <button onclick={() => (conflictOpen = true)}>{t('conflictCompare')}</button>
    </div>
  {/if}
{/snippet}

{#snippet heading()}
  <div class={['heading', { long: longTitle }]} data-text={title} bind:clientHeight={titleHeight}>
    <textarea
      class="title"
      rows="1"
      placeholder={t('titlePlaceholder')}
      aria-label={t('titlePlaceholder')}
      maxlength={MAX_TITLE_LENGTH}
      readonly={!editable}
      bind:value={title}
      oninput={changeTitle}
      onkeydown={leaveTitle}></textarea>
  </div>
{/snippet}

<dialog
  class="window note"
  bind:this={dialog}
  {@attach closeAround(onclose)}
  {@attach pullDown(onclose)}
  tabindex="-1"
  data-color={note?.color ?? initialMeta?.color ?? 'default'}
  aria-label={t('noteDialog')}
  onkeydowncapture={(event) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    onclose()
  }}
  oncancel={(event) => {
    event.preventDefault()
    onclose()
  }}
  onkeydown={(event) => {
    // The editor swallows Escape, so the dialog would not close by itself.
    if (event.key !== 'Escape' || event.isComposing) return
    event.preventDefault()
    onclose()
  }}
>
  <div class="content">
    {#if note?.broken}
      <div class="close">{@render close()}</div>
      {@render heading()}
      <div class="broken">
        <p>{t('brokenNote')}</p>
        <p>{t('brokenFile')}: {note.id}.md</p>
        <pre>{note.body}</pre>
      </div>
    {:else}
      <Editor
        bind:this={editor}
        body={note?.body ?? ''}
        noteId={id}
        {editable}
        {close}
        {banner}
        {heading}
        labels={note?.labels ?? initialMeta?.labels ?? []}
        onremovelabel={note ? removeLabel : undefined}
        onupload={addImage}
        oncopy={addImage}
        sizeOf={(file) => notes.imageSize(file)}
        onlate={(noteId, images) => notes.appendImages(noteId, images)}
        onchange={(value) => {
          body = value
          change()
        }}
      />
    {/if}
    <div class={['bottom', { empty: !note, trashed: note?.trashedAt }]}>
      <div class="status">
        {#if note && !note.broken && !note.trashedAt}
          <button class="history" title={t('history')} onclick={() => (historyOpen = true)}>
            <Icon name="history" />
            <SaveStatus status={notes.status} waiting={notes.waiting} savedAt={note.updated} />
          </button>
        {:else}
          <SaveStatus
            status={notes.status}
            waiting={notes.waiting}
            savedAt={note?.updated}
            trashedAt={note?.trashedAt}
          />
        {/if}
      </div>
      {#if note && !note.broken}<NoteActions {notes} list={[note]} onmoved={onclose} />{/if}
    </div>
  </div>
  <Notice />
</dialog>

{#if historyOpen && note}
  <HistoryDialog {notes} {note} onclose={() => (historyOpen = false)} />
{/if}
{#if conflictOpen && note?.conflict}
  <ConflictDialog {notes} {note} onclose={() => (conflictOpen = false)} />
{/if}

<style>
  dialog {
    --width: 640px;
  }
  dialog:focus {
    outline: 0;
  }
  .content {
    display: flex;
    flex-direction: column;
    max-height: inherit;
  }
  .close {
    align-self: flex-end;
    padding: 6px 8px 0;
  }
  .bottom {
    /* A finger on it must not move the page above a keyboard. */
    touch-action: pinch-zoom;
    display: flex;
    flex: none;
    align-items: center;
    padding: 6px 8px 6px 20px;
    border-top: 1px solid var(--border);
  }
  /* A new note has no actions yet. The window must not jump when they appear. */
  .empty {
    border-color: transparent;
  }
  .bottom::before {
    height: 38px;
    content: '';
  }
  /* Above a keyboard there is little space, so while writing all of it is for the text. */
  :global([data-keyboard])
    .content:has(:global(.ProseMirror:focus), .title:focus)
    :is(.bottom, :global(.labels)) {
    display: none;
  }
  .status {
    flex: 1;
    line-height: 1.2;
  }
  /* The actions are in words there. Where they do not fit, they get a line of their own. */
  .trashed {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .trashed .status {
    flex-basis: 90px;
  }
  .history {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    margin-left: -8px;
    padding: 0 8px;
    color: var(--text-muted);
    line-height: 1.2;
    text-align: left;
  }
  .conflict {
    display: flex;
    flex: none;
    align-items: center;
    gap: 10px;
    padding: 6px 8px 6px 20px;
    background: var(--warning);
  }
  .conflict span {
    flex: 1;
    font-weight: 600;
  }
  .conflict button {
    border-color: var(--border-strong);
  }
  .heading {
    display: grid;
    flex: none;
    padding: 12px 20px 4px;
    /* The text scrolls under it. */
    position: sticky;
    top: 0;
    z-index: 2;
    background: var(--surface);
    font-size: 20px;
    font-weight: 700;
  }
  /* The same text under the field makes it as high as needed. */
  .heading::after {
    visibility: hidden;
    content: attr(data-text) ' ';
  }
  .heading::after,
  .title {
    grid-area: 1 / 1;
    min-width: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .title {
    padding: 0;
    border: 0;
    outline: 0;
    overflow: hidden;
    background: none;
    color: inherit;
    font: inherit;
    resize: none;
  }
  /* Safari on a phone can have its own space of 3px in the field, so its lines are shorter. */
  @supports (-webkit-touch-callout: none) {
    .heading::after {
      padding: 0 3px;
    }
  }
  /* It would cover too much of the text. */
  .long {
    position: static;
  }
  .title::placeholder {
    color: var(--placeholder);
    opacity: 1;
  }
  .broken {
    display: grid;
    gap: 12px;
    padding: 4px 20px 20px;
    overflow: auto;
  }
  .broken p {
    color: var(--danger);
  }
  pre {
    padding: 12px;
    border: 1px solid var(--border);
    font: inherit;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  @media (pointer: coarse) {
    .bottom::before {
      height: 44px;
    }
    .history {
      min-height: 44px;
    }
    /* A small screen is needed for the text. */
    .heading {
      position: static;
      padding: 18px 20px 0;
      font-size: 19px;
    }
  }
  @media (max-width: 640px) {
    dialog {
      /* Above the bar with actions. */
      --notice-bottom: calc(60px + var(--bottom));
    }
    .content {
      height: 100%;
    }
    .bottom {
      padding: 4px 10px var(--bottom) 20px;
    }
  }
</style>
