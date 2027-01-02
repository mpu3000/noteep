<script lang="ts">
  import { closeAround } from '../close-around.ts'
  import { onMount, type Snippet } from 'svelte'
  import { checkFields } from '../check-fields.ts'
  import { t } from '../i18n.ts'
  import { route } from '../route.svelte.ts'

  interface Props {
    title: string
    submitLabel: string
    /** Returns a message to show, an empty one means success. */
    onsubmit: () => Promise<string> | string
    onclose: () => void
    /** Shows something that cannot be opened again, so only the button closes it. */
    important?: boolean
    /** Something will be lost. */
    danger?: boolean | undefined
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
    danger = false,
    children,
    extra,
  }: Props = $props()

  const id = $props.id()
  let dialog: HTMLDialogElement
  let error = $state('')
  let busy = $state(false)

  onMount(() => route.layer(() => (important ? false : dialog.close())))
  onMount(() => {
    const before = document.activeElement
    dialog.showModal()
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  })

  const submit = async (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    event.preventDefault()
    error = checkFields(event.currentTarget)
    if (error) return
    busy = true
    error = await onsubmit()
    busy = false
  }
</script>

<dialog
  bind:this={dialog}
  {@attach closeAround(() => important || dialog.close())}
  aria-labelledby={id}
  {onclose}
  onkeydown={(event) => {
    // Chrome closes a dialog on the second Escape even when `cancel` is prevented.
    if (event.key === 'Escape' && important) event.preventDefault()
  }}
  oncancel={(event) => {
    if (important) event.preventDefault()
  }}
>
  <form novalidate onsubmit={submit}>
    <h2 {id}>{title}</h2>
    {@render children()}
    <p class="error" role="alert">{error}</p>
    <div class="buttons">
      {@render extra?.()}
      {#if !important}
        <button type="button" onclick={() => dialog.close()}>{t('cancel')}</button>
      {/if}
      <button class={danger ? 'danger' : 'primary'} disabled={busy}>{submitLabel}</button>
    </div>
  </form>
</dialog>

<style>
  dialog {
    width: min(400px, calc(100vw - 32px));
    max-height: calc(100dvh - 32px);
    margin: auto;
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
  .danger {
    background: var(--danger);
    color: var(--page);
    font-weight: 600;
  }
  .danger:hover {
    background: color-mix(in srgb, var(--danger) 85%, var(--text));
  }
</style>
