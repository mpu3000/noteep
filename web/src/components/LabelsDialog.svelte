<script lang="ts">
  import { onMount } from 'svelte'
  import { MAX_LABEL_LENGTH } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import { cleanLabel } from '../labels.ts'
  import { route } from '../route.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon from './Icon.svelte'

  let { notes, onclose }: { notes: NotesStore; onclose: () => void } = $props()

  let dialog: HTMLDialogElement
  onMount(() => dialog.showModal())

  const change = (from: string, to: string | null) => {
    notes.changeLabel(from, to)
    if (route.view.name !== 'label' || route.view.label !== from) return
    route.go(to ? { name: 'label', label: to } : { name: 'notes' })
  }

  const rename = (event: SubmitEvent, from: string) => {
    event.preventDefault()
    const input = (event.currentTarget as HTMLFormElement).elements.namedItem('name')
    const others = notes.labels.filter((label) => label !== from)
    const to = cleanLabel((input as HTMLInputElement).value, others)
    if (to && to !== from) change(from, to)
    else (input as HTMLInputElement).value = from
  }

  const remove = (label: string) => {
    if (confirm(t('deleteLabelConfirm', { label }))) change(label, null)
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  aria-label={t('editLabels')}
  {onclose}
  onclick={(event) => {
    if (event.target === dialog) dialog.close()
  }}
>
  <div class="content">
    <div class="top">
      <h2>{t('editLabels')}</h2>
      <button
        class="icon"
        aria-label={t('close')}
        title={t('close')}
        onclick={() => dialog.close()}
      >
        <Icon name="close" />
      </button>
    </div>
    {#each notes.labels as label (label)}
      <form onsubmit={(event) => rename(event, label)}>
        <input
          name="name"
          value={label}
          aria-label={t('renameLabel', { label })}
          maxlength={MAX_LABEL_LENGTH}
        />
        <button>{t('rename')}</button>
        <button
          class="icon"
          type="button"
          aria-label={t('deleteLabel', { label })}
          title={t('deleteLabel', { label })}
          onclick={() => remove(label)}
        >
          <Icon name="trash" />
        </button>
      </form>
    {:else}
      <p>{t('noLabels')}</p>
    {/each}
  </div>
</dialog>

<style>
  dialog {
    width: min(440px, calc(100vw - 32px));
    max-height: calc(100dvh - 32px);
    margin: auto;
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
    display: grid;
    gap: 8px;
    padding: 12px 12px 20px 20px;
  }
  .top,
  form {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  h2 {
    flex: 1;
    font-size: 18px;
  }
  input {
    flex: 1;
    min-width: 0;
    padding: 7px 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
  }
  p {
    color: var(--text-muted);
  }
</style>
