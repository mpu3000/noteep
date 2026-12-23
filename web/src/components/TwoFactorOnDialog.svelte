<script lang="ts">
  import type { NewTwoFactorResponse } from '../../../shared/types.ts'
  import { api } from '../api.ts'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import CopyButton from './CopyButton.svelte'
  import Field from './Field.svelte'
  import FormDialog from './FormDialog.svelte'

  interface Props extends NewTwoFactorResponse {
    onchange: () => void
    onclose: () => void
  }
  let { secret, uri, onchange, onclose }: Props = $props()

  let code = $state('')
  let password = $state('')
  let backupCodes = $state.raw<string[]>([])

  /** Drawn here, the secret must not go to any QR code service. */
  const drawQr = async () => {
    const { encode } = await import('uqr')
    const { size, data } = encode(uri, { border: 2 })
    const path = data
      .flatMap((row, y) => row.flatMap((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : [])))
      .join('')
    return { size, path }
  }

  const turnOn = async () => {
    try {
      ;({ backupCodes } = await api.turnOnTwoFactor({ secret, code, password }))
      onchange()
      return ''
    } catch (error) {
      return session.explain(error)
    }
  }

  const download = () => {
    const url = URL.createObjectURL(new Blob([`${backupCodes.join('\n')}\n`]))
    const link = document.createElement('a')
    link.href = url
    link.download = 'noteep-backup-codes.txt'
    link.click()
    URL.revokeObjectURL(url)
  }

  const close = () => {
    onclose()
    return ''
  }
</script>

{#if backupCodes.length > 0}
  <FormDialog
    title={t('backupCodes')}
    submitLabel={t('backupCodesDone')}
    onsubmit={close}
    {onclose}
    important
  >
    <p>{t('backupCodesText')}</p>
    <ul>
      {#each backupCodes as backupCode (backupCode)}<li>{backupCode}</li>{/each}
    </ul>
    {#snippet extra()}
      <CopyButton text={backupCodes.join('\n')} />
      <button type="button" onclick={download}>{t('download')}</button>
    {/snippet}
  </FormDialog>
{:else}
  <FormDialog title={t('turnOnTwoFactor')} submitLabel={t('turnOn')} onsubmit={turnOn} {onclose}>
    <p>{t('twoFactorScan')}</p>
    {#await drawQr() then { size, path }}
      <svg viewBox="0 0 {size} {size}" role="img" aria-label={t('twoFactorQr')}>
        <path d={path} />
      </svg>
    {/await}
    <p class="touch"><a href={uri}>{t('twoFactorOpen')}</a></p>
    <p>{t('twoFactorKey')} <span class="key">{secret.match(/.{4}/g)!.join(' ')}</span></p>
    <Field
      label={t('twoFactorCode')}
      name="code"
      autocomplete="one-time-code"
      inputmode="numeric"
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
{/if}

<style>
  svg {
    width: 200px;
    margin: 0 auto;
    border-radius: var(--radius);
    /* Many scanners cannot read light squares on a dark background. */
    background: #ffffff;
    fill: #000000;
  }
  .key {
    display: block;
    font-weight: 600;
    user-select: all;
  }
  ul {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px 16px;
    padding: 0;
    font-variant-numeric: tabular-nums;
    list-style: none;
  }
  /* A phone cannot scan its own screen. */
  .touch {
    display: none;
  }
  @media (pointer: coarse) {
    .touch {
      display: block;
    }
  }
</style>
