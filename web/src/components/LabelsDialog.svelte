<script lang="ts">
  import { onMount } from 'svelte'
  import { MAX_LABEL_LENGTH, type LabelIcon } from '../../../shared/types.ts'
  import { confirmation } from '../confirm.svelte.ts'
  import { t } from '../i18n.ts'
  import { cleanLabel } from '../labels.ts'
  import { route } from '../route.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import { session } from '../session.svelte.ts'
  import Icon from './Icon.svelte'
  import IconPicker from './IconPicker.svelte'
  import Popover from './Popover.svelte'

  let { notes, onclose }: { notes: NotesStore; onclose: () => void } = $props()

  let dialog: HTMLDialogElement
  onMount(() => dialog.showModal())

  const setIcon = async (label: string, icon: LabelIcon) => {
    if (icon === notes.labelIcon(label)) return
    try {
      await notes.setLabelIcon(label, icon)
    } catch (error) {
      session.notify(session.explain(error))
    }
  }

  const keep = async (from: string, to: string | null) => {
    if (!notes.isLabelKept(from)) return
    try {
      if (to) await notes.keepLabel(to, true)
      await notes.keepLabel(from, false)
    } catch (error) {
      session.notify(session.explain(error))
    }
  }

  const change = (from: string, to: string | null) => {
    void keep(from, to)
    // A label joined with another one takes its icon, unless that one has none.
    if (to && notes.labelIcon(to) === 'label') void setIcon(to, notes.labelIcon(from))
    void setIcon(from, 'label')
    notes.changeLabel(from, to)
    if (route.view.name !== 'label' || route.view.label !== from) return
    route.go(to ? { name: 'label', label: to } : { name: 'notes' })
  }

  const rename = async (input: HTMLInputElement, from: string) => {
    const others = notes.labels.filter((label) => label !== from)
    const to = cleanLabel(input.value, others)
    const revert = () => (input.value = from)
    if (!to || to === from) return revert()
    // Joined labels cannot be told apart again.
    const question = t('mergeLabelConfirm', { from, to })
    if (others.includes(to) && !(await confirmation.ask(question, t('mergeLabel')))) return revert()
    change(from, to)
  }

  /** Leaving a field saves it, so closing the window must leave it too. */
  const close = () => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    dialog.close()
  }

  const remove = async (label: string) => {
    const question = t('deleteLabelConfirm', { label })
    if (await confirmation.ask(question, t('removeLabel'))) change(label, null)
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  aria-label={t('editLabels')}
  {onclose}
  oncancel={(event) => {
    event.preventDefault()
    close()
  }}
  onclick={(event) => {
    if (event.target === dialog) close()
  }}
>
  <div class="content">
    <div class="top">
      <h2>{t('editLabels')}</h2>
      <button class="icon" aria-label={t('close')} title={t('close')} onclick={close}>
        <Icon name="close" />
      </button>
    </div>
    {#each notes.labels as label (label)}
      <div class="label">
        <Popover icon={notes.labelIcon(label)} label={t('labelIcon', { label })}>
          <IconPicker value={notes.labelIcon(label)} onchange={(icon) => setIcon(label, icon)} />
        </Popover>
        <input
          value={label}
          aria-label={t('renameLabel', { label })}
          maxlength={MAX_LABEL_LENGTH}
          onchange={(event) => rename(event.currentTarget, label)}
          onkeydown={(event) => {
            if (event.key !== 'Enter' || event.isComposing) return
            // The same key press would also answer the question that may follow.
            event.preventDefault()
            event.currentTarget.blur()
          }}
        />
        <button
          class="icon"
          aria-label={t('deleteLabel', { label })}
          title={t('deleteLabel', { label })}
          onclick={() => remove(label)}
        >
          <Icon name="trash" />
        </button>
      </div>
    {:else}
      <p>{t('noLabels')}</p>
    {/each}
  </div>
</dialog>

<style>
  dialog {
    width: min(440px, calc(100vw - 32px));
    max-height: calc(100dvh - 32px);
    margin: auto;
    padding: 0;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 45%);
  }
  .content {
    display: grid;
    gap: 8px;
    padding: 12px 12px 20px;
  }
  .top,
  .label {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  h2 {
    flex: 1;
    padding-left: 8px;
    font-size: 18px;
  }
  input {
    flex: 1;
    min-width: 0;
    padding: 7px 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
  }
  p {
    color: var(--text-muted);
  }
</style>
