<script lang="ts">
  import { onMount } from 'svelte'
  import { confirmation, type Question } from '../confirm.svelte.ts'
  import { t } from '../i18n.ts'

  let { question }: { question: Question } = $props()

  let dialog: HTMLDialogElement
  let cancel: HTMLButtonElement

  onMount(() => {
    const before = document.activeElement
    dialog.showModal()
    // Enter pressed by mistake must not delete anything.
    cancel.focus()
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  role="alertdialog"
  aria-labelledby="question"
  oncancel={(event) => {
    event.preventDefault()
    confirmation.answer(false)
  }}
  onclick={(event) => {
    if (event.target === dialog) confirmation.answer(false)
  }}
>
  <div class="content">
    <p id="question">{question.text}</p>
    <div class="buttons">
      <button bind:this={cancel} onclick={() => confirmation.answer(false)}>{t('cancel')}</button>
      <button class="danger" onclick={() => confirmation.answer(true)}>{question.action}</button>
    </div>
  </div>
</dialog>

<style>
  dialog {
    width: min(400px, calc(100vw - 32px));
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
    padding: 20px;
  }
  p {
    overflow-wrap: anywhere;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 20px;
  }
  .danger {
    background: var(--danger);
    color: var(--page);
    font-weight: 600;
  }
  .danger:hover {
    background: color-mix(in srgb, var(--danger) 85%, var(--text));
  }
</style>
