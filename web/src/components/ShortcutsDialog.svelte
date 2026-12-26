<script lang="ts">
  import { t, type TextKey } from '../i18n.ts'
  import Window from './Window.svelte'

  let { onclose }: { onclose: () => void } = $props()

  const isMac = navigator.platform.startsWith('Mac')
  const ctrl = isMac ? '⌘' : 'Ctrl'
  const alt = isMac ? '⌥' : 'Alt'
  const click = t('keyClick')
  const GROUPS: [TextKey, [TextKey, string[]][]][] = [
    [
      'viewNotes',
      [
        ['takeNote', ['C']],
        ['search', [ctrl, 'K']],
        ['shortcutUndo', [ctrl, 'Z']],
        ['shortcutSelect', [ctrl, click]],
        ['shortcutSelectRange', ['Shift', click]],
        ['shortcutMovePinned', ['Shift', '← →']],
        ['shortcuts', ['?']],
      ],
    ],
    [
      'noteDialog',
      [
        ['shortcutClose', ['Esc']],
        ['shortcutCloseWriting', [ctrl, 'Enter']],
        ['bold', [ctrl, 'B']],
        ['italic', [ctrl, 'I']],
        ['shortcutMoveItem', [alt, '↑ ↓']],
        ['shortcutNest', ['Tab']],
      ],
    ],
  ]
</script>

<Window title={t('shortcuts')} width="720px" small {onclose}>
  <div class="groups">
    {#each GROUPS as [title, rows] (title)}
      <section>
        <h3>{t(title)}</h3>
        <dl>
          {#each rows as [text, keys] (text)}
            <div>
              <dt>{t(text).replace('…', '')}</dt>
              <dd>
                {#each keys as key (key)}<kbd>{key}</kbd>{/each}
              </dd>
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
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 24px 40px;
    padding: 16px 20px 24px;
  }
  dl {
    margin: 0;
  }
  dl div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 36px;
  }
  dd {
    display: flex;
    flex: none;
    gap: 4px;
    margin: 0;
  }
  kbd {
    min-width: 28px;
    padding: 1px 7px;
    border: 1px solid var(--border-strong);
    border-radius: 4px;
    font: inherit;
    font-size: 14px;
    text-align: center;
  }
</style>
