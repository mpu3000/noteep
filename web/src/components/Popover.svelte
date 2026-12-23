<script lang="ts">
  import { onMount, type Snippet } from 'svelte'
  import Icon, { type IconName } from './Icon.svelte'

  interface Props {
    icon: IconName
    label: string
    children: Snippet
  }
  let { icon, label, children }: Props = $props()

  const MARGIN = 8

  let button: HTMLButtonElement
  let panel: HTMLElement
  let open = $state(false)

  /** Below the button, or above it when there is no room, and always inside the window. */
  const place = () => {
    const anchor = button.getBoundingClientRect()
    const { offsetWidth: width, offsetHeight: height } = panel
    const below = anchor.bottom + 4
    const top = below + height + MARGIN <= innerHeight ? below : anchor.top - height - 4
    panel.style.top = `${Math.max(MARGIN, top)}px`
    panel.style.left = `${Math.max(MARGIN, Math.min(anchor.left, innerWidth - width - MARGIN))}px`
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
    class="icon"
    bind:this={button}
    aria-label={label}
    title={label}
    aria-expanded={open}
    onclick={() => panel.togglePopover({ source: button })}
  >
    <Icon name={icon} />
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
    {#if open}{@render children()}{/if}
  </div>
</div>

<style>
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
</style>
