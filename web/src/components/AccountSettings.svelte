<script lang="ts">
  import type { AccountResponse, NewTwoFactorResponse, User } from '../../../shared/types.ts'
  import { api } from '../api.ts'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import PasswordDialog from './PasswordDialog.svelte'
  import SettingsRow from './SettingsRow.svelte'
  import TwoFactorOffDialog from './TwoFactorOffDialog.svelte'
  import TwoFactorOnDialog from './TwoFactorOnDialog.svelte'

  /** With fewer codes left it is time to get new ones. */
  const FEW_CODES = 3

  let { user }: { user: User } = $props()

  let account = $state.raw<AccountResponse | null>(null)
  let error = $state('')
  let open = $state<'password' | 'twoFactorOff' | null>(null)
  let newTwoFactor = $state.raw<NewTwoFactorResponse | null>(null)

  const attempt = async (action: () => Promise<void>) => {
    try {
      await action()
      error = ''
    } catch (reason) {
      error = session.explain(reason)
    }
  }
  const load = () => attempt(async () => void (account = await api.account()))
  void load()

  const twoFactorText = $derived.by(() => {
    if (!account) return ''
    const { twoFactor, backupCodesLeft: count } = account
    if (!twoFactor) return t('twoFactorOff')
    return t(count < FEW_CODES ? 'twoFactorNewCodes' : 'twoFactorOn', { count })
  })
  const close = () => {
    open = null
    newTwoFactor = null
  }
</script>

<h2>{t('account')}</h2>

<SettingsRow title={t('signedInAs', { name: user.username })}>
  <button onclick={() => session.signOut()}>{t('logout')}</button>
</SettingsRow>
<SettingsRow title={t('password')}>
  <button onclick={() => (open = 'password')}>{t('changePassword')}</button>
</SettingsRow>
<SettingsRow title={t('twoFactor')} text={twoFactorText}>
  {#if account?.twoFactor}
    <button aria-label={t('turnOffTwoFactor')} onclick={() => (open = 'twoFactorOff')}>
      {t('turnOff')}
    </button>
  {:else if account}
    <button
      aria-label={t('turnOnTwoFactor')}
      onclick={() => attempt(async () => void (newTwoFactor = await api.newTwoFactor()))}
    >
      {t('turnOn')}
    </button>
  {/if}
</SettingsRow>
<SettingsRow title={t('otherDevices')} text={t('otherDevicesText')}>
  <button
    onclick={() =>
      attempt(async () => {
        await api.signOutOthers()
        session.notify(t('noticeOthersSignedOut'))
      })}
  >
    {t('signOutOthers')}
  </button>
</SettingsRow>
{#if error}<p class="error" role="alert">{error}</p>{/if}

{#if open === 'password'}
  <PasswordDialog username={user.username} onclose={close} />
{:else if open === 'twoFactorOff'}
  <TwoFactorOffDialog onchange={load} onclose={close} />
{:else if newTwoFactor}
  <TwoFactorOnDialog {...newTwoFactor} onchange={load} onclose={close} />
{/if}

<style>
  h2 {
    margin-top: 40px;
    font-size: 18px;
  }
  .error {
    margin-top: 12px;
    color: var(--danger);
  }
</style>
