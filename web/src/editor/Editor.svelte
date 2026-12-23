<script lang="ts">
  import { Editor } from '@tiptap/core'
  import { onMount } from 'svelte'
  import { normalizeBody } from '../../../shared/normalize.ts'
  import type { IconName } from '../components/Icon.svelte'
  import Icon from '../components/Icon.svelte'
  import { t } from '../i18n.ts'
  import { sinkCheckedItems } from './checklist-sink.ts'
  import { extensions } from './extensions.ts'
  import { isSafeUrl, parseMarkdown, serializeMarkdown, type Doc } from './markdown.ts'

  interface Props {
    body: string
    onchange: (body: string) => void
  }
  let { body, onchange }: Props = $props()

  let element: HTMLElement
  let editor = $state.raw<Editor>()
  /** The text the editor holds. It is saved only after the user changes something. */
  let current = ''
  let active = $state({
    bold: false,
    italic: false,
    link: false,
    bulletList: false,
    orderedList: false,
    taskList: false,
  })
  let linkOpen = $state(false)
  let linkUrl = $state('')
  let linkError = $state(false)

  onMount(() => {
    current = body
    const created = new Editor({
      element,
      extensions: extensions(),
      content: parseMarkdown(body),
      injectCSS: false,
      editorProps: { attributes: { class: 'note-text', 'aria-label': t('bodyPlaceholder') } },
      onUpdate: ({ editor }) => {
        current = serializeMarkdown(editor.getJSON() as Doc)
        onchange(current)
      },
      onTransaction: ({ editor, transaction }) => {
        // Also sent while the page removes the editor, when no state may change.
        if (transaction.getMeta('blur')) return
        for (const name of Object.keys(active) as (keyof typeof active)[]) {
          active[name] = editor.isActive(name)
        }
      },
    })
    editor = created
    return () => {
      sinkCheckedItems(created.view)
      created.destroy()
    }
  })

  $effect(() => {
    // The note was changed on another device while it is open here.
    if (editor && normalizeBody(body) !== normalizeBody(current)) {
      current = body
      editor.commands.setContent(parseMarkdown(body), { emitUpdate: false })
    }
  })

  /** Focuses at once. The built-in command waits for a frame and fast typing would get lost. */
  export const focus = () => editor?.view.focus()

  const chain = () => {
    focus()
    return editor!.chain()
  }

  const openLink = () => {
    linkUrl = editor!.getAttributes('link').href ?? ''
    linkError = false
    linkOpen = !linkOpen
  }

  const applyLink = (event: SubmitEvent) => {
    event.preventDefault()
    let url = linkUrl.trim()
    if (/^[^\s@/:]+@[^\s@/]+$/.test(url)) url = `mailto:${url}`
    else if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`
    if (!isSafeUrl(url)) {
      linkError = true
      return
    }
    linkOpen = false
    if (editor!.state.selection.empty && !editor!.isActive('link')) {
      const marks = [{ type: 'link', attrs: { href: url } }]
      chain().insertContent({ type: 'text', text: linkUrl.trim(), marks }).unsetMark('link').run()
    } else chain().extendMarkRange('link').setLink({ href: url }).run()
  }

  const cancelLink = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    linkOpen = false
    focus()
  }

  const removeLink = () => {
    linkOpen = false
    chain().extendMarkRange('link').unsetLink().run()
  }

  type Tool = { name: IconName & keyof typeof active; run: () => void }
  const tools: Tool[] = [
    { name: 'bold', run: () => chain().toggleBold().run() },
    { name: 'italic', run: () => chain().toggleItalic().run() },
    { name: 'link', run: openLink },
    { name: 'bulletList', run: () => chain().toggleBulletList().run() },
    { name: 'orderedList', run: () => chain().toggleOrderedList().run() },
    { name: 'taskList', run: () => chain().toggleTaskList().run() },
  ]
</script>

<div class="editor" bind:this={element}></div>

{#if linkOpen}
  <form onsubmit={applyLink}>
    <!-- svelte-ignore a11y_autofocus -->
    <input
      type="text"
      inputmode="url"
      autocapitalize="none"
      spellcheck="false"
      autofocus
      aria-label={t('linkAddress')}
      aria-invalid={linkError}
      placeholder="https://"
      onkeydown={cancelLink}
      bind:value={linkUrl}
    />
    <button>{t('linkApply')}</button>
    {#if active.link}<button type="button" onclick={removeLink}>{t('linkRemove')}</button>{/if}
    {#if linkError}<p role="alert">{t('linkInvalid')}</p>{/if}
  </form>
{/if}

<div class="toolbar">
  {#each tools as { name, run } (name)}
    <button
      class="icon"
      aria-label={t(name)}
      title={t(name)}
      aria-pressed={active[name]}
      onmousedown={(event) => event.preventDefault()}
      onclick={run}
    >
      <Icon {name} />
    </button>
  {/each}
</div>

<style>
  .editor {
    flex: 1;
    min-height: 120px;
    overflow-y: auto;
    padding: 4px 20px 16px;
  }
  .toolbar {
    display: flex;
    gap: 2px;
    padding: 6px 12px;
    border-top: 1px solid var(--border);
  }
  form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px 20px;
    border-top: 1px solid var(--border);
  }
  input {
    flex: 1;
    min-width: 160px;
    padding: 7px 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    font-size: 16px;
  }
  form p {
    flex-basis: 100%;
    color: var(--danger);
    font-size: 14px;
  }
</style>
