<script lang="ts">
  import { onMount, type Snippet } from 'svelte'
  import { t } from '../i18n.ts'

  interface Props {
    title: string
    submitLabel: string
    /** Returns a message to show, an empty one means success. */
    onsubmit: () => Promise<string> | string
    onclose: () => void
    /** Shows something that cannot be opened again, so only the button closes it. */
    important?: boolean
    children: Snippet
    /** Next to the buttons. */
    extra?: Snippet
  }
  let {
    title,
    submitLabel,
    onsubmit,
    onclose,
    important = false,
    children,
    extra,
  }: Props = $props()

  const id = $props.id()
  let dialog: HTMLDialogElement
  let error = $state('')
  let busy = $state(false)

  onMount(() => {
    const before = document.activeElement
    dialog.showModal()
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  })

  const submit = async (event: SubmitEvent) => {
    event.preventDefault()
    error = ''
    busy = true
    error = await onsubmit()
    busy = false
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  aria-labelledby={id}
  {onclose}
  onkeydown={(event) => {
    // Chrome closes a dialog on the second Escape even when `cancel` is prevented.
    if (event.key === 'Escape' && important) event.preventDefault()
  }}
  oncancel={(event) => {
    if (important) event.preventDefault()
  }}
  onmousedown={(event) => {
    if (event.target === dialog && !important) dialog.close()
  }}
>
  <form onsubmit={submit}>
    <h2 {id}>{title}</h2>
    {@render children()}
    <p class="error" role="alert">{error}</p>
    <div class="buttons">
      {@render extra?.()}
      {#if !important}
        <button type="button" onclick={() => dialog.close()}>{t('cancel')}</button>
      {/if}
      <button class="primary" disabled={busy}>{submitLabel}</button>
    </div>
  </form>
</dialog>

<style>
  dialog {
    width: min(400px, calc(100vw - 32px));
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
  form {
    display: grid;
    /* A long key must not make the window wider. */
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    padding: 20px;
  }
  h2 {
    font-size: 18px;
  }
  .error {
    color: var(--danger);
  }
  .error:empty {
    display: none;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }
  .buttons .primary {
    padding: 7px 14px;
  }
</style>
