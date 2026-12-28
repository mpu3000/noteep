<script lang="ts">
  import { t, type TextKey } from '../i18n.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Window from './Window.svelte'

  let { notes, onclose }: { notes: NotesStore; onclose: () => void } = $props()

  const GROUPS: [TextKey, [TextKey, TextKey][]][] = $derived([
    [
      'viewNotes',
      [
        ['gestureCardLeft', notes.preferences.swipeDeletes ? 'gestureDeletes' : 'gestureArchives'],
        ['gestureHoldCard', 'gestureSelects'],
        ['gestureHoldPinned', 'gestureMoves'],
        ['gesturePageRight', 'gestureMenu'],
      ],
    ],
    [
      'noteDialog',
      [
        ['gestureTopDown', 'gestureCloses'],
        ['gestureHoldItem', 'gestureMoves'],
      ],
    ],
  ])
</script>

<Window title={t('gestures')} width="480px" small {onclose}>
  <div class="groups">
    {#each GROUPS as [title, rows] (title)}
      <section>
        <h3>{t(title)}</h3>
        <dl>
          {#each rows as [gesture, result] (gesture)}
            <div>
              <dt>{t(gesture)}</dt>
              <dd>{t(result)}</dd>
            </div>
          {/each}
        </dl>
      </section>
    {/each}
  </div>
</Window>

<style>
  h3 {
    margin: 0 0 4px;
    color: var(--text-muted);
    font-size: 14px;
  }
  .groups {
    display: grid;
    gap: 20px;
    padding: 12px 20px 20px;
  }
  dl {
    margin: 0;
  }
  dl div {
    padding: 6px 0;
  }
  dd {
    margin: 0;
    color: var(--text-muted);
    font-size: 14px;
  }
</style>
