<script lang="ts">
  import { api } from '../api.ts'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import Field from './Field.svelte'
  import FormDialog from './FormDialog.svelte'

  let { onchange, onclose }: { onchange: () => void; onclose: () => void } = $props()

  let code = $state('')
  let password = $state('')

  const turnOff = async () => {
    try {
      await api.turnOffTwoFactor({ code, password })
      session.notify(t('noticeTwoFactorOff'))
      onchange()
      onclose()
      return ''
    } catch (error) {
      return session.explain(error)
    }
  }
</script>

<FormDialog title={t('turnOffTwoFactor')} submitLabel={t('turnOff')} onsubmit={turnOff} {onclose}>
  <Field
    label={t('twoFactorCode')}
    hint={t('twoFactorOrBackup')}
    name="code"
    autocomplete="one-time-code"
    autocapitalize="none"
    spellcheck="false"
    required
    bind:value={code}
  />
  <Field
    label={t('currentPassword')}
    type="password"
    name="current-password"
    autocomplete="current-password"
    required
    bind:value={password}
  />
  <p>{t('twoFactorSignsOut')}</p>
</FormDialog>
