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

  const save = async (name: string) => {
    try {
      await notes.renameColor(color, name)
    } catch (error) {
      return session.explain(error)
    }
    onclose()
    return ''
  }
  let removeError = $state('')
  const remove = async () => (removeError = await save(''))
</script>

{#snippet removeButton()}
  <button type="button" class="remove" onclick={remove}>{t('removeName')}</button>
{/snippet}

<FormDialog
  title={t('nameColor')}
  submitLabel={t('save')}
  onsubmit={() => save(name)}
  {onclose}
  extra={notes.colorNames[color] ? removeButton : undefined}
>
  <Field
    label={t('colorName')}
    placeholder={t(`color_${color}`)}
    maxlength={MAX_COLOR_NAME_LENGTH}
    autocomplete="off"
    bind:value={name}
  />
  {#if removeError}<p role="alert">{removeError}</p>{/if}
</FormDialog>

<style>
  .remove {
    margin-right: auto;
  }
  p {
    color: var(--danger);
  }
</style>
