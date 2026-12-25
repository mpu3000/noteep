<script lang="ts">
  import { closeAround } from '../close-around.ts'
  import { pullDown } from '../pull-down.ts'
  import { onMount } from 'svelte'
  import { normalizeBody, normalizeTitle } from '../../../shared/normalize.ts'
  import type { Note, Version } from '../../../shared/types.ts'
  import { api, errorText } from '../api.ts'
  import { formatDayTime, t } from '../i18n.ts'
  import { route } from '../route.svelte.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon from './Icon.svelte'
  import NoteBody from './NoteBody.svelte'

  let { notes, note, onclose }: { notes: NotesStore; note: Note; onclose: () => void } = $props()

  let dialog: HTMLDialogElement
  let versions = $state.raw<Version[] | null>(null)
  let selected = $state('')
  let busy = $state(false)
  let error = $state('')

  const shown = $derived(versions?.find(({ id }) => id === selected))
  const isCurrent = ({ title, body, broken }: Version) =>
    !broken &&
    normalizeTitle(title) === normalizeTitle(note.title) &&
    normalizeBody(body) === normalizeBody(note.body)

  /** The text before restoring is the newest version. */
  const undo = async (id: string) => {
    try {
      const [before] = await api.versions(id)
      if (before) await notes.restoreVersion(id, before.id)
    } catch (reason) {
      session.notify(errorText(reason))
    }
  }

  const restore = async () => {
    busy = true
    error = ''
    try {
      await notes.restoreVersion(note.id, selected)
      const { id } = note
      session.notify(t('noticeVersionRestored'), { label: t('undo'), run: () => void undo(id) })
      onclose()
    } catch (reason) {
      error = errorText(reason)
    } finally {
      busy = false
    }
  }

  onMount(() => route.layer(onclose))
  onMount(async () => {
    dialog.showModal()
    try {
      // What is being written now replaces a version only after it is saved.
      await notes.save(note.id)
      versions = await api.versions(note.id)
      selected = versions[0]?.id ?? ''
    } catch (reason) {
      error = errorText(reason)
    }
  })
</script>

<dialog
  class="window"
  bind:this={dialog}
  {@attach closeAround(onclose)}
  {@attach pullDown(onclose)}
  aria-labelledby="history"
  oncancel={(event) => {
    event.preventDefault()
    onclose()
  }}
>
  <div class="content">
    <div class="top">
      <h2 id="history">{t('history')}</h2>
      <button class="icon" aria-label={t('close')} title={t('close')} onclick={onclose}>
        <Icon name="close" />
      </button>
    </div>

    {#if versions?.length}
      <div class="columns">
        <ul class="versions">
          {#each versions as version (version.id)}
            <li>
              <button
                class={{ current: isCurrent(version) }}
                title={isCurrent(version) ? t('historySame') : undefined}
                aria-current={version.id === selected}
                onclick={() => {
                  selected = version.id
                  error = ''
                }}
              >
                {formatDayTime(version.updated)}
              </button>
            </li>
          {/each}
        </ul>
        <div class="version">
          {#if shown?.broken}
            <p>{t('historyBroken')}</p>
            <pre>{shown.body}</pre>
          {:else if shown}
            {#if shown.title}<h3>{shown.title}</h3>{/if}
            <NoteBody body={shown.body} images />
          {/if}
        </div>
      </div>
    {:else if !error}
      <p class="empty">{t(versions ? 'historyEmpty' : 'loading')}</p>
    {/if}

    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if shown && !shown.broken}
      <div class="bottom">
        <button class="primary" disabled={busy || isCurrent(shown)} onclick={restore}>
          {t('restoreVersion')}
        </button>
      </div>
    {/if}
  </div>
</dialog>

<style>
  dialog {
    --width: 880px;
  }
  .content {
    display: flex;
    flex-direction: column;
    max-height: inherit;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 8px 6px 20px;
    border-bottom: 1px solid var(--border);
  }
  h2 {
    font-size: 16px;
  }
  h3 {
    margin: 0;
    font-size: 18px;
    overflow-wrap: anywhere;
  }
  .columns {
    display: grid;
    flex: 1;
    grid-template-columns: 240px 1fr;
    min-height: 0;
  }
  .versions {
    margin: 0;
    padding: 8px;
    border-right: 1px solid var(--border);
    list-style: none;
    overflow-y: auto;
  }
  .versions button {
    width: 100%;
    padding: 8px 12px;
    text-align: left;
  }
  .versions button[aria-current='true'] {
    background: var(--pressed);
  }
  /* The one the note was restored from. */
  .versions .current {
    font-weight: 700;
  }
  .version {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px 20px;
    overflow-y: auto;
  }
  .version :global(img) {
    cursor: default;
  }
  pre {
    font-size: 13px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .empty {
    padding: 32px 20px;
    color: var(--text-muted);
  }
  .error {
    padding: 12px 20px;
    color: var(--danger);
  }
  .bottom {
    display: flex;
    justify-content: flex-end;
    padding: 10px 20px;
    border-top: 1px solid var(--border);
  }
  @media (max-width: 640px) {
    .content {
      height: 100%;
    }
    .columns {
      grid-template-rows: auto 1fr;
      grid-template-columns: none;
    }
    .versions {
      max-height: 152px;
      border-right: 0;
      border-bottom: 1px solid var(--border);
    }
    .version {
      padding-bottom: calc(12px + var(--bottom));
    }
    .bottom {
      padding-bottom: calc(4px + var(--bottom));
      margin-top: auto;
    }
  }
</style>
