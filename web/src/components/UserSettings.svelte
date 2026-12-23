<script lang="ts">
  import type { AccountSummary, User } from '../../../shared/types.ts'
  import { api } from '../api.ts'
  import { confirmation } from '../confirm.svelte.ts'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import CopyButton from './CopyButton.svelte'
  import Field from './Field.svelte'
  import FormDialog from './FormDialog.svelte'
  import SettingsRow from './SettingsRow.svelte'

  let { user: me }: { user: User } = $props()

  let users = $state.raw<AccountSummary[]>([])
  let error = $state('')
  let newName = $state('')
  /** Shown only once, the server keeps no readable copy. */
  let temporary = $state.raw<{ name: string; password: string } | null>(null)

  const attempt = async (action: () => Promise<void>) => {
    error = ''
    try {
      await action()
      users = await api.users()
    } catch (reason) {
      error = session.explain(reason)
    }
  }
  void attempt(async () => {})

  const about = ({ mustChangePassword, twoFactor }: AccountSummary) =>
    [mustChangePassword && t('userTemporary'), twoFactor && t('userTwoFactor')]
      .filter((text) => text !== false)
      .join('. ')

  const add = (event: SubmitEvent) => {
    event.preventDefault()
    void attempt(async () => {
      const name = newName.trim().toLowerCase()
      const { password } = await api.createUser(name)
      temporary = { name, password }
      newName = ''
    })
  }

  const resetPassword = async ({ id, username: name }: User) => {
    if (!(await confirmation.ask(t('resetPasswordConfirm', { name }), t('resetPassword')))) return
    void attempt(async () => {
      const { password } = await api.resetPassword(id)
      temporary = { name, password }
    })
  }

  const turnOffTwoFactor = async ({ id, username: name }: User) => {
    const question = t('turnOffTwoFactorConfirm', { name })
    if (!(await confirmation.ask(question, t('turnOffTwoFactorOf')))) return
    void attempt(async () => {
      await api.turnOffTwoFactorOf(id)
      session.notify(t('noticeUserTwoFactorOff', { name }))
    })
  }

  const remove = async ({ id, username: name }: User) => {
    if (!(await confirmation.ask(t('deleteUserConfirm', { name }), t('deleteAccount')))) return
    void attempt(async () => {
      await api.deleteUser(id)
      session.notify(t('noticeUserDeleted', { name }))
    })
  }

  const close = () => {
    temporary = null
    return ''
  }
</script>

<section aria-labelledby="users">
  <h2 id="users">{t('users')}</h2>
  {#each users as user (user.id)}
    <SettingsRow
      title={user.id === me.id ? `${user.username} (${t('you')})` : user.username}
      text={about(user)}
    >
      {#if user.id !== me.id}
        <button onclick={() => resetPassword(user)}>{t('resetPassword')}</button>
        {#if user.twoFactor}
          <button onclick={() => turnOffTwoFactor(user)}>{t('turnOffTwoFactorOf')}</button>
        {/if}
        <button onclick={() => remove(user)}>{t('deleteUser')}</button>
      {/if}
    </SettingsRow>
  {/each}
  <form onsubmit={add}>
    <Field
      label={t('newUser')}
      name="new-user"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      placeholder={t('username')}
      maxlength={32}
      required
      bind:value={newName}
    />
    <button>{t('addUser')}</button>
  </form>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

{#if temporary}
  <FormDialog
    title={t('temporaryPassword')}
    submitLabel={t('done')}
    onsubmit={close}
    onclose={close}
    important
  >
    <p>{t('temporaryPasswordText', { name: temporary.name })}</p>
    <p class="password">{temporary.password}</p>
    {#snippet extra()}<CopyButton text={temporary!.password} />{/snippet}
  </FormDialog>
{/if}

<style>
  h2 {
    margin-top: 40px;
    font-size: 18px;
  }
  form {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    max-width: 620px;
    margin-top: 16px;
  }
  form button {
    white-space: nowrap;
    padding: 9px 14px;
    border-color: var(--border-strong);
  }
  .error {
    margin-top: 12px;
    color: var(--danger);
  }
  .password {
    font-size: 18px;
    font-weight: 600;
    user-select: all;
  }
</style>
