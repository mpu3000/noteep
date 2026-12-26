<script lang="ts">
  import { onMount, type Snippet } from 'svelte'
  import { closeAround } from '../close-around.ts'
  import { t } from '../i18n.ts'
  import { pullDown } from '../pull-down.ts'
  import { route } from '../route.svelte.ts'
  import Icon from './Icon.svelte'

  /** A window with a title and a button that closes it. */
  interface Props {
    title: string
    width: string
    /** Only as high as its content and in the middle, also on a phone. */
    small?: boolean
    onclose: () => void
    children: Snippet
  }
  let { title, width, small = false, onclose, children }: Props = $props()

  const id = $props.id()
  let dialog: HTMLDialogElement

  onMount(() => route.layer(onclose))
  onMount(() => dialog.showModal())
</script>

<dialog
  class={{ window: !small }}
  style:--width={width}
  bind:this={dialog}
  {@attach closeAround(onclose)}
  {@attach !small && pullDown(onclose)}
  aria-labelledby={id}
  oncancel={(event) => {
    event.preventDefault()
    onclose()
  }}
>
  <div class="content">
    <div class="top">
      <h2 {id}>{title}</h2>
      <button class="icon" aria-label={t('close')} title={t('close')} onclick={onclose}>
        <Icon name="close" />
      </button>
    </div>
    {@render children()}
  </div>
</dialog>

<style>
  dialog:not(.window) {
    width: min(var(--width), calc(100vw - 32px));
    margin: auto;
  }
  .window .content {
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
  @media (max-width: 640px) {
    .window .content {
      height: 100%;
    }
  }
</style>
