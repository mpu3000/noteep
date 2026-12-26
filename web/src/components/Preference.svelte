<script lang="ts">
  import { t } from '../i18n.ts'
  import { ACCENTS, settings, THEMES } from '../settings.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Choice from './Choice.svelte'

  /** The same choices are in the menu of the user and in the settings. */
  interface Props {
    name: 'theme' | 'accent' | 'swipe'
    notes: NotesStore
    fill?: boolean
  }
  let { name, notes, fill = false }: Props = $props()
</script>

{#if name === 'theme'}
  <Choice
    label={t('theme')}
    options={THEMES.map((value) => ({ value, text: t(`theme_${value}`) }))}
    bind:value={settings.theme}
    {fill}
  />
{:else if name === 'accent'}
  <Choice
    label={t('accent')}
    options={ACCENTS.map((value) => ({ value, text: t(`accent_${value}`), accent: value }))}
    bind:value={settings.accent}
    {fill}
  />
{:else}
  <Choice
    label={t('swipe')}
    options={[
      { value: 'archive', text: t('archive') },
      { value: 'delete', text: t('moveToTrash') },
    ]}
    bind:value={
      () => (notes.preferences.swipeDeletes ? 'delete' : 'archive'),
      (value) => notes.setPreferences({ swipeDeletes: value === 'delete' })
    }
    {fill}
  />
{/if}
