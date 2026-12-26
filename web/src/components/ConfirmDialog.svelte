<script lang="ts">
  import { closeAround } from '../close-around.ts'
  import { onMount } from 'svelte'
  import { confirmation, type Question } from '../confirm.svelte.ts'
  import { t } from '../i18n.ts'
  import { route } from '../route.svelte.ts'

  let { question }: { question: Question } = $props()

  let dialog: HTMLDialogElement
  let cancel: HTMLButtonElement

  onMount(() => route.layer(() => confirmation.answer(false)))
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

<dialog
  bind:this={dialog}
  {@attach closeAround(() => confirmation.answer(false))}
  role="alertdialog"
  aria-labelledby="question"
  oncancel={(event) => {
    event.preventDefault()
    confirmation.answer(false)
  }}
>
  <div class="content">
    <p id="question">{question.text}</p>
    <div class="buttons">
      <button bind:this={cancel} onclick={() => confirmation.answer(false)}>{t('cancel')}</button>
      <button
        class={question.danger ? 'danger' : 'primary'}
        onclick={() => confirmation.answer(true)}
      >
        {question.action}
      </button>
    </div>
  </div>
</dialog>

<style>
  dialog {
    width: min(400px, calc(100vw - 32px));
    margin: auto;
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
