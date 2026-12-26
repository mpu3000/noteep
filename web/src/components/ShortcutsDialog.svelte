<script lang="ts">
  import { onMount } from 'svelte'
  import { closeAround } from '../close-around.ts'
  import { t, type TextKey } from '../i18n.ts'
  import { route } from '../route.svelte.ts'
  import Icon from './Icon.svelte'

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

  let dialog: HTMLDialogElement
  onMount(() => route.layer(onclose))
  onMount(() => dialog.showModal())
</script>

<dialog
  bind:this={dialog}
  {@attach closeAround(onclose)}
  aria-labelledby="shortcuts"
  oncancel={(event) => {
    event.preventDefault()
    onclose()
  }}
>
  <div class="top">
    <h2 id="shortcuts">{t('shortcuts')}</h2>
    <button class="icon" aria-label={t('close')} title={t('close')} onclick={onclose}>
      <Icon name="close" />
    </button>
  </div>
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
</dialog>

<style>
  dialog {
    width: min(720px, calc(100vw - 32px));
    margin: auto;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 8px 6px 20px;
    border-bottom: 1px solid var(--border);
  }
  h2 {
    font-size: 16px;
  }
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
