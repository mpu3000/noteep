<script lang="ts">
  import { t } from '../i18n.ts'
  import { CHECKBOXES, LOOKS, settings, THEMES } from '../settings.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Choice from './Choice.svelte'

  /** The same choices are in the menu of the user and in the settings. */
  interface Props {
    name: 'theme' | 'look' | 'checkboxes' | 'swipe'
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
{:else if name === 'look'}
  <Choice
    label={t('look')}
    options={LOOKS.map((value) => ({ value, text: t(`look_${value}`) }))}
    bind:value={settings.look}
    {fill}
  />
{:else if name === 'checkboxes'}
  <Choice
    label={t('checkboxes')}
    options={CHECKBOXES.map((value) => ({ value, text: t(`checkboxes_${value}`) }))}
    bind:value={settings.checkboxes}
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
