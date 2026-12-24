<script lang="ts">
  import { onMount } from 'svelte'
  import type { Note, Resolution, Version } from '../../../shared/types.ts'
  import { api, ApiError, errorText } from '../api.ts'
  import { diffNotes } from '../diff.ts'
  import { formatDayTime, t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon from './Icon.svelte'
  import NoteBody from './NoteBody.svelte'

  let { notes, note, onclose }: { notes: NotesStore; note: Note; onclose: () => void } = $props()

  let dialog: HTMLDialogElement
  let other = $state.raw<Version | null>(null)
  /** The file with the other version is not there any more, so there is nothing to choose from. */
  let missing = $state(false)
  let busy = $state(true)
  let error = $state('')

  const readable = $derived(other && !other.broken)
  const lines = $derived(other && !other.broken ? diffNotes(note, other) : [])
  const sides = $derived([
    {
      keep: 'this' as const,
      title: t('conflictThis'),
      time: note.updated,
      action: t('conflictKeepThis'),
      lines: lines.filter(({ change }) => change !== 'added'),
    },
    {
      keep: 'other' as const,
      title: t('conflictOther'),
      time: other?.updated ?? '',
      action: t('conflictUseOther'),
      lines: lines.filter(({ change }) => change !== 'removed'),
    },
  ])

  const load = async () => {
    busy = true
    try {
      other = await api.conflict(note.id)
    } catch (reason) {
      missing = reason instanceof ApiError && reason.code === 'not_found'
      if (!missing) error = session.explain(reason)
    } finally {
      busy = false
    }
  }

  const resolve = async (keep: Resolution) => {
    busy = true
    error = ''
    try {
      await notes.resolveConflict(note.id, note.conflict!, keep)
    } catch (reason) {
      error = errorText(reason)
      busy = false
      return
    }
    // There can be one more version, from a third device.
    if (notes.get(note.id)?.conflict) return load()
    session.notify(t('noticeConflictResolved'))
    onclose()
  }

  onMount(() => {
    dialog.showModal()
    void load()
  })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  aria-labelledby="conflict"
  oncancel={(event) => {
    event.preventDefault()
    onclose()
  }}
  onclick={(event) => {
    if (event.target === dialog) onclose()
  }}
>
  <div class="content">
    <div class="top">
      <h2 id="conflict">{t('conflictTitle')}</h2>
      <button class="icon" aria-label={t('close')} title={t('close')} onclick={onclose}>
        <Icon name="close" />
      </button>
    </div>

    {#if readable}
      <div class="sides">
        {#each sides as side (side.keep)}
          <section aria-label={side.title}>
            <h3>{side.title} <span>{formatDayTime(side.time)}</span></h3>
            <div class="text">
              {#each side.lines as line, index (index)}
                <div class={['line', { different: line.change !== 'same' }]}>
                  <div class={`depth-${Math.min(line.depth, 4)}`}>
                    {#if line.doc}<NoteBody body={line.doc} images />
                    {:else}<strong>{line.title}</strong>{/if}
                  </div>
                </div>
              {/each}
            </div>
            <button class="choose" disabled={busy} onclick={() => resolve(side.keep)}>
              {side.action}
            </button>
          </section>
        {/each}
      </div>
    {:else if other}
      <p class="message">{t('historyBroken')}</p>
      <pre>{other.body}</pre>
    {:else if missing}
      <p class="message">{t('conflictMissing')}</p>
    {:else if !error}
      <p class="message">{t('loading')}</p>
    {/if}

    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="bottom">
      {#if readable}
        <button class="primary" disabled={busy} onclick={() => resolve('both')}>
          {t('conflictKeepBoth')}
        </button>
      {:else if missing || other}
        <button class="primary" disabled={busy} onclick={() => resolve('this')}>
          {t('conflictKeepThis')}
        </button>
      {/if}
    </div>
  </div>
</dialog>

<style>
  dialog {
    width: min(960px, calc(100vw - 32px));
    max-width: none;
    max-height: 84dvh;
    margin: 8dvh auto auto;
    padding: 0;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 45%);
  }
  .content {
    display: flex;
    flex-direction: column;
    max-height: inherit;
  }
  .top {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    padding: 6px 8px 6px 20px;
    border-bottom: 1px solid var(--border);
  }
  h2 {
    font-size: 16px;
  }
  .sides {
    display: grid;
    flex: 1;
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: 1fr 1fr;
    min-height: 0;
  }
  section {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  section + section {
    border-left: 1px solid var(--border);
  }
  h3 {
    margin: 0;
    padding: 12px 20px 8px;
    font-size: 14px;
  }
  h3 span {
    margin-left: 6px;
    color: var(--text-muted);
    font-weight: 400;
  }
  .text {
    flex: 1;
    overflow-y: auto;
  }
  .line {
    padding: 3px 20px;
    overflow-wrap: anywhere;
  }
  .different {
    background: var(--warning);
  }
  .depth-1 {
    margin-left: 24px;
  }
  .depth-2 {
    margin-left: 48px;
  }
  .depth-3 {
    margin-left: 72px;
  }
  .depth-4 {
    margin-left: 96px;
  }
  .text :global(img) {
    cursor: default;
  }
  .choose {
    margin: 12px 20px 16px;
    border-color: var(--border-strong);
  }
  pre {
    padding: 0 20px;
    font-size: 13px;
    white-space: pre-wrap;
    overflow: auto;
    overflow-wrap: anywhere;
  }
  .message {
    padding: 20px;
  }
  .error {
    padding: 0 20px 12px;
    color: var(--danger);
  }
  .bottom {
    display: flex;
    flex: none;
    justify-content: flex-end;
    padding: 10px 20px;
    border-top: 1px solid var(--border);
  }
  .bottom:empty {
    display: none;
  }
  @media (max-width: 599px) {
    dialog {
      width: 100vw;
      height: 100dvh;
      max-height: none;
      margin: 0;
      border: 0;
      border-radius: 0;
    }
    .content {
      height: 100%;
    }
    .sides {
      display: block;
      overflow-y: auto;
    }
    section + section {
      border-top: 1px solid var(--border);
      border-left: 0;
    }
    .bottom {
      justify-content: stretch;
      margin-top: auto;
    }
    .bottom button {
      flex: 1;
    }
  }
</style>
