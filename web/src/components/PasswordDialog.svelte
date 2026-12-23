<script lang="ts">
  import { api } from '../api.ts'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import Field from './Field.svelte'
  import FormDialog from './FormDialog.svelte'
  import NewPasswordFields, { checkNewPassword } from './NewPasswordFields.svelte'

  let { username, onclose }: { username: string; onclose: () => void } = $props()

  let current = $state('')
  const value = $state({ password: '', again: '' })

  const save = async () => {
    const problem = checkNewPassword(value)
    if (problem) return problem
    try {
      await api.changePassword(value.password, current)
      session.notify(t('noticePasswordChanged'))
      onclose()
      return ''
    } catch (error) {
      return session.explain(error)
    }
  }
</script>

<FormDialog title={t('changePassword')} submitLabel={t('savePassword')} onsubmit={save} {onclose}>
  <!-- For password managers. -->
  <input hidden autocomplete="username" value={username} />
  <Field
    label={t('currentPassword')}
    type="password"
    name="current-password"
    autocomplete="current-password"
    required
    bind:value={current}
  />
  <NewPasswordFields
    {value}
    labels={{ password: t('newPassword'), again: t('newPasswordAgain') }}
  />
  <p>{t('twoFactorSignsOut')}</p>
</FormDialog>
