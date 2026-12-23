<script lang="ts">
  import type { Note, NoteMeta } from '../../../shared/types.ts'
  import { errorText } from '../api.ts'
  import { confirmation } from '../confirm.svelte.ts'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import ColorPicker from './ColorPicker.svelte'
  import Icon, { type IconName } from './Icon.svelte'
  import LabelPicker from './LabelPicker.svelte'
  import Popover from './Popover.svelte'

  interface Props {
    notes: NotesStore
    note: Note
    /** The note has left the place where it was shown. */
    onmoved?: () => void
  }
  let { notes, note, onmoved }: Props = $props()

  const pinLabel = $derived(t(note.pinned ? 'unpin' : 'pin'))
  const update = (meta: Partial<NoteMeta>) => notes.update(note.id, meta)
  /** Moves the note elsewhere and offers a way back, because it disappears from here. */
  const move = (meta: Partial<NoteMeta>, text: string) => {
    const { id, pinned, pinOrder, archived, trashedAt } = note
    update(meta)
    session.notify(text, {
      label: t('undo'),
      run: () => notes.update(id, { pinned, pinOrder, archived, trashedAt }),
    })
    onmoved?.()
  }

  const pin = () => {
    if (note.pinned) update({ pinned: false })
    else if (note.archived) move({ pinned: true, archived: false }, t('noticeUnarchived'))
    else update({ pinned: true })
  }

  const deleteForever = async () => {
    if (!(await confirmation.ask(t('deleteForeverConfirm'), t('deleteForever')))) return
    try {
      await notes.deleteForever(note.id)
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
  {#if note.trashedAt}
    {@render action('restore', t('restore'), () => move({ trashedAt: null }, t('noticeRestored')))}
    {@render action('trash', t('deleteForever'), deleteForever)}
  {:else}
    <button class="icon" aria-label={pinLabel} title={pinLabel} onclick={pin}>
      <Icon name="pin" filled={note.pinned} />
    </button>
    <Popover icon="color" label={t('color')}>
      <ColorPicker {notes} value={note.color} onchange={(color) => update({ color })} />
    </Popover>
    <Popover icon="label" label={t('labels')}>
      <LabelPicker
        all={notes.labels}
        value={note.labels}
        onchange={(labels) => update({ labels })}
      />
    </Popover>
    {#if note.archived}
      {@render action('unarchive', t('unarchive'), () =>
        move({ archived: false }, t('noticeUnarchived')),
      )}
    {:else}
      {@render action('archive', t('archive'), () =>
        move({ archived: true, pinned: false }, t('noticeArchived')),
      )}
    {/if}
    {@render action('trash', t('moveToTrash'), () =>
      move({ trashedAt: new Date().toISOString() }, t('noticeTrashed')),
    )}
  {/if}
</div>

<style>
  .actions {
    display: flex;
  }
</style>
