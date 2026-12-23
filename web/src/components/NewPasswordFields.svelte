<script lang="ts" module>
  import { t } from '../i18n.ts'

  export interface NewPassword {
    password: string
    again: string
  }

  export const checkNewPassword = ({ password, again }: NewPassword): string =>
    password === again ? '' : t('passwordsDiffer')
</script>

<script lang="ts">
  import { MIN_PASSWORD_LENGTH } from '../../../shared/types.ts'
  import Field from './Field.svelte'

  let { value, labels }: { value: NewPassword; labels: { password: string; again: string } } =
    $props()
</script>

<Field
  label={labels.password}
  hint={t('setupHint', { min: MIN_PASSWORD_LENGTH })}
  type="password"
  name="password"
  autocomplete="new-password"
  required
  minlength={MIN_PASSWORD_LENGTH}
  bind:value={value.password}
/>
<Field
  label={labels.again}
  type="password"
  name="password-again"
  autocomplete="new-password"
  required
  bind:value={value.again}
/>
