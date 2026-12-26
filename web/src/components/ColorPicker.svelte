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

  const named = $derived(COLORS.filter((color) => color !== 'default' && notes.colorNames[color]))
  const others = $derived(COLORS.filter((color) => color !== 'default' && !notes.colorNames[color]))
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
<button class="none" aria-pressed={value === 'default'} onclick={() => onchange('default')}>
  {notes.colorName('default')}
  {#if value === 'default'}<Icon name="check" />{/if}
</button>

<style>
  /* Ten colors, so no row has a hole at the end. */
  .others {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 8px;
    width: 232px;
  }
  .named {
    display: grid;
    width: 232px;
    margin-bottom: 8px;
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
    width: 40px;
    height: 36px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .option[aria-pressed='true'] .square {
    border-color: var(--accent-line);
    outline: 1px solid var(--accent-line);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .none {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    width: 100%;
    margin-top: 12px;
    border-color: var(--border);
  }
  .none[aria-pressed='true'] {
    border-color: var(--accent-line);
    background: none;
  }
  @media (pointer: coarse) {
    .others,
    .named {
      width: 100%;
      min-width: 252px;
    }
    .others .square {
      width: 100%;
    }
    .square {
      width: 60px;
      height: 44px;
    }
  }
</style>
