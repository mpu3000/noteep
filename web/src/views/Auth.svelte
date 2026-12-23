<script lang="ts">
  import { api, ApiError, errorText } from '../api.ts'
  import Field from '../components/Field.svelte'
  import FormPage from '../components/FormPage.svelte'
  import NewPasswordFields, { checkNewPassword } from '../components/NewPasswordFields.svelte'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'

  let { mode }: { mode: 'setup' | 'login' } = $props()

  let username = $state('')
  let password = $state('')
  const newPassword = $state({ password: '', again: '' })

  /** The password was right and the account uses 2FA. */
  let needsCode = $state(false)
  let useBackup = $state(false)
  let code = $state('')
  let trustDevice = $state(false)

  const setup = async () => {
    const problem = checkNewPassword(newPassword)
    if (problem) return problem
    try {
      const { user } = await api.setup(username, newPassword.password)
      session.signIn(user!)
      return ''
    } catch (error) {
      return errorText(error)
    }
  }

  const login = async () => {
    try {
      const second = needsCode ? { code, trustDevice } : undefined
      const { user } = await api.login(username, password, second)
      session.signIn(user!)
      return ''
    } catch (error) {
      if (error instanceof ApiError && error.code === 'code_required') {
        needsCode = true
        return ''
      }
      code = ''
      return errorText(error)
    }
  }

  const back = () => {
    needsCode = false
    useBackup = false
    code = ''
    password = ''
  }
</script>

{#snippet usernameField()}
  <!-- svelte-ignore a11y_autofocus -->
  <Field
    label={t('username')}
    name="username"
    autocomplete="username"
    autocapitalize="none"
    spellcheck="false"
    required
    autofocus
    bind:value={username}
  />
{/snippet}

{#if mode === 'setup'}
  <FormPage title={t('setupTitle')} submitLabel={t('setupSubmit')} onsubmit={setup}>
    <p>{t('setupText')}</p>
    {@render usernameField()}
    <NewPasswordFields
      value={newPassword}
      labels={{ password: t('password'), again: t('passwordAgain') }}
    />
  </FormPage>
{:else if needsCode}
  <FormPage title={t('loginCodeTitle')} submitLabel={t('loginSubmit')} onsubmit={login}>
    <p>{t(useBackup ? 'loginBackupText' : 'loginCodeText')}</p>
    {#key useBackup}
      <!-- svelte-ignore a11y_autofocus -->
      <Field
        label={t(useBackup ? 'backupCode' : 'code')}
        name="code"
        autocomplete={useBackup ? 'off' : 'one-time-code'}
        inputmode={useBackup ? 'text' : 'numeric'}
        autocapitalize="none"
        spellcheck="false"
        required
        autofocus
        bind:value={code}
      />
    {/key}
    <label class="check">
      <input type="checkbox" bind:checked={trustDevice} />
      {t('trustDevice')}
    </label>
    {#snippet extra()}
      <div class="buttons">
        <button
          type="button"
          onclick={() => {
            useBackup = !useBackup
            code = ''
          }}
        >
          {t(useBackup ? 'useAppCode' : 'useBackupCode')}
        </button>
        <button type="button" onclick={back}>{t('back')}</button>
      </div>
    {/snippet}
  </FormPage>
{:else}
  <FormPage title={t('loginTitle')} submitLabel={t('loginSubmit')} onsubmit={login}>
    {#if session.expired}<p>{t('loginExpired')}</p>{/if}
    {@render usernameField()}
    <Field
      label={t('password')}
      type="password"
      name="password"
      autocomplete="current-password"
      required
      bind:value={password}
    />
  </FormPage>
{/if}

<style>
  .check {
    display: flex;
    align-items: flex-start;
    gap: 10px;
  }
  .check input {
    flex: none;
    width: 16px;
    height: 16px;
    margin: 4px 0 0;
    accent-color: var(--text);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    margin: 0 -14px;
  }
</style>
