<script lang="ts">
  import { LABEL_ICONS, type LabelIcon } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import Icon from './Icon.svelte'

  let { value, onchange }: { value: LabelIcon; onchange: (icon: LabelIcon) => void } = $props()
</script>

<div>
  {#each LABEL_ICONS as icon (icon)}
    <button
      type="button"
      class="icon"
      aria-label={t(`icon_${icon}`)}
      title={t(`icon_${icon}`)}
      aria-pressed={icon === value}
      onclick={() => onchange(icon)}
    >
      <Icon name={icon} />
    </button>
  {/each}
</div>

<style>
  div {
    display: grid;
    grid-template-columns: repeat(8, auto);
    gap: 4px;
  }
  @media (max-width: 599px) {
    div {
      grid-template-columns: repeat(6, auto);
    }
  }
</style>
