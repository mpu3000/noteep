<script lang="ts">
  import { onMount } from 'svelte'
  import { attachmentUrl, parseAttachmentPath } from '../../../shared/attachments.ts'
  import { t } from '../i18n.ts'
  import Icon from './Icon.svelte'

  interface Props {
    src: string
    removable: boolean
    onclose: (remove: boolean) => void
  }
  let { src, removable, onclose }: Props = $props()

  const ref = $derived(parseAttachmentPath(src))
  let dialog: HTMLDialogElement

  onMount(() => dialog.showModal())
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  aria-label={t('image')}
  oncancel={(event) => {
    event.preventDefault()
    event.stopPropagation()
    onclose(false)
  }}
  onkeydown={(event) => {
    // The note underneath closes on Escape too.
    if (event.key === 'Escape') event.stopPropagation()
  }}
  onclick={(event) => {
    event.stopPropagation()
    onclose(false)
  }}
>
  {#if ref}<img src={attachmentUrl(ref)} alt="" />{/if}
  <div class="buttons">
    {#if removable}
      <button
        class="icon"
        aria-label={t('removeImage')}
        title={t('removeImage')}
        onclick={(event) => {
          event.stopPropagation()
          onclose(true)
        }}
      >
        <Icon name="trash" />
      </button>
    {/if}
    <button class="icon" aria-label={t('close')} title={t('close')}>
      <Icon name="close" />
    </button>
  </div>
</dialog>

<style>
  dialog {
    width: 100vw;
    max-width: none;
    height: 100dvh;
    max-height: none;
    padding: 0;
    border: 0;
    background: #000;
    color: #fff;
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .buttons {
    position: absolute;
    top: 12px;
    right: 12px;
    display: flex;
    gap: 8px;
  }
  button {
    background: rgb(0 0 0 / 60%);
  }
  button:hover {
    background: rgb(60 60 60 / 90%);
  }
</style>
