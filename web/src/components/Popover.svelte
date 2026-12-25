<script lang="ts">
  import { onMount, type Snippet } from 'svelte'
  import Icon, { type IconName } from './Icon.svelte'

  interface Props {
    icon: IconName
    label: string
    /** Shown beside the icon, the button is then a whole row. */
    text?: string
    /** Keeps the right edges together, for a button at the end of a row. */
    atEnd?: boolean
    /** Gets a function that closes it. */
    children: Snippet<[() => void]>
  }
  let { icon, label, text = '', atEnd = false, children }: Props = $props()

  const MARGIN = 8
  /** A small button inside a row opens a panel for the whole row. */
  const ROW = '[data-row]'
  const close = () => panel.hidePopover()

  let button: HTMLButtonElement
  let panel: HTMLElement
  let open = $state(false)

  /** Below the button, or above it when there is no room, and always inside the window. */
  const place = () => {
    const row = text ? button : button.closest(ROW)
    const anchor = (row ?? button).getBoundingClientRect()
    // Under a whole row it is as wide as the row, and as far from it as the rows from each other.
    if (row) panel.style.width = `${anchor.width}px`
    const gap = row ? 2 : 4
    const { offsetWidth: width, offsetHeight: height } = panel
    const below = anchor.bottom + gap
    const top = below + height + MARGIN <= innerHeight ? below : anchor.top - height - gap
    const left = atEnd ? anchor.right - width : anchor.left
    panel.style.top = `${Math.max(MARGIN, top)}px`
    panel.style.left = `${Math.max(MARGIN, Math.min(left, innerWidth - width - MARGIN))}px`
  }

  onMount(() => {
    // The height is known only after the content appears, and it can change later.
    const size = new ResizeObserver(() => open && place())
    size.observe(panel)
    return () => size.disconnect()
  })
</script>

<svelte:window onresize={() => open && place()} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  onkeydown={(event) => {
    // Closes only this, not the note around it.
    if (event.key !== 'Escape' || !panel.matches(':popover-open')) return
    event.preventDefault()
    event.stopPropagation()
    panel.hidePopover()
    button.focus()
  }}
>
  <button
    class={text ? 'row' : 'icon'}
    bind:this={button}
    aria-label={label}
    title={text ? undefined : label}
    aria-expanded={open}
    onclick={() => panel.togglePopover({ source: button })}
  >
    <Icon name={icon} />
    {#if text}<span>{text}</span>{/if}
  </button>
  <div
    class="panel"
    popover="auto"
    role="group"
    aria-label={label}
    data-color="default"
    bind:this={panel}
    ontoggle={(event) => {
      open = event.newState === 'open'
    }}
  >
    {#if open}{@render children(close)}{/if}
  </div>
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
    max-height: calc(100dvh - 16px);
    padding: 12px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    overflow: auto;
    /* The place it opens from may ignore the mouse. */
    pointer-events: auto;
  }
  /* Icons stand right above the one in the row. */
  .row + .panel,
  :global([data-row]) .panel {
    padding: 4px;
  }
  .row + .panel :global(.item) {
    padding-inline: 7px;
  }
  @media (pointer: coarse) {
    .row,
    .panel :global(.item) {
      min-height: 48px;
    }
  }
</style>
