<script lang="ts">
  import { api } from '../api.ts'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import SettingsRow from './SettingsRow.svelte'

  let { notes }: { notes: NotesStore } = $props()

  let input: HTMLInputElement
  let busy = $state(false)
  let error = $state('')

  const open = async (files: File[]) => {
    if (files.length === 0) return
    busy = true
    error = ''
    try {
      // Only a few people import, and only once.
      const { ImportError, TakeoutImport } = await import('../import/takeout.svelte.ts')
      try {
        session.importJob = await TakeoutImport.open(files, notes)
      } catch (reason) {
        error = reason instanceof ImportError ? reason.message : session.explain(reason)
      }
    } catch {
      error = t('error_network')
    }
    busy = false
  }

  const download = async () => {
    error = ''
    if (!(await notes.saveEverything())) {
      error = t('exportUnsaved')
      return
    }
    try {
      // The browser would download an error as if it were the file.
      await api.account()
    } catch (reason) {
      error = session.explain(reason)
      return
    }
    const link = document.createElement('a')
    link.href = '/api/export'
    link.download = ''
    link.click()
  }
</script>

<section aria-labelledby="data">
  <h2 id="data">{t('data')}</h2>
  <SettingsRow title={t('importTitle')} text={t('importText')}>
    <button disabled={busy} onclick={() => input.click()}>
      {t(busy ? 'importReading' : 'importChoose')}
    </button>
  </SettingsRow>
  <SettingsRow title={t('export')} text={t('exportText')}>
    <button onclick={download}>{t('exportDownload')}</button>
  </SettingsRow>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <input
    bind:this={input}
    hidden
    type="file"
    accept=".zip,application/zip"
    multiple
    aria-label={t('importChoose')}
    onchange={() => {
      void open([...(input.files ?? [])])
      // The same file can be chosen again.
      input.value = ''
    }}
  />
</section>

<style>
  h2 {
    margin-top: 40px;
    font-size: 18px;
  }
  .error {
    max-width: 620px;
    margin-top: 12px;
    color: var(--danger);
  }
</style>
