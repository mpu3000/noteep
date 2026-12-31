<script lang="ts">
  import type { AccountSummary, User } from '../../../shared/types.ts'
  import { api } from '../api.ts'
  import { checkFields } from '../check-fields.ts'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import CopyButton from './CopyButton.svelte'
  import Field from './Field.svelte'
  import FormDialog from './FormDialog.svelte'
  import Popover from './Popover.svelte'
  import SettingsRow from './SettingsRow.svelte'

  let { user: me }: { user: User } = $props()

  let users = $state.raw<AccountSummary[]>([])
  let error = $state('')
  let newName = $state('')
  /** Shown only once, the server keeps no readable copy. */
  let temporary = $state.raw<{ name: string; password: string } | null>(null)

  interface Change {
    title: string
    text: string
    danger?: boolean
    run: (password: string) => Promise<void>
  }
  /** Waits for the password of the admin. */
  let change = $state.raw<Change | null>(null)
  let ownPassword = $state('')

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

  const add = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    event.preventDefault()
    error = checkFields(event.currentTarget)
    if (error) return
    void attempt(async () => {
      const name = newName.trim().toLowerCase()
      const { password } = await api.createUser(name)
      temporary = { name, password }
      newName = ''
    })
  }

  const resetPassword = ({ id, username: name }: User) => {
    change = {
      title: t('resetPassword'),
      text: t('resetPasswordConfirm', { name }),
      run: async (password) => {
        const result = await api.resetPassword(id, password)
        temporary = { name, password: result.password }
      },
    }
  }

  const turnOffTwoFactor = ({ id, username: name }: User) => {
    change = {
      title: t('turnOffTwoFactorOf'),
      text: t('turnOffTwoFactorConfirm', { name }),
      run: async (password) => {
        await api.turnOffTwoFactorOf(id, password)
        session.notify(t('noticeUserTwoFactorOff', { name }))
      },
    }
  }

  const remove = ({ id, username: name }: User) => {
    change = {
      title: t('deleteAccount'),
      text: t('deleteUserConfirm', { name }),
      danger: true,
      run: async (password) => {
        await api.deleteUser(id, password)
        session.notify(t('noticeUserDeleted', { name }))
      },
    }
  }

  const confirm = async () => {
    try {
      await change!.run(ownPassword)
    } catch (reason) {
      return session.explain(reason)
    }
    closeChange()
    void attempt(async () => {})
    return ''
  }

  const closeChange = () => {
    change = null
    ownPassword = ''
  }

  const close = () => {
    temporary = null
    return ''
  }
</script>

{#snippet action(text: string, close: () => void, run: () => void, danger = false)}
  <button
    class={['item', { danger }]}
    onclick={() => {
      close()
      run()
    }}
  >
    {text}
  </button>
{/snippet}

{#each users as user (user.id)}
  <SettingsRow
    title={user.id === me.id ? `${user.username} (${t('you')})` : user.username}
    text={about(user)}
  >
    {#if user.id !== me.id}
      <Popover icon="more" atEnd label={t('actionsFor', { name: user.username })}>
        {#snippet children(close)}
          {@render action(t('resetPassword'), close, () => resetPassword(user))}
          {#if user.twoFactor}
            {@render action(t('turnOffTwoFactorOf'), close, () => turnOffTwoFactor(user))}
          {/if}
          {@render action(t('deleteAccount'), close, () => remove(user), true)}
        {/snippet}
      </Popover>
    {/if}
  </SettingsRow>
{/each}
<form novalidate onsubmit={add}>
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

{#if change}
  <FormDialog
    title={change.title}
    submitLabel={change.title}
    danger={change.danger}
    onsubmit={confirm}
    onclose={closeChange}
  >
    <p>{change.text}</p>
    <Field
      label={t('yourPassword')}
      type="password"
      name="current-password"
      autocomplete="current-password"
      required
      bind:value={ownPassword}
    />
  </FormDialog>
{/if}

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
  form {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    padding: 14px 0;
    border-top: 1px solid var(--border);
  }
  form > :global(div) {
    flex: 1;
  }
  form button {
    white-space: nowrap;
    padding: 9px 14px;
    border-color: var(--border-strong);
  }
  .error {
    padding: 0 0 14px;
    color: var(--danger);
  }
  .password {
    font-size: 18px;
    font-weight: 600;
    user-select: all;
  }
</style>
