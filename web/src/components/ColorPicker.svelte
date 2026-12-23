<script lang="ts">
  import { COLORS, type Color } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import Icon from './Icon.svelte'

  let { value, onchange }: { value: Color; onchange: (color: Color) => void } = $props()
</script>

<div class="colors">
  {#each COLORS as color (color)}
    <button
      data-color={color}
      aria-label={t(`color_${color}`)}
      title={t(`color_${color}`)}
      aria-pressed={color === value}
      onclick={() => onchange(color === value ? 'default' : color)}
    >
      {#if color === value}<Icon name="check" />{/if}
    </button>
  {/each}
</div>

<style>
  .colors {
    display: grid;
    grid-template-columns: repeat(6, 36px);
    gap: 6px;
  }
  button {
    display: grid;
    place-items: center;
    height: 36px;
    padding: 0;
    border-color: var(--border-strong);
    background: var(--surface) !important;
  }
</style>
