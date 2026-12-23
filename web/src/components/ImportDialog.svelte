<script lang="ts">
  import { t } from '../i18n.ts'
  import type { TakeoutImport } from '../import/takeout.svelte.ts'
  import { session } from '../session.svelte.ts'
  import FormDialog from './FormDialog.svelte'

  let { job, onclose }: { job: TakeoutImport; onclose: () => void } = $props()

  /** The second click of a double click on "Import" would land on "Stop". */
  const DOUBLE_CLICK_MS = 700
  let started = 0

  const start = () => {
    if (job.total === 0) return finish()
    started = Date.now()
    job.run().catch((error: unknown) => session.explain(error))
    return ''
  }
  const stop = () => {
    if (Date.now() - started > DOUBLE_CLICK_MS) job.stop()
    return ''
  }
  const finish = () => {
    onclose()
    return ''
  }
</script>

{#if job.phase === 'ready'}
  <FormDialog
    title={t('importTitle')}
    submitLabel={t(job.total > 0 ? 'importStart' : 'done')}
    onsubmit={start}
    {onclose}
  >
    <dl>
      <dt>{t('importNotes')}</dt>
      <dd>{job.total - job.incomplete}</dd>
      <dt>{t('importImages')}</dt>
      <dd>{job.images}</dd>
      {#if job.incomplete > 0}
        <dt>{t('importIncomplete')}</dt>
        <dd>{job.incomplete}</dd>
      {/if}
      {#if job.alreadyHere > 0}
        <dt>{t('importHere')}</dt>
        <dd>{job.alreadyHere}</dd>
      {/if}
      {#if job.inTrash > 0}
        <dt>{t('importTrash')}</dt>
        <dd>{job.inTrash}</dd>
      {/if}
    </dl>
  </FormDialog>
{:else if job.phase === 'running'}
  <FormDialog
    title={t('importRunning')}
    submitLabel={t('importStop')}
    onsubmit={stop}
    {onclose}
    important
  >
    <progress max={job.total} value={job.done} aria-label={t('importRunning')}></progress>
    <p>{t('importProgress', { done: job.done, total: job.total })}</p>
    <p>{t('importKeepOpen')}</p>
  </FormDialog>
{:else}
  <FormDialog
    title={t(job.stopped ? 'importStopped' : 'importFinished')}
    submitLabel={t('done')}
    onsubmit={finish}
    {onclose}
    important
  >
    {#if job.error}<p>{job.error}</p>{/if}
    <p>{t('importResult', { count: job.imported })}</p>
    {#if job.completed > 0}<p>{t('importCompleted', { count: job.completed })}</p>{/if}
    {#if job.stopped}<p>{t('importAgain')}</p>{/if}
    {#if job.problems.length > 0}
      <p>{t('importProblems')}</p>
      <ul>
        {#each job.problems as { title, text }, i (i)}<li>
            <strong>{title}</strong>
            {text}
          </li>{/each}
      </ul>
    {/if}
  </FormDialog>
{/if}

<style>
  dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 6px 24px;
    margin: 0;
  }
  dd {
    margin: 0;
    font-weight: 600;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  progress {
    width: 100%;
    accent-color: var(--text);
  }
  p {
    overflow-wrap: anywhere;
  }
  ul {
    display: grid;
    gap: 6px;
    max-height: 40vh;
    padding: 0;
    overflow-y: auto;
    font-size: 14px;
    list-style: none;
    overflow-wrap: anywhere;
  }
</style>
