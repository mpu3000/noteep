<script lang="ts">
  import { MIN_PASSWORD_LENGTH } from '../../../shared/types.ts'
  import { api, errorText } from '../api.ts'
  import { t } from '../i18n.ts'
  import { SOURCE_URL } from '../source.ts'
  import { session } from '../session.svelte.ts'

  let { mode }: { mode: 'setup' | 'login' } = $props()

  const isSetup = $derived(mode === 'setup')
  let username = $state('')
  let password = $state('')
  let passwordAgain = $state('')
  let error = $state('')
  let busy = $state(false)

  const submit = async (event: SubmitEvent) => {
    event.preventDefault()
    if (isSetup && password !== passwordAgain) {
      error = t('passwordsDiffer')
      return
    }
    error = ''
    busy = true
    try {
      const { user } = await (isSetup ? api.setup : api.login)(username, password)
      session.signIn(user!)
    } catch (reason) {
      error = errorText(reason)
      busy = false
    }
  }
</script>

<main>
  <form onsubmit={submit}>
    <p class="name">noteep</p>
    <h1>{t(isSetup ? 'setupTitle' : 'loginTitle')}</h1>
    {#if isSetup}<p>{t('setupText')}</p>{/if}
    {#if session.expired}<p>{t('loginExpired')}</p>{/if}

    <label>
      {t('username')}
      <!-- svelte-ignore a11y_autofocus -->
      <input
        name="username"
        autocomplete="username"
        autocapitalize="none"
        spellcheck="false"
        required
        autofocus
        bind:value={username}
      />
    </label>
    <label>
      {t('password')}
      <input
        type="password"
        name="password"
        autocomplete={isSetup ? 'new-password' : 'current-password'}
        required
        minlength={isSetup ? MIN_PASSWORD_LENGTH : undefined}
        maxlength="256"
        aria-describedby={isSetup ? 'hint' : undefined}
        bind:value={password}
      />
    </label>
    {#if isSetup}
      <p id="hint" class="hint">{t('setupHint', { min: MIN_PASSWORD_LENGTH })}</p>
    {/if}
    {#if isSetup}
      <label>
        {t('passwordAgain')}
        <input
          type="password"
          name="password-again"
          autocomplete="new-password"
          required
          bind:value={passwordAgain}
        />
      </label>
    {/if}

    <p class="error" role="alert">{error}</p>
    <button class="primary" disabled={busy}>{t(isSetup ? 'setupSubmit' : 'loginSubmit')}</button>
  </form>
  <footer>
    <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
      {t('sourceCode')}
    </a>
  </footer>
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 100dvh;
    padding: 12vh 16px 24px;
  }
  form {
    display: grid;
    gap: 16px;
    width: 100%;
    max-width: 340px;
    margin: 0 auto;
  }
  .name {
    font-weight: 700;
  }
  h1 {
    font-size: 24px;
    line-height: 1.25;
  }
  label {
    display: grid;
    gap: 4px;
    font-size: 14px;
  }
  input {
    padding: 9px 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    font-size: 16px;
  }
  .hint {
    margin-top: -12px;
    font-size: 14px;
    color: var(--text-muted);
  }
  .error {
    color: var(--danger);
  }
  .error:empty {
    display: none;
  }
  footer {
    margin-top: 48px;
    text-align: center;
    font-size: 14px;
  }
</style>
