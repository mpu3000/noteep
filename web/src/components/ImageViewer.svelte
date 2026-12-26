<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { attachmentUrl, parseAttachmentPath } from '../../../shared/attachments.ts'
  import type { OpenedImage } from '../editor/images.ts'
  import { t } from '../i18n.ts'
  import { isStill } from '../motion.ts'
  import { pinch } from '../pinch.ts'
  import { route } from '../route.svelte.ts'
  import Icon, { type IconName } from './Icon.svelte'

  interface Props {
    /** All images of the note. */
    images: OpenedImage[]
    /** The one to start with. */
    start: number
    removable: boolean
    onclose: (image: OpenedImage, remove: boolean) => void
  }
  let { images, start, removable, onclose }: Props = $props()

  let dialog: HTMLDialogElement
  let strip: HTMLElement
  // svelte-ignore state_referenced_locally
  let shown = $state(start)
  let zoomed = $state(false)
  let zoom: ReturnType<typeof pinch> | undefined

  const urlOf = (src: string) => {
    const ref = parseAttachmentPath(src)
    return ref && attachmentUrl(ref)
  }
  const close = (remove = false) => onclose(images[shown]!, remove)
  /** The images are beside each other, so a finger moves them the way any page is scrolled. */
  const show = (index: number, smooth = !isStill()) => {
    if (!images[index]) return
    zoom?.reset()
    strip.scrollTo({
      left: index * strip.clientWidth,
      behavior: smooth ? 'smooth' : 'instant',
    })
  }

  onMount(() => route.layer(() => close()))
  onMount(() => {
    dialog.showModal()
    // Otherwise the first button would be focused and look chosen.
    dialog.focus()
    show(start, false)
    zoom = pinch(
      strip,
      () => strip.children[shown]!.querySelector('img'),
      (on) => (zoomed = on),
    )
  })
</script>

<svelte:window onresize={() => void tick().then(() => show(shown, false))} />

{#snippet button(name: string, icon: IconName, label: string, run: () => void)}
  <button
    class={['icon', name]}
    aria-label={label}
    title={label}
    onclick={(event) => {
      event.stopPropagation()
      run()
    }}
  >
    <Icon name={icon} />
  </button>
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  tabindex="-1"
  aria-label={t('image')}
  oncancel={(event) => {
    event.preventDefault()
    event.stopPropagation()
    close()
  }}
  onkeydown={(event) => {
    // The note underneath closes on Escape too.
    if (event.key === 'Escape') event.stopPropagation()
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    show(shown + step)
  }}
  onclick={(event) => {
    event.stopPropagation()
    // From an enlarged image back to the whole one first.
    if (zoomed) zoom?.reset()
    else close()
  }}
>
  <div
    class={['strip', { zoomed }]}
    bind:this={strip}
    onscroll={() => (shown = Math.round(strip.scrollLeft / strip.clientWidth))}
  >
    {#each images as { src, pos }, index (pos)}
      <div class="place" aria-hidden={index !== shown}>
        <img src={urlOf(src)} alt="" loading={index === start ? 'eager' : 'lazy'} />
      </div>
    {/each}
  </div>
  {#if images.length > 1}
    <p class="count" role="status">{shown + 1} / {images.length}</p>
    {#if shown > 0}
      {@render button('previous', 'previous', t('previousImage'), () => show(shown - 1))}
    {/if}
    {#if shown < images.length - 1}
      {@render button('next', 'next', t('nextImage'), () => show(shown + 1))}
    {/if}
  {/if}
  <div class="buttons">
    {#if removable}
      {@render button('', 'trash', t('removeImage'), () => close(true))}
    {/if}
    {@render button('', 'close', t('close'), () => close())}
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
    border-radius: 0;
    background: #000;
    color: #fff;
  }
  dialog:focus {
    outline: 0;
  }
  .strip {
    display: flex;
    height: 100%;
    overflow: auto hidden;
    overscroll-behavior: contain;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
    /* Two fingers enlarge only the image, see `pinch.ts`. */
    touch-action: pan-x;
  }
  .zoomed {
    overflow: hidden;
    touch-action: none;
  }
  .place {
    flex: none;
    overflow: hidden;
    width: 100%;
    height: 100%;
    scroll-snap-align: start;
    scroll-snap-stop: always;
  }
  .count {
    position: absolute;
    top: max(12px, env(safe-area-inset-top));
    left: max(12px, env(safe-area-inset-left));
    padding: 6px 12px;
    border-radius: var(--radius);
    background: rgb(0 0 0 / 60%);
  }
  .previous,
  .next {
    position: absolute;
    top: calc(50% - 22px);
    left: 12px;
  }
  .next {
    right: 12px;
    left: auto;
  }
  /* A finger moves the image itself. */
  @media (hover: none) {
    .previous,
    .next {
      display: none;
    }
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    transform-origin: 0 0;
  }
  .buttons {
    position: absolute;
    top: max(12px, env(safe-area-inset-top));
    right: max(12px, env(safe-area-inset-right));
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
