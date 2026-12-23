<script lang="ts">
  import type { Note, NoteMeta } from '../../../shared/types.ts'
  import { errorText } from '../api.ts'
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

  const update = (meta: Partial<NoteMeta>) => notes.update(note.id, meta)
  const move = (meta: Partial<NoteMeta>) => {
    update(meta)
    onmoved?.()
  }

  const deleteForever = async () => {
    if (!confirm(t('deleteForeverConfirm'))) return
    try {
      await notes.deleteForever(note.id)
      onmoved?.()
    } catch (error) {
      session.notify(`${t('deleteForeverFailed')} ${errorText(error)}`)
    }
  }
</script>

{#snippet action(icon: IconName, label: string, run: () => void, pressed?: boolean)}
  <button class="icon" aria-label={label} title={label} aria-pressed={pressed} onclick={run}>
    <Icon name={icon} />
  </button>
{/snippet}

<div class="actions">
  {#if note.trashedAt}
    {@render action('restore', t('restore'), () => move({ trashedAt: null }))}
    {@render action('trash', t('deleteForever'), deleteForever)}
  {:else}
    {@render action(
      'pin',
      t(note.pinned ? 'unpin' : 'pin'),
      () => update(note.pinned ? { pinned: false } : { pinned: true, archived: false }),
      note.pinned,
    )}
    <Popover icon="color" label={t('color')}>
      <ColorPicker value={note.color} onchange={(color) => update({ color })} />
    </Popover>
    <Popover icon="label" label={t('labels')}>
      <LabelPicker
        all={notes.labels}
        value={note.labels}
        onchange={(labels) => update({ labels })}
      />
    </Popover>
    {#if note.archived}
      {@render action('unarchive', t('unarchive'), () => move({ archived: false }))}
    {:else}
      {@render action('archive', t('archive'), () => move({ archived: true, pinned: false }))}
    {/if}
    {@render action('trash', t('moveToTrash'), () => move({ trashedAt: new Date().toISOString() }))}
  {/if}
</div>

<style>
  .actions {
    display: flex;
  }
</style>
