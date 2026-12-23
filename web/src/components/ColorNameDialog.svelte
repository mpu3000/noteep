<script lang="ts">
  import { MAX_COLOR_NAME_LENGTH, type Color } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Field from './Field.svelte'
  import FormDialog from './FormDialog.svelte'

  let { notes, color, onclose }: { notes: NotesStore; color: Color; onclose: () => void } = $props()

  // svelte-ignore state_referenced_locally
  let name = $state(notes.colorNames[color] ?? '')

  const save = async () => {
    try {
      await notes.renameColor(color, name)
    } catch (error) {
      return session.explain(error)
    }
    onclose()
    return ''
  }
</script>

<FormDialog title={t('nameColor')} submitLabel={t('save')} onsubmit={save} {onclose}>
  <Field
    label={t('colorName')}
    hint={t('colorNameHint', { color: t(`color_${color}`) })}
    placeholder={t(`color_${color}`)}
    maxlength={MAX_COLOR_NAME_LENGTH}
    autocomplete="off"
    bind:value={name}
  />
</FormDialog>
