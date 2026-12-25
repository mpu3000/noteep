<script lang="ts">
  import { t } from '../i18n.ts'
  import { settings, type Theme } from '../settings.svelte.ts'

  const themes: { value: Theme; text: string }[] = [
    { value: 'system', text: t('themeSystem') },
    { value: 'light', text: t('themeLight') },
    { value: 'dark', text: t('themeDark') },
  ]
  // It can be on the page twice, in the menu and in the settings.
  const name = $props.id()
</script>

<div role="radiogroup" aria-label={t('theme')}>
  {#each themes as { value, text } (value)}
    <label>
      <input type="radio" {name} {value} bind:group={settings.theme} />
      <span>{text}</span>
    </label>
  {/each}
</div>

<style>
  div {
    display: flex;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
  }
  label {
    position: relative;
    flex: 1;
    cursor: pointer;
  }
  label + label {
    border-left: 1px solid var(--border-strong);
  }
  input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  span {
    display: block;
    padding: 7px 14px;
    text-align: center;
  }
  /* Follows the rounded border around. */
  label:first-child,
  label:first-child span {
    border-radius: calc(var(--radius) - 1px) 0 0 calc(var(--radius) - 1px);
  }
  label:last-child,
  label:last-child span {
    border-radius: 0 calc(var(--radius) - 1px) calc(var(--radius) - 1px) 0;
  }
  label:hover {
    background: var(--hover);
  }
  input:checked + span {
    background: var(--pressed);
    font-weight: 600;
  }
  input:focus-visible + span {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  @media (pointer: coarse) {
    span {
      padding-block: 10px;
    }
  }
</style>
