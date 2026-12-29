<script lang="ts">
  import { showAccent } from './accent.ts'
  import ConfirmDialog from './components/ConfirmDialog.svelte'
  import ImportDialog from './components/ImportDialog.svelte'
  import { confirmation } from './confirm.svelte.ts'
  import { t } from './i18n.ts'
  import { session } from './session.svelte.ts'
  import Auth from './views/Auth.svelte'
  import NewPassword from './views/NewPassword.svelte'
  import Notes from './views/Notes.svelte'

  void session.load()

  $effect(() => {
    // Until the notes are here, the color from the last time is shown.
    if (session.view === 'notes' && session.notes?.loaded) {
      showAccent(session.notes.preferences.accent ?? null)
    } else if (session.view === 'login') showAccent(null)
  })
</script>

{#if session.view === 'notes' && session.notes}
  <Notes notes={session.notes} />
  {#if session.importJob}
    <ImportDialog job={session.importJob} onclose={() => (session.importJob = null)} />
  {/if}
{:else if session.view === 'setup' || session.view === 'login'}
  {#key session.view}
    <Auth mode={session.view} />
  {/key}
{:else if session.view === 'newPassword' && session.user}
  <NewPassword user={session.user} />
{:else if session.view === 'unreachable'}
  <main class="message">
    <p>{t('loadFailed')}</p>
    <button class="primary" onclick={() => session.load()}>{t('tryAgain')}</button>
  </main>
{:else}
  <main class="message late"><p>{t('loading')}</p></main>
{/if}

{#if confirmation.question}<ConfirmDialog question={confirmation.question} />{/if}

<style>
  .message {
    display: grid;
    justify-items: center;
    gap: 8px;
    padding: 20vh 16px;
  }
</style>
