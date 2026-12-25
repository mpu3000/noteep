<script lang="ts">
  import { Editor } from '@tiptap/core'
  import { TextSelection } from '@tiptap/pm/state'
  import { onMount, tick, untrack, type Snippet } from 'svelte'
  import { attachmentPath, type AttachmentRef } from '../../../shared/attachments.ts'
  import { normalizeBody } from '../../../shared/normalize.ts'
  import type { IconName } from '../components/Icon.svelte'
  import Icon from '../components/Icon.svelte'
  import Labels from '../components/Labels.svelte'
  import ImageViewer from '../components/ImageViewer.svelte'
  import { t } from '../i18n.ts'
  import { settleItems } from './checklist-sink.ts'
  import { extensions } from './extensions.ts'
  import {
    allImages,
    foreignImages,
    insertImages,
    leaveImage,
    removeImage,
    replaceImage,
    type OpenedImage,
  } from './images.ts'
  import { session } from '../session.svelte.ts'
  import { taskItems, withoutChecks, withoutDone } from './tasks.ts'
  import { isSafeUrl, parseMarkdown, serializeMarkdown, type Doc } from './markdown.ts'

  interface Props {
    body: string
    noteId: string
    editable: boolean
    labels: string[]
    onchange: (body: string) => void
    /** Returns null when it failed, the user already knows. */
    onupload: (noteId: string, file: File) => Promise<AttachmentRef | null>
    /** Copies an image of another note to this one. */
    oncopy: (noteId: string, from: AttachmentRef) => Promise<AttachmentRef | null>
    /** An image was uploaded after the editor had been closed. */
    onlate: (noteId: string, images: AttachmentRef[]) => void
    onremovelabel?: ((label: string) => void) | undefined
    /** Next to the tools. */
    close: Snippet
    /** Between the tools and the text. */
    heading: Snippet
  }
  let {
    body,
    noteId,
    editable,
    labels,
    onchange,
    onupload,
    oncopy,
    onlate,
    onremovelabel,
    close,
    heading,
  }: Props = $props()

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
  let hasChecked = $state(false)
  /** An offer to undo is for the last change only. */
  let canUndo = false
  let linkOpen = $state(false)
  let linkUrl = $state('')
  let linkError = $state(false)
  /** Images in the viewer, all of the note. */
  let opened = $state.raw<{ images: OpenedImage[]; start: number } | null>(null)
  let files = $state<FileList>()
  const copying = new Set<string>()

  /** Under a photo at the end there has to be a line for typing. An empty one is never saved. */
  const open = (body: string): Doc => {
    const { type, content } = parseMarkdown(body)
    const line = content.at(-1)?.type === 'image' ? [{ type: 'paragraph' as const }] : []
    return { type, content: [...content, ...line] }
  }

  /** Changes only the part that is different, so that the cursor stays in the text around it. */
  const replaceContent = (editor: Editor, doc: Doc) => {
    const next = editor.schema.nodeFromJSON(doc)
    const now = editor.state.doc
    const start = now.content.findDiffStart(next.content)
    const end = now.content.findDiffEnd(next.content)
    if (start === null || !end) return
    // The same letters on both ends would be counted twice.
    const overlap = Math.max(0, start - Math.min(end.a, end.b))
    const tr = editor.state.tr
      .replace(start, end.a + overlap, next.slice(start, end.b + overlap))
      .setMeta('preventUpdate', true)
      .setMeta('addToHistory', false)
    if (tr.doc.eq(next)) {
      const { selection } = editor.state
      if (selection instanceof TextSelection) {
        // Text added right behind the cursor must not push it away.
        const [anchor, head] = [selection.anchor, selection.head].map((at) =>
          tr.mapping.map(at, -1),
        )
        tr.setSelection(TextSelection.between(tr.doc.resolve(anchor!), tr.doc.resolve(head!)))
      }
      editor.view.dispatch(tr)
    } else editor.commands.setContent(doc, { emitUpdate: false })
  }

  const findChecked = (editor: Editor) =>
    taskItems(editor.getJSON() as Doc).some((item) => item.attrs?.checked)

  const forgetUndo = () => {
    if (canUndo) session.notify('')
    canUndo = false
  }

  /** Changes the whole checklist. A phone has no Ctrl+Z, so it can be undone in the message. */
  const changeList = (change: (doc: Doc) => Doc, text: string) => {
    const { state, dispatch } = editor!.view
    const next = editor!.schema.nodeFromJSON(
      open(serializeMarkdown(change(editor!.getJSON() as Doc))),
    )
    const start = state.doc.content.findDiffStart(next.content)
    const end = state.doc.content.findDiffEnd(next.content)
    if (start === null || !end) return
    const overlap = Math.max(0, start - Math.min(end.a, end.b))
    dispatch(state.tr.replace(start, end.a + overlap, next.slice(start, end.b + overlap)))
    session.notify(text, { label: t('undo'), run: () => editor?.commands.undo() })
    canUndo = true
  }

  const insertFiles = async (list: File[], pos: number) => {
    const view = editor!.view
    if (!view.editable) return
    // The note may close before the upload ends.
    const [target, upload, addLate] = [noteId, onupload, onlate]
    const late = await insertImages(view, list, pos, (file) => upload(target, file))
    if (late.length > 0) addLate(target, late)
  }

  const adoptImages = (editor: Editor) => {
    for (const [src, ref] of foreignImages(editor.state.doc, noteId)) {
      if (copying.has(src)) continue
      copying.add(src)
      // When it fails, the original stays. The server keeps an image as long as any note uses it.
      void oncopy(noteId, ref).then((copy) => {
        if (copy && !editor.isDestroyed) replaceImage(editor.view, src, attachmentPath(copy))
        copying.delete(src)
      })
    }
  }

  onMount(() => {
    current = body
    const created = new Editor({
      element,
      extensions: extensions({ onOpen: openImage, onFiles: insertFiles }),
      editable: untrack(() => editable),
      content: open(body),
      injectCSS: false,
      editorProps: { attributes: { class: 'note-text', 'aria-label': t('bodyPlaceholder') } },
      onUpdate: ({ editor }) => {
        forgetUndo()
        current = serializeMarkdown(editor.getJSON() as Doc)
        onchange(current)
        adoptImages(editor)
      },
      onTransaction: ({ editor, transaction }) => {
        // Also sent while the page removes the editor, when no state may change.
        if (transaction.getMeta('blur')) return
        if (transaction.docChanged) hasChecked = findChecked(editor)
        for (const name of Object.keys(active) as (keyof typeof active)[]) {
          active[name] = editor.isActive(name)
        }
      },
    })
    // A photo at the start would look selected and typing would go next to it.
    if (created.state.doc.firstChild?.type.name === 'image') {
      created.commands.setTextSelection(created.state.doc.content.size)
    }
    editor = created
    hasChecked = findChecked(created)
    return () => {
      forgetUndo()
      settleItems(created.view)
      created.destroy()
    }
  })

  $effect(() => {
    // The note was changed on another device while it is open here.
    if (editor && normalizeBody(body) !== normalizeBody(current)) {
      current = body
      replaceContent(editor, open(body))
    }
  })

  $effect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable, false)
  })

  $effect(() => {
    if (!files?.length) return
    const list = [...files]
    files = undefined
    untrack(() => void insertFiles(list, editor!.state.selection.to))
  })

  const openImage = ({ pos }: OpenedImage) => {
    const images = allImages(editor!.state.doc)
    opened = { images, start: images.findIndex((image) => image.pos === pos) }
  }

  const closeImage = (image: OpenedImage, remove: boolean) => {
    opened = null
    if (!editable) return
    if (remove) removeImage(editor!.view, image)
    else leaveImage(editor!.view, image)
    // On a phone this would open the keyboard.
    if (!matchMedia('(pointer: coarse)').matches) void tick().then(focus)
  }

  /** Focuses at once. The built-in command waits for a frame and fast typing would get lost. */
  export const focus = () => editor?.view.focus()

  /** From the title to the first line. */
  export const focusStart = () => {
    const { state, dispatch } = editor!.view
    dispatch(state.tr.setSelection(TextSelection.atStart(state.doc)).scrollIntoView())
    focus()
  }

  /** Prepares the first item. Until something is written, there is nothing to save. */
  export const startChecklist = () => {
    const list = parseMarkdown('- [ ] ')
    editor!.chain().setContent(list, { emitUpdate: false }).setTextSelection(3).run()
    focus()
  }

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

{#snippet imageButton(name: 'addImage' | 'takePhoto')}
  <label class={['icon', name]} title={t(name)}>
    <!-- Sent formats are listed, so that an iPhone converts HEIC by itself. -->
    <input
      type="file"
      aria-label={t(name)}
      accept="image/jpeg,image/png,image/webp,image/gif"
      multiple={name === 'addImage'}
      capture={name === 'takePhoto' ? 'environment' : undefined}
      bind:files
    />
    <Icon {name} />
  </label>
{/snippet}

<div class={['top', { line: editable }]}>
  <div class="toolbar" hidden={!editable}>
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
    {@render imageButton('addImage')}
    {@render imageButton('takePhoto')}
  </div>
  {@render close()}
</div>

{#if editable && linkOpen}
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

{@render heading()}

<div class="editor" bind:this={element}></div>

{#if editable && hasChecked}
  <div class="checked">
    <button onclick={() => changeList(withoutChecks, t('noticeUnchecked'))}>
      {t('uncheckAll')}
    </button>
    <button onclick={() => changeList(withoutDone, t('noticeCheckedDeleted'))}>
      {t('deleteChecked')}
    </button>
  </div>
{/if}

<div class="labels"><Labels {labels} onremove={editable ? onremovelabel : undefined} /></div>

{#if opened}
  <ImageViewer {...opened} removable={editable} onclose={closeImage} />
{/if}

<style>
  .editor {
    /* The text fills the whole place, so a click below it works too. */
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    flex: 1;
    min-height: 120px;
    overflow-y: auto;
    padding: 4px 20px 16px;
  }
  .top {
    display: flex;
    flex: none;
    align-items: flex-start;
    justify-content: flex-end;
    padding: 6px 8px 6px 12px;
  }
  .line {
    border-bottom: 1px solid var(--border);
  }
  .toolbar:not([hidden]) {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 2px;
  }
  @media (max-width: 400px) {
    .top {
      padding-left: 8px;
    }
    .toolbar:not([hidden]) {
      gap: 0;
    }
  }
  label {
    position: relative;
    padding: 8px;
    border-radius: var(--radius);
    overflow: hidden;
  }
  label:hover {
    background: var(--hover);
  }
  label:focus-within:has(:focus-visible) {
    outline: 2px solid var(--focus);
  }
  label input {
    position: absolute;
    inset: 0;
    min-width: 0;
    opacity: 0;
    cursor: pointer;
  }
  label input::file-selector-button {
    cursor: pointer;
  }
  /* The plain picker on some phones does not offer the camera. */
  @media not (pointer: coarse) {
    .takePhoto {
      display: none;
    }
  }
  .checked {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    gap: 4px;
    padding: 0 12px 8px;
    color: var(--text-muted);
    font-size: 14px;
  }
  .checked button {
    padding: 5px 8px;
  }
  .labels:has(:global(li)) {
    padding: 0 20px 12px;
  }
  form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px 20px;
    border-bottom: 1px solid var(--border);
  }
  form input {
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
  /* Eight tools and the closing button in one row, each as big as the screen allows. */
  @media (pointer: coarse) and (max-width: 640px) {
    .top {
      padding: 3px 6px;
    }
    .toolbar > * {
      display: grid;
      flex: 1;
      place-items: center;
      min-width: 0;
      max-width: 44px;
      height: 44px;
      padding: 0;
    }
  }
</style>
