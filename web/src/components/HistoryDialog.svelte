<script lang="ts">
  import { onMount } from 'svelte'
  import { normalizeBody, normalizeTitle } from '../../../shared/normalize.ts'
  import type { Note, Version } from '../../../shared/types.ts'
  import { api, errorText } from '../api.ts'
  import { formatDayTime, t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import NoteBody from './NoteBody.svelte'
  import Window from './Window.svelte'

  let { notes, note, onclose }: { notes: NotesStore; note: Note; onclose: () => void } = $props()

  let versions = $state.raw<Version[] | null>(null)
  /** Empty for the note as it is now. */
  let selected = $state('')
  let busy = $state(false)
  let error = $state('')

  const now = $derived<Version>({
    id: '',
    title: note.title,
    body: note.body,
    updated: note.updated,
    broken: false,
  })
  const list = $derived(versions?.length ? [now, ...versions] : [])
  const shown = $derived(list.find(({ id }) => id === selected))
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

  onMount(async () => {
    try {
      // What is being written now replaces a version only after it is saved.
      await notes.save(note.id)
      versions = await api.versions(note.id)
    } catch (reason) {
      error = errorText(reason)
    }
  })
</script>

<Window title={t('history')} width="880px" {onclose}>
  {#if list.length > 0}
    <div class="columns">
      <ul class="versions">
        {#each list as version (version.id)}
          <li>
            <button
              class={{ current: isCurrent(version) }}
              title={version.id && isCurrent(version) ? t('historySame') : undefined}
              aria-current={version.id === selected}
              onclick={() => {
                selected = version.id
                error = ''
              }}
            >
              {formatDayTime(version.updated)}
              {#if !version.id}<span>{t('historyCurrent')}</span>{/if}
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
</Window>

<style>
  h3 {
    margin: 0;
    font-size: 18px;
    overflow-wrap: anywhere;
  }
  .columns {
    display: grid;
    flex: 1;
    grid-template-columns: 264px 1fr;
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
    display: flex;
    gap: 8px;
    justify-content: space-between;
    width: 100%;
    padding: 8px 12px;
    text-align: left;
  }
  .versions button[aria-current='true'] {
    background: var(--current);
    color: var(--on-current);
  }
  .versions span {
    font-weight: 400;
  }
  /* The note as it is now and the version it was restored from. */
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
