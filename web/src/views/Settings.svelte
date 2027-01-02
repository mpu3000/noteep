<script lang="ts">
  import AccentPicker from '../components/AccentPicker.svelte'
  import AccountSettings from '../components/AccountSettings.svelte'
  import DataSettings from '../components/DataSettings.svelte'
  import GesturesDialog from '../components/GesturesDialog.svelte'
  import Preference from '../components/Preference.svelte'
  import SettingsRow from '../components/SettingsRow.svelte'
  import ShortcutsDialog from '../components/ShortcutsDialog.svelte'
  import UserSettings from '../components/UserSettings.svelte'
  import { allLanguages, formatDayTime, t } from '../i18n.ts'
  import { hrefTo, SETTINGS_PARTS, type SettingsPart } from '../route.svelte.ts'
  import { settings } from '../settings.svelte.ts'
  import { BUILD_TIME, SOURCE_URL, VERSION } from '../source.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'

  let { notes, part = 'general' }: { notes: NotesStore; part?: SettingsPart | undefined } = $props()

  const parts = $derived(SETTINGS_PARTS.filter((name) => name !== 'users' || notes.user.isAdmin))
  const shown = $derived(parts.includes(part) ? part : 'general')

  /** Cards are pulled only by a finger, and a phone has no keyboard. */
  const isTouch = matchMedia('(pointer: coarse)').matches
  const canHover = matchMedia('(hover: hover)').matches

  let open = $state<'gestures' | 'shortcuts' | null>(null)
  const close = () => (open = null)
</script>

<div class="settings">
  <h1>{t('viewSettings')}</h1>
  <nav aria-label={t('viewSettings')}>
    {#each parts as name (name)}
      <a
        href={hrefTo({ name: 'settings', part: name })}
        aria-current={name === shown ? 'page' : undefined}
      >
        {t(`settings_${name}`)}
      </a>
    {/each}
  </nav>

  <section aria-label={t(`settings_${shown}`)}>
    {#if shown === 'account'}
      <AccountSettings user={notes.user} />
    {:else if shown === 'data'}
      <DataSettings {notes} />
    {:else if shown === 'users'}
      <UserSettings user={notes.user} />
    {:else}
      <SettingsRow title={t('theme')} wide><Preference name="theme" {notes} /></SettingsRow>
      <SettingsRow title={t('accent')} wide><AccentPicker {notes} /></SettingsRow>
      <SettingsRow title={t('languageLabel')}>
        <select
          aria-label={t('languageLabel')}
          value={settings.language ?? ''}
          onchange={(event) => settings.setLanguage(event.currentTarget.value || null)}
        >
          <option value="">{t('languageBrowser')}</option>
          {#each allLanguages() as { code, name } (code)}<option value={code}>{name}</option>{/each}
        </select>
      </SettingsRow>
      {#if isTouch}
        <SettingsRow title={t('swipe')} text={t('swipeText')} wide>
          <Preference name="swipe" {notes} />
        </SettingsRow>
        <SettingsRow title={t('gestures')}>
          <button onclick={() => (open = 'gestures')}>{t('shortcutsShow')}</button>
        </SettingsRow>
      {/if}
      {#if canHover}
        <SettingsRow title={t('shortcuts')}>
          <button onclick={() => (open = 'shortcuts')}>{t('shortcutsShow')}</button>
        </SettingsRow>
      {/if}
    {/if}
  </section>

  <p class="about">
    {t('version', { version: VERSION, time: formatDayTime(BUILD_TIME) })}
    <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">{t('sourceCode')}</a>
  </p>
</div>

{#if open === 'gestures'}<GesturesDialog {notes} onclose={close} />{/if}
{#if open === 'shortcuts'}<ShortcutsDialog onclose={close} />{/if}

<style>
  .settings {
    max-width: 640px;
  }
  h1 {
    font-size: 24px;
  }
  nav {
    display: flex;
    gap: 4px;
    margin: 12px 0 20px;
    border-bottom: 1px solid var(--border);
  }
  nav a {
    position: relative;
    padding: 8px 14px;
    border-radius: var(--radius) var(--radius) 0 0;
    color: var(--text-muted);
    text-align: center;
    text-decoration: none;
  }
  /* On a touch screen it would stay after a tap. */
  @media (hover: hover) {
    nav a:hover {
      background: var(--hover);
    }
  }
  nav a[aria-current] {
    color: var(--on-current);
    font-weight: 600;
  }
  /* Covers the line under all of them. */
  nav a[aria-current]::after {
    position: absolute;
    right: 8px;
    bottom: -1px;
    left: 8px;
    height: 3px;
    border-radius: 3px 3px 0 0;
    background: var(--accent);
    content: '';
  }
  /* The same as a card with a note. */
  section {
    padding: 0 16px;
    border: 1px solid var(--card-border);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--card-shadow);
  }
  select {
    padding: 8px 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: inherit;
    font: inherit;
  }
  .about {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin-top: 20px;
    color: var(--text-muted);
    font-size: 14px;
  }
  @media (max-width: 599px) {
    nav a {
      flex: auto;
      padding-inline: 0;
      white-space: nowrap;
    }
    /* Leaves room for its title. */
    select {
      max-width: 50vw;
    }
  }
  @media (pointer: coarse) {
    nav a {
      padding-block: 10px;
    }
  }
</style>
