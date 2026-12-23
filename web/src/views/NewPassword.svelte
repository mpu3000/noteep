<script lang="ts">
  import type { User } from '../../../shared/types.ts'
  import { api } from '../api.ts'
  import FormPage from '../components/FormPage.svelte'
  import NewPasswordFields, { checkNewPassword } from '../components/NewPasswordFields.svelte'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'

  let { user }: { user: User } = $props()

  const value = $state({ password: '', again: '' })

  const save = async () => {
    const problem = checkNewPassword(value)
    if (problem) return problem
    try {
      await api.changePassword(value.password)
      session.signIn({ ...user, mustChangePassword: false })
      return ''
    } catch (error) {
      return session.explain(error)
    }
  }
</script>

<FormPage title={t('newPasswordTitle')} submitLabel={t('savePassword')} onsubmit={save}>
  <p>{t('newPasswordText', { name: user.username })}</p>
  <!-- For password managers. -->
  <input hidden autocomplete="username" value={user.username} />
  <NewPasswordFields
    {value}
    labels={{ password: t('newPassword'), again: t('newPasswordAgain') }}
  />
</FormPage>
