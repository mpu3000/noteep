<script lang="ts">
  import { COLORS, type Color } from '../../../shared/types.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon from './Icon.svelte'

  interface Props {
    notes: NotesStore
    /** Null when the notes differ. */
    value: Color | null
    onchange: (color: Color) => void
  }
  let { notes, value, onchange }: Props = $props()

  const named = $derived(COLORS.filter((color) => notes.colorNames[color]))
  const others = $derived(COLORS.filter((color) => !notes.colorNames[color]))
</script>

{#snippet option(color: Color)}
  <button
    class="option"
    aria-label={notes.colorName(color)}
    title={notes.colorName(color)}
    aria-pressed={color === value}
    onclick={() => onchange(color === value ? 'default' : color)}
  >
    <span class="square" data-color={color}>
      {#if color === value}<Icon name="check" />{/if}
    </span>
    {#if notes.colorNames[color]}<span class="name">{notes.colorNames[color]}</span>{/if}
  </button>
{/snippet}

<!-- There is no tooltip on a phone, so a name given by the user is always written out. -->
{#if named.length > 0}
  <div class="named">
    {#each named as color (color)}{@render option(color)}{/each}
  </div>
{/if}
<div class="others">
  {#each others as color (color)}{@render option(color)}{/each}
</div>

<style>
  .others {
    display: grid;
    grid-template-columns: repeat(6, 36px);
    gap: 6px;
  }
  .named {
    display: grid;
    width: 246px;
    margin-bottom: 10px;
  }
  .option {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
  }
  .named .option {
    padding: 3px 0;
  }
  .named .option:hover {
    background: var(--hover);
  }
  .square {
    display: grid;
    flex: none;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (pointer: coarse) {
    .others {
      grid-template-columns: repeat(6, 44px);
    }
    .square {
      width: 44px;
      height: 44px;
    }
    .named {
      width: 294px;
    }
  }
</style>
