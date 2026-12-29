<script lang="ts">
  import { flushSync, type Snippet } from 'svelte'
  import { keyboard } from '../keyboard.svelte.ts'
  import { route } from '../route.svelte.ts'
  import Icon, { type IconName } from './Icon.svelte'

  interface Props {
    icon: IconName
    label: string
    /** Shown beside the icon, the button is then a whole row. */
    text?: string
    /** Keeps the right edges together, for a button at the end of a row. */
    atEnd?: boolean
    /** On a phone it goes from edge to edge, for something bigger than a few rows. */
    full?: boolean
    /** Gets a function that closes it. */
    children: Snippet<[() => void]>
  }
  let { icon, label, text = '', atEnd = false, full = false, children }: Props = $props()

  const MARGIN = 8
  const phone = matchMedia('(pointer: coarse) and (max-width: 640px)')
  const close = () => panel?.hidePopover()

  let button: HTMLButtonElement
  let panel = $state<HTMLElement>()
  /**
   * The panel is in the page only while it is needed. There are two on every card, and Bitwarden takes
   * a page with many of them, even closed, for one that wants to cover its menu.
   */
  let exists = $state(false)
  let open = $state(false)
  $effect(() => (open ? route.layer(close) : undefined))

  /** Below the button, or above it when there is no room, and always inside the window. */
  const place = () => {
    if (!panel) return
    const anchor = button.getBoundingClientRect()
    // Under a whole row it is at least as wide as the row, and as far from it as the rows from each other.
    if (text) panel.style.minWidth = `${anchor.width}px`
    // From edge to edge it has to be clear of the whole bar, not only of the button.
    const gap = text ? 2 : full && phone.matches ? 16 : 8
    const { offsetWidth: width, offsetHeight: height } = panel
    const below = anchor.bottom + gap
    const { top: start, height: visible } = keyboard.area ?? { top: 0, height: innerHeight }
    const isBelow = below + height + MARGIN <= start + visible
    const top = isBelow ? below : anchor.top - height - gap
    const left = atEnd ? anchor.right - width : anchor.left
    panel.style.top = `${Math.max(start + MARGIN, top)}px`
    panel.style.left = `${Math.max(MARGIN, Math.min(left, innerWidth - width - MARGIN))}px`
  }

  $effect(() => {
    // The button moves too when a keyboard opens.
    void keyboard.area
    if (open) place()
  })

  /**
   * Only prepares the panel, the browser then opens or closes it. It knows that they belong together.
   * Otherwise touching the button would close it and the click right after that would open it again.
   */
  const prepare = () => {
    if (exists) return
    flushSync(() => (exists = true))
    button.popoverTargetElement = panel!
  }

  /** The height is known only after the content appears, and it can change later. */
  const watchSize = (panel: HTMLElement) => {
    const size = new ResizeObserver(() => open && place())
    size.observe(panel)
    return () => size.disconnect()
  }
</script>

<svelte:window onresize={() => open && place()} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  onkeydown={(event) => {
    // Closes only this, not the note around it.
    if (event.key !== 'Escape' || !panel?.matches(':popover-open')) return
    event.preventDefault()
    event.stopPropagation()
    panel.hidePopover()
    button.focus()
  }}
>
  <button
    type="button"
    class={text ? 'row' : 'icon'}
    bind:this={button}
    aria-label={label}
    title={text ? undefined : label}
    aria-expanded={open}
    onclick={prepare}
  >
    <Icon name={icon} />
    {#if text}<span>{text}</span>{/if}
  </button>
  {#if exists}
    <div
      class={['panel', { wide: text, full }]}
      popover="auto"
      role="group"
      aria-label={label}
      data-color="default"
      bind:this={panel}
      {@attach watchSize}
      ontoggle={(event) => {
        open = exists = event.newState === 'open'
      }}
    >
      {#if open}{@render children(close)}{/if}
    </div>
  {/if}
</div>

<style>
  /* Looks like the other places in the menu. */
  .row {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 9px 12px;
    border: 0;
    text-align: left;
  }
  .row span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .panel :global(.item) {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    min-width: 200px;
    padding: 9px 12px;
    border: 0;
    border-radius: var(--radius);
    color: inherit;
    text-align: left;
    text-decoration: none;
  }
  .panel :global(.item:hover) {
    background: var(--hover);
  }
  .panel :global(.item.danger) {
    color: var(--danger);
  }
  .panel {
    position: fixed;
    inset: auto;
    margin: 0;
    max-width: calc(100vw - 16px);
    max-height: calc(var(--visible-height, 100dvh) - 16px);
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) + 4px);
    background: var(--surface);
    box-shadow: 0 8px 28px rgb(0 0 0 / 22%);
    color: var(--text);
    overflow: auto;
    /* The place it opens from may ignore the mouse. */
    pointer-events: auto;
  }
  /* Icons stand right above the one in the row. */
  .wide {
    padding: 4px;
  }
  .wide :global(.item) {
    padding-inline: 7px;
  }
  @media (pointer: coarse) and (max-width: 640px) {
    .full {
      width: calc(100vw - 16px);
      box-shadow:
        0 2px 8px rgb(0 0 0 / 16%),
        0 8px 40px rgb(0 0 0 / 38%);
    }
  }
  @media (pointer: coarse) {
    .row,
    .panel :global(.item) {
      min-height: 48px;
    }
  }
</style>
