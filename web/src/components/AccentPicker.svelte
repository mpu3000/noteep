<script lang="ts">
  import { previewAccent, USUAL_ACCENT } from '../accent.ts'
  import { t } from '../i18n.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'

  let { notes }: { notes: NotesStore } = $props()

  const chosen = $derived(notes.preferences.accent)
</script>

{#if chosen}
  <button onclick={() => notes.setPreferences({ accent: null })}>{t('accentRestore')}</button>
{/if}
<label>
  <!-- The picker of the system. While it is open, the page only shows what it would look like. -->
  <input
    type="color"
    value={chosen ?? USUAL_ACCENT}
    oninput={(event) => previewAccent(event.currentTarget.value)}
    onchange={(event) => notes.setPreferences({ accent: event.currentTarget.value })}
  />
  <span class="square"></span>
  {t('accentSelect')}
</label>

<style>
  label {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 7px 14px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
  }
  label:hover {
    background: var(--hover);
  }
  label:focus-within:has(:focus-visible) {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }
  .square {
    flex: none;
    width: 20px;
    height: 20px;
    border-radius: 4px;
    background: var(--accent);
  }
  @media (pointer: coarse) {
    label {
      min-height: 44px;
    }
  }
  @media (max-width: 359px) {
    button,
    label {
      padding-inline: 6px;
      font-size: 14px;
    }
  }
</style>
