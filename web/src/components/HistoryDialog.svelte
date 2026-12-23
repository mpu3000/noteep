<script lang="ts">
  import { onMount } from 'svelte'
  import type { Note, Version, VersionInfo } from '../../../shared/types.ts'
  import { api, errorText } from '../api.ts'
  import { diffNotes } from '../diff.ts'
  import { formatTime, t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon from './Icon.svelte'
  import NoteBody from './NoteBody.svelte'

  let { notes, note, onclose }: { notes: NotesStore; note: Note; onclose: () => void } = $props()

  let dialog: HTMLDialogElement
  let versions = $state.raw<VersionInfo[] | null>(null)
  let selected = $state('')
  let version = $state.raw<Version | null>(null)
  let compare = $state(true)
  let busy = $state(false)
  let error = $state('')

  const lines = $derived(version && !version.broken ? diffNotes(note, version) : [])
  const isSame = $derived(lines.every((line) => line.change === 'same'))
  const signs = { same: '', added: '+', removed: '−' }

  const select = async (id: string) => {
    selected = id
    error = ''
    try {
      const loaded = await api.version(note.id, id)
      // Another one may have been chosen meanwhile.
      if (selected === id) version = loaded
    } catch (reason) {
      if (selected !== id) return
      version = null
      error = errorText(reason)
    }
  }

  const restore = async () => {
    busy = true
    error = ''
    try {
      await notes.restoreVersion(note.id, selected)
      session.notify(t('noticeVersionRestored'))
      onclose()
    } catch (reason) {
      error = errorText(reason)
    } finally {
      busy = false
    }
  }

  onMount(async () => {
    dialog.showModal()
    try {
      // What is being written now replaces a version only after it is saved.
      await notes.save(note.id)
      versions = await api.versions(note.id)
      if (versions[0]) await select(versions[0].id)
    } catch (reason) {
      error = errorText(reason)
    }
  })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  aria-labelledby="history"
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
      <h2 id="history">{t('history')}</h2>
      <button class="icon" aria-label={t('close')} title={t('close')} onclick={onclose}>
        <Icon name="close" />
      </button>
    </div>

    {#if versions?.length}
      <div class="columns">
        <ul class="versions">
          {#each versions as { id, updated, hash } (id)}
            <li>
              <button
                class={{ current: hash === note.hash }}
                title={hash === note.hash ? t('historySame') : undefined}
                aria-current={id === selected}
                onclick={() => select(id)}
              >
                {formatTime(updated)}
              </button>
            </li>
          {/each}
        </ul>
        <div class="version">
          {#if version?.broken}
            <p>{t('historyBroken')}</p>
            <pre>{version.body}</pre>
          {:else if version}
            <label><input type="checkbox" bind:checked={compare} /> {t('historyCompare')}</label>
            {#if compare}
              <div class="lines">
                {#each lines as line, index (index)}
                  <div class={['line', line.change]}>
                    <span class="sign">{signs[line.change]}</span>
                    <div class={`depth-${Math.min(line.depth, 4)}`}>
                      {#if line.doc}<NoteBody body={line.doc} images />
                      {:else}<h3>{line.title}</h3>{/if}
                    </div>
                  </div>
                {/each}
              </div>
            {:else}
              {#if version.title}<h3>{version.title}</h3>{/if}
              <NoteBody body={version.body} images />
            {/if}
          {/if}
        </div>
      </div>
    {:else if !error}
      <p class="empty">{t(versions ? 'historyEmpty' : 'loading')}</p>
    {/if}

    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if version && !version.broken}
      <div class="bottom">
        <button
          class="primary"
          disabled={busy || isSame || version.id !== selected}
          onclick={restore}
        >
          {t('restoreVersion')}
        </button>
      </div>
    {/if}
  </div>
</dialog>

<style>
  dialog {
    width: min(880px, calc(100vw - 32px));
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
    grid-template-columns: 200px 1fr;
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
  label {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  label input {
    width: 16px;
    height: 16px;
    accent-color: var(--text);
  }
  .version :global(img) {
    cursor: default;
  }
  .line {
    display: grid;
    grid-template-columns: 24px 1fr;
    padding: 3px 8px 3px 0;
  }
  .line > div {
    min-width: 0;
  }
  .sign {
    font-weight: 700;
    text-align: center;
  }
  .added {
    background: var(--added);
  }
  .removed {
    background: var(--removed);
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
    .columns {
      grid-template-rows: auto 1fr;
      grid-template-columns: none;
    }
    .versions {
      max-height: 152px;
      border-right: 0;
      border-bottom: 1px solid var(--border);
    }
    .bottom {
      margin-top: auto;
    }
  }
</style>
