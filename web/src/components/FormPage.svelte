<script lang="ts">
  import type { Snippet } from 'svelte'
  import { checkFields } from '../check-fields.ts'
  import { t } from '../i18n.ts'
  import { SOURCE_URL } from '../source.ts'

  interface Props {
    title: string
    submitLabel: string
    /** Returns a message to show, an empty one means success. */
    onsubmit: () => Promise<string>
    children: Snippet
    /** Below the button. */
    extra?: Snippet
  }
  let { title, submitLabel, onsubmit, children, extra }: Props = $props()

  let error = $state('')
  let busy = $state(false)

  const submit = async (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    event.preventDefault()
    error = checkFields(event.currentTarget)
    if (error) return
    busy = true
    error = await onsubmit()
    busy = false
  }
</script>

<main>
  <form novalidate onsubmit={submit}>
    <p class="name">noteep</p>
    <h1>{title}</h1>
    {@render children()}
    <p class="error" role="alert">{error}</p>
    <button class="primary" disabled={busy}>{submitLabel}</button>
    {@render extra?.()}
  </form>
  <footer>
    <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
      {t('sourceCode')}
    </a>
  </footer>
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 100dvh;
    padding: 12vh 16px 24px;
  }
  form {
    display: grid;
    gap: 16px;
    width: 100%;
    max-width: 340px;
    margin: 0 auto;
  }
  .name {
    font-weight: 700;
  }
  h1 {
    font-size: 24px;
    line-height: 1.25;
  }
  .error {
    color: var(--danger);
  }
  .error:empty {
    display: none;
  }
  footer {
    margin-top: 48px;
    text-align: center;
    font-size: 14px;
  }
</style>
