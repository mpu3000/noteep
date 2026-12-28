<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { MAX_COLOR_NAME_LENGTH, MAX_LABEL_LENGTH, type LabelIcon } from '../../../shared/types.ts'
  import { confirmation } from '../confirm.svelte.ts'
  import { t } from '../i18n.ts'
  import { cleanLabel } from '../labels.ts'
  import { hrefTo, route, type View } from '../route.svelte.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon from './Icon.svelte'
  import IconPicker from './IconPicker.svelte'
  import Popover from './Popover.svelte'

  /** Heading of an open label or color. Its name is changed right in its place. */
  interface Props {
    notes: NotesStore
    view: Extract<View, { name: 'label' | 'color' }>
  }
  let { notes, view }: Props = $props()

  const isLabel = $derived(view.name === 'label')
  const name = $derived(view.name === 'label' ? view.label : notes.colorName(view.color))
  /** A color without a name has an empty field. */
  const ownName = $derived(
    view.name === 'label' ? view.label : (notes.colorNames[view.color] ?? ''),
  )
  const editable = $derived(view.name === 'color' || notes.labels.includes(view.label))

  let editing = $state(false)
  let text = $state('')
  /** Something is being asked or saved, so leaving the field means nothing. */
  let busy = false
  let row: HTMLElement

  const address = $derived(hrefTo(view))
  $effect(() => {
    void address
    untrack(() => (editing = false))
  })

  const report = async (action: () => Promise<void>): Promise<boolean> => {
    try {
      await action()
      return true
    } catch (error) {
      session.notify(session.explain(error))
      return false
    }
  }

  const setIcon = async (label: string, icon: LabelIcon) => {
    if (icon !== notes.labelIcon(label)) await report(() => notes.setLabelIcon(label, icon))
  }

  /** Returns false when nothing has changed, because the server could not save it. */
  const changeLabel = async (from: string, to: string | null): Promise<boolean> => {
    if (notes.isLabelKept(from)) {
      const isSaved = await report(async () => {
        if (to) await notes.keepLabel(to, true)
        await notes.keepLabel(from, false)
      })
      if (!isSaved) return false
    }
    // A label joined with another one takes its icon, unless that one has none.
    if (to && notes.labelIcon(to) === 'label') void setIcon(to, notes.labelIcon(from))
    void setIcon(from, 'label')
    notes.changeLabel(from, to)
    if (route.view.name === 'label' && route.view.label === from) {
      route.go(to ? { name: 'label', label: to } : { name: 'notes' })
    }
    return true
  }

  /** Returns false when the old name stays. */
  const renameLabel = async (from: string): Promise<boolean> => {
    const others = notes.labels.filter((label) => label !== from)
    const to = cleanLabel(text, others)
    if (!to || to === from) return true
    // Joined labels cannot be told apart again.
    const question = t('mergeLabelConfirm', { from, to })
    if (others.includes(to) && !(await confirmation.ask(question, t('mergeLabel')))) {
      text = from
      return false
    }
    return changeLabel(from, to)
  }

  const start = () => {
    text = ownName
    editing = true
  }

  const stop = async () => {
    editing = false
    await tick()
    row.querySelector<HTMLElement>('.edit')?.focus()
  }

  const save = async (): Promise<boolean> => {
    if (busy) return false
    busy = true
    const isSaved =
      view.name === 'label'
        ? await renameLabel(view.label)
        : text.trim() === ownName || (await saveColor(text))
    busy = false
    return isSaved
  }

  const saveColor = (name: string) => {
    const { color } = view as Extract<View, { name: 'color' }>
    return report(() => notes.renameColor(color, name))
  }

  const submit = async (event: SubmitEvent) => {
    event.preventDefault()
    if (await save()) await stop()
  }

  /** Leaving saves it like everywhere else, but going to another window is not leaving. */
  const onfocusout = async ({ target, relatedTarget }: FocusEvent) => {
    if (!editing || busy || row.contains(relatedTarget as Node | null)) return
    // The button that starts editing disappears too.
    if (document.activeElement === target || !(target as HTMLElement).closest('form')) return
    const before = address
    await save()
    if (address === before) editing = false
  }

  const onkeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    const panel = row.querySelector<HTMLElement>(':popover-open')
    if (panel) panel.hidePopover()
    else void stop()
  }

  const remove = async () => {
    busy = true
    if (view.name === 'color') {
      const isRemoved = await saveColor('')
      busy = false
      if (isRemoved) await stop()
      return
    }
    const { label } = view
    const question = t('deleteLabelConfirm', { label })
    if (await confirmation.ask(question, t('deleteLabel'), true)) await changeLabel(label, null)
    busy = false
  }
</script>

<!-- A keyboard has the button with the pencil. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
{#snippet mark()}
  {#if view.name === 'label'}
    <span class="mark" onclick={editable ? start : undefined}>
      <Icon name={notes.labelIcon(view.label)} />
    </span>
  {:else}
    <span class="mark square" data-color={view.color} onclick={start}></span>
  {/if}
{/snippet}

<div class={['title', { editable }]} bind:this={row} {onfocusout}>
  {#if editing}
    <!-- The field keeps the focus while the buttons around it are used. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <form
      onsubmit={submit}
      onmousedown={(event) => {
        if (!(event.target as HTMLElement).matches('input')) event.preventDefault()
      }}
    >
      {#if view.name === 'label'}
        <div class="picker">
          <Popover icon={notes.labelIcon(name)} label={t('labelIcon', { label: name })}>
            {#snippet children(close)}
              <IconPicker
                value={notes.labelIcon(name)}
                onchange={(icon) => {
                  close()
                  void setIcon(name, icon)
                }}
              />
            {/snippet}
          </Popover>
        </div>
      {:else}
        {@render mark()}
      {/if}
      <input
        type="text"
        aria-label={t(isLabel ? 'labelName' : 'colorName')}
        placeholder={isLabel ? '' : name}
        maxlength={isLabel ? MAX_LABEL_LENGTH : MAX_COLOR_NAME_LENGTH}
        autocomplete="off"
        enterkeyhint="done"
        bind:value={text}
        {onkeydown}
        {@attach (input) => untrack(() => (input.focus(), input.select()))}
      />
      {#if isLabel}
        <button
          type="button"
          class="icon"
          aria-label={t('deleteLabel')}
          title={t('deleteLabel')}
          onclick={remove}
        >
          <Icon name="trash" />
        </button>
      {:else if ownName}
        <button type="button" onclick={remove}>{t('removeName')}</button>
      {/if}
    </form>
  {:else}
    {@render mark()}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <h1 onclick={editable ? start : undefined}>{name}</h1>
    {#if editable}
      <button
        class="icon edit"
        aria-label={t(isLabel ? 'editLabel' : 'nameColor')}
        title={t(isLabel ? 'editLabel' : 'nameColor')}
        onclick={start}
      >
        <Icon name="edit" />
      </button>
    {/if}
  {/if}
</div>

<style>
  .title,
  form {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 44px;
    color: var(--text-muted);
  }
  .title {
    margin-bottom: 8px;
  }
  form {
    flex: 1;
    min-width: 0;
    max-width: 480px;
  }
  /* As wide as the button for choosing an icon, so nothing moves when editing starts. */
  .mark {
    flex: none;
    margin: 9px;
  }
  .editable > .mark {
    cursor: pointer;
  }
  .editable > h1 {
    cursor: text;
  }
  .square {
    width: 20px;
    height: 20px;
    border: 1px solid var(--border-strong);
    border-radius: 4px;
  }
  .title > .mark,
  form > .mark,
  .picker {
    margin-left: -1px;
  }
  .picker :global(> div > button.icon) {
    border-color: var(--border-strong);
  }
  form > button {
    flex: none;
  }
  @media (pointer: coarse) {
    .mark {
      margin: 12px;
    }
  }
  h1,
  input {
    min-width: 0;
    color: var(--text);
    font-size: 24px;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  h1 {
    /* The same place as the text in the field. */
    padding: 0 4px 0 7px;
  }
  input {
    flex: 1;
    height: 40px;
    padding: 0 6px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
  }
</style>
