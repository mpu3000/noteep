<script lang="ts">
  import { tick } from 'svelte'
  import { MAX_LABEL_LENGTH } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import { cleanLabel } from '../labels.ts'
  import { hrefTo } from '../route.svelte.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon from './Icon.svelte'

  /** The space under labels in the menu. It offers a new one, which is then written right there. */
  let { notes }: { notes: NotesStore } = $props()

  let writing = $state(false)
  let text = $state('')
  let busy = false
  let row: HTMLElement

  /** Returns null when the server did not save it. The text then stays, so nothing is lost. */
  const save = async (): Promise<string | null> => {
    const label = cleanLabel(text, notes.labels)
    if (busy) return null
    busy = true
    try {
      if (label && !notes.labels.includes(label)) await notes.keepLabel(label, true)
      writing = false
      return label
    } catch (error) {
      session.notify(session.explain(error))
      return null
    } finally {
      busy = false
    }
  }

  const submit = async (event: SubmitEvent) => {
    event.preventDefault()
    const label = await save()
    if (!label) return
    await tick()
    // Labels are sorted, so this shows where it is.
    const href = hrefTo({ name: 'label', label })
    const links = row.closest('nav')!.querySelectorAll('a')
    ;[...links].find((link) => link.getAttribute('href') === href)?.focus()
  }

  const cancel = async () => {
    writing = false
    await tick()
    row.querySelector('button')?.focus()
  }
</script>

<div class={{ writing }} bind:this={row}>
  {#if writing}
    <form onsubmit={submit}>
      <Icon name="label" />
      <input
        type="text"
        aria-label={t('newLabel')}
        placeholder={t('newLabel')}
        maxlength={MAX_LABEL_LENGTH}
        enterkeyhint="done"
        bind:value={text}
        {@attach (input) => input.focus()}
        onblur={(event) => {
          // Leaving saves it like everywhere else, but going to another window is not leaving.
          if (writing && document.activeElement !== event.currentTarget) void save()
        }}
        onkeydown={(event) => {
          if (event.key !== 'Escape' || event.isComposing) return
          event.preventDefault()
          event.stopPropagation()
          void cancel()
        }}
      />
    </form>
  {:else}
    <button
      class={{ always: notes.labels.length === 0 }}
      aria-label={t('newLabel')}
      title={t('newLabel')}
      onclick={() => {
        text = ''
        writing = true
      }}
    >
      <Icon name="add" />
    </button>
  {/if}
</div>

<style>
  .writing {
    margin-bottom: 16px;
  }
  /* A line across the menu with a plus in the middle. */
  button {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 24px;
    min-height: 0;
    padding: 0 12px;
    border: 0;
    background: none;
    color: var(--text-muted);
    opacity: 0;
    transition: opacity 120ms;
  }
  button:hover,
  button:focus-visible,
  .always {
    background: none;
    opacity: 1;
  }
  button:hover {
    color: var(--text);
  }
  button::before,
  button::after {
    flex: 1;
    border-top: 1px solid var(--border-strong);
    content: '';
  }
  button :global(svg) {
    width: 18px;
    height: 18px;
  }
  /* The same as a label, which it is about to be. */
  form {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 42px;
    padding: 0 12px;
    border-radius: var(--radius);
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }
  form :global(svg) {
    flex: none;
  }
  input {
    flex: 1;
    align-self: stretch;
    min-width: 0;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
  }
  /* Nothing to point with, so the line is always there. */
  @media (hover: none), (pointer: coarse) {
    button {
      /* Reaches a little over the rows around it. */
      height: 44px;
      margin-block: -6px;
      opacity: 1;
    }
    button::before,
    button::after {
      border-color: var(--border);
    }
    form {
      min-height: 48px;
    }
  }
</style>
