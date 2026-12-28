<script lang="ts">
  import type { Note, NoteMeta } from '../../../shared/types.ts'
  import { errorText } from '../api.ts'
  import { confirmation } from '../confirm.svelte.ts'
  import { t } from '../i18n.ts'
  import { moveNotes, type Move } from '../move-notes.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import ColorPicker from './ColorPicker.svelte'
  import Icon, { type IconName } from './Icon.svelte'
  import LabelPicker from './LabelPicker.svelte'
  import Popover from './Popover.svelte'

  interface Props {
    notes: NotesStore
    /** One note, or all that are selected. */
    list: Note[]
    /** The notes have left the place where they were shown. */
    onmoved?: () => void
  }
  let { notes, list, onmoved }: Props = $props()

  const pinned = $derived(list.every((note) => note.pinned))
  const archived = $derived(list.every((note) => note.archived))
  const trashed = $derived(list.some((note) => note.trashedAt))
  const color = $derived(list.every((note) => note.color === list[0]?.color) && list[0]?.color)
  const labels = $derived(new Set(list.flatMap((note) => note.labels)))
  const everywhere = $derived(
    [...labels].filter((label) => list.every((note) => note.labels.includes(label))),
  )

  const update = (meta: Partial<NoteMeta>) => {
    for (const { id } of list) notes.update(id, meta)
  }
  const move = (where: Move, more?: Partial<NoteMeta>) => {
    moveNotes(notes, list, where, more)
    onmoved?.()
  }

  const pin = () => {
    if (pinned) update({ pinned: false })
    else if (archived) move('unarchive', { pinned: true })
    else update({ pinned: true, archived: false })
  }

  const setLabel = (label: string, on: boolean) => {
    for (const note of list) {
      if (note.labels.includes(label) === on) continue
      const others = note.labels.filter((other) => other !== label)
      notes.update(note.id, { labels: on ? [...others, label] : others })
    }
  }

  const deleteForever = async () => {
    const count = list.length
    const question =
      count === 1 ? t('deleteForeverConfirm') : t('deleteForeverManyConfirm', { count })
    if (!(await confirmation.ask(question, t('deleteForever'), true))) return
    try {
      for (const { id } of [...list]) await notes.deleteForever(id)
      // An older offer to undo would not work any more.
      session.notify('')
      onmoved?.()
    } catch (error) {
      session.notify(`${t('deleteForeverFailed')} ${errorText(error)}`)
    }
  }
</script>

{#snippet action(icon: IconName, label: string, run: () => void)}
  <button class="icon" aria-label={label} title={label} onclick={run}>
    <Icon name={icon} />
  </button>
{/snippet}

<div class="actions">
  {#if trashed}
    <!-- In words, because elsewhere the same bin only moves a note to the trash. -->
    <button class="text" onclick={() => move('restore')}>{t('restore')}</button>
    <button class="text danger" onclick={deleteForever}>{t('deleteForever')}</button>
  {:else}
    <button
      class="icon"
      aria-label={t(pinned ? 'unpin' : 'pin')}
      title={t(pinned ? 'unpin' : 'pin')}
      onclick={pin}
    >
      <Icon name="pin" filled={pinned} />
    </button>
    <Popover icon="color" label={t('color')} full>
      {#snippet children(close)}
        <ColorPicker
          {notes}
          value={color || null}
          onchange={(color) => {
            close()
            update({ color })
          }}
        />
      {/snippet}
    </Popover>
    <Popover icon="label" label={t('labels')} full>
      <LabelPicker all={notes.labels} some={[...labels]} {everywhere} onchange={setLabel} />
    </Popover>
    {#if archived}
      {@render action('unarchive', t('unarchive'), () => move('unarchive'))}
    {:else}
      {@render action('archive', t('archive'), () => move('archive'))}
    {/if}
    {@render action('trash', t('moveToTrash'), () => move('delete'))}
  {/if}
</div>

<style>
  .actions {
    display: flex;
  }
  .text {
    padding-inline: 10px;
    white-space: nowrap;
  }
  .danger {
    color: var(--danger);
  }
</style>
