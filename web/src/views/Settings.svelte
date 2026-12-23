<script lang="ts">
  import AccountSettings from '../components/AccountSettings.svelte'
  import DataSettings from '../components/DataSettings.svelte'
  import UserSettings from '../components/UserSettings.svelte'
  import { languages, t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import { settings, type Theme } from '../settings.svelte.ts'
  import { SOURCE_URL } from '../source.ts'

  const themes: { value: Theme; text: string }[] = [
    { value: 'system', text: t('themeSystem') },
    { value: 'light', text: t('themeLight') },
    { value: 'dark', text: t('themeDark') },
  ]
</script>

<h1>{t('viewSettings')}</h1>

<label>
  {t('theme')}
  <select bind:value={settings.theme}>
    {#each themes as { value, text } (value)}<option {value}>{text}</option>{/each}
  </select>
</label>

<label class="check">
  <input type="checkbox" bind:checked={settings.twoOnPhone} />
  {t('twoOnPhone')}
</label>

{#if languages.length > 1}<label>
    {t('languageLabel')}
    <select
      value={settings.language ?? ''}
      onchange={(event) => settings.setLanguage(event.currentTarget.value || null)}
    >
      <option value="">{t('languageBrowser')}</option>
      {#each languages as { code, name } (code)}<option value={code}>{name}</option>{/each}
    </select>
  </label>{/if}

{#if session.notes}
  <AccountSettings user={session.notes.user} />
  <DataSettings notes={session.notes} />
  {#if session.notes.user.isAdmin}<UserSettings user={session.notes.user} />{/if}
{/if}

<p class="source">
  <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">{t('sourceCode')}</a>
</p>

<style>
  h1 {
    margin-bottom: 24px;
    font-size: 24px;
  }
  label {
    display: grid;
    gap: 4px;
    max-width: 320px;
    margin-bottom: 20px;
    font-weight: 600;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 400;
  }
  input {
    flex: none;
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--text);
  }
  select {
    padding: 9px 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: inherit;
    font: inherit;
    font-weight: 400;
  }
  .source {
    margin-top: 40px;
  }
</style>
