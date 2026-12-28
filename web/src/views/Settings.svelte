<script lang="ts">
  import type { NotesStore } from '../store/notes.svelte.ts'
  import AccountSettings from '../components/AccountSettings.svelte'
  import DataSettings from '../components/DataSettings.svelte'
  import SettingsRow from '../components/SettingsRow.svelte'
  import Preference from '../components/Preference.svelte'
  import GesturesDialog from '../components/GesturesDialog.svelte'
  import ShortcutsDialog from '../components/ShortcutsDialog.svelte'
  import { formatDayTime, languages, t } from '../i18n.ts'
  import { hrefTo } from '../route.svelte.ts'
  import { settings } from '../settings.svelte.ts'
  import { BUILD_TIME, SOURCE_URL, VERSION } from '../source.ts'

  let { notes }: { notes: NotesStore } = $props()

  let shortcutsOpen = $state(false)
  let gesturesOpen = $state(false)
</script>

<h1>{t('viewSettings')}</h1>

<section aria-labelledby="device">
  <h2 id="device">{t('thisDevice')}</h2>
  <SettingsRow title={t('theme')} wide><Preference name="theme" {notes} /></SettingsRow>
  {#if languages.length > 1}
    <SettingsRow title={t('languageLabel')}>
      <select
        aria-label={t('languageLabel')}
        value={settings.language ?? ''}
        onchange={(event) => settings.setLanguage(event.currentTarget.value || null)}
      >
        <option value="">{t('languageBrowser')}</option>
        {#each languages as { code, name } (code)}<option value={code}>{name}</option>{/each}
      </select>
    </SettingsRow>
  {/if}
</section>

<section aria-labelledby="notes">
  <h2 id="notes">{t('notesSettings')}</h2>
  <SettingsRow title={t('swipe')} text={t('swipeText')}>
    <Preference name="swipe" {notes} />
  </SettingsRow>
  <div class="gestures">
    <SettingsRow title={t('gestures')}>
      <button onclick={() => (gesturesOpen = true)}>{t('shortcutsShow')}</button>
    </SettingsRow>
  </div>
  <div class="keys">
    <SettingsRow title={t('shortcuts')}>
      <button onclick={() => (shortcutsOpen = true)}>{t('shortcutsShow')}</button>
    </SettingsRow>
  </div>
</section>

<AccountSettings user={notes.user} />
<DataSettings {notes} />

{#if notes.user.isAdmin}
  <section aria-labelledby="server">
    <h2 id="server">{t('server')}</h2>
    <SettingsRow title={t('users')} text={t('usersText')}>
      <a class="button" href={hrefTo({ name: 'users' })}>{t('manageUsers')}</a>
    </SettingsRow>
  </section>
{/if}

<p class="about">
  {t('version', { version: VERSION, time: formatDayTime(BUILD_TIME) })}
  <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">{t('sourceCode')}</a>
</p>

{#if gesturesOpen}<GesturesDialog {notes} onclose={() => (gesturesOpen = false)} />{/if}
{#if shortcutsOpen}<ShortcutsDialog onclose={() => (shortcutsOpen = false)} />{/if}

<style>
  /* A phone has no keyboard to use them with. */
  @media not (hover: hover) {
    .keys {
      display: none;
    }
  }
  @media not (pointer: coarse) {
    .gestures {
      display: none;
    }
  }
  h1 {
    font-size: 24px;
  }
  /* Also those inside the components. */
  h1 ~ :global(section) {
    margin-top: 32px;
  }
  h1 ~ :global(section h2) {
    font-size: 18px;
  }
  select {
    padding: 8px 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: inherit;
    font: inherit;
  }
  .button {
    padding: 7px 14px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    color: inherit;
    text-decoration: none;
  }
  .button:hover {
    background: var(--hover);
  }
  .about {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin-top: 32px;
    color: var(--text-muted);
    font-size: 14px;
  }
</style>
