import { Node } from '@tiptap/core'
import type { Node as DocNode } from '@tiptap/pm/model'
import { NodeSelection, Plugin, PluginKey, TextSelection, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import {
  attachmentPath,
  attachmentUrl,
  parseAttachmentPath,
  parseAttachmentUrl,
  type AttachmentRef,
} from '../../../shared/attachments.ts'
import { t } from '../i18n.ts'

export interface OpenedImage {
  src: string
  pos: number
}

export interface ImageOptions {
  onOpen: (image: OpenedImage) => void
  /** Files were pasted or dropped at a place in the text. */
  onFiles: (files: File[], pos: number) => void
}

const uploads = new PluginKey<DecorationSet>('uploads')

type UploadAction = { add: number; id: object } | { remove: object }

const findUpload = (view: EditorView, id: object) =>
  uploads.getState(view.state)!.find(undefined, undefined, (spec) => spec.id === id)[0]

const placeholder = () => {
  const element = document.createElement('div')
  element.className = 'upload'
  element.textContent = t('uploadingImage')
  return element
}

const isImage = (node: DocNode | null | undefined) => node?.type.name === 'image'

/** Position of an image. It may have moved since it was last seen at `hint`. */
const findImage = (doc: DocNode, src: string, hint = -1): number | null => {
  const isIt = (node: DocNode | null) => isImage(node) && node!.attrs.src === src
  if (hint >= 0 && hint < doc.content.size && isIt(doc.nodeAt(hint))) return hint
  let found: number | null = null
  doc.descendants((node, pos) => {
    if (found === null && isIt(node)) found = pos
  })
  return found
}

export const allImages = (doc: DocNode): OpenedImage[] => {
  const found: OpenedImage[] = []
  doc.descendants((node, pos) => {
    if (isImage(node)) found.push({ src: node.attrs.src, pos })
  })
  return found
}

/** Leaves a place for typing after the last image and puts the cursor behind an image. */
const continueAfter = (tr: Transaction, imagePos: number) => {
  if (isImage(tr.doc.lastChild)) {
    tr.insert(tr.doc.content.size, tr.doc.type.schema.nodes.paragraph!.create())
  }
  return tr.setSelection(TextSelection.near(tr.doc.resolve(imagePos + 1), 1))
}

/**
 * Uploads files one by one and puts each into the text once the server has it. Returns images that
 * came too late, when the editor was already closed.
 */
export const insertImages = async (
  view: EditorView,
  files: File[],
  pos: number,
  upload: (file: File) => Promise<AttachmentRef | null>,
): Promise<AttachmentRef[]> => {
  const id = {}
  const late: AttachmentRef[] = []
  const dispatch = (tr: Transaction, action: UploadAction) =>
    view.dispatch(tr.setMeta(uploads, action).setMeta('addToHistory', false))
  dispatch(view.state.tr, { add: pos, id })
  for (const file of files) {
    const ref = await upload(file)
    if (!ref) continue
    if (view.isDestroyed) {
      late.push(ref)
      continue
    }
    const { state } = view
    // Without the placeholder its surroundings were deleted, so the image goes to the end.
    const at = findUpload(view, id)?.from ?? state.doc.content.size
    const src = attachmentPath(ref)
    const tr = state.tr.replaceRangeWith(at, at, state.schema.nodes.image!.create({ src }))
    const imagePos = findImage(tr.doc, src)!
    const { selection } = tr
    // Typing with an image selected would replace it.
    if (selection instanceof NodeSelection || isImage(tr.doc.lastChild)) continueAfter(tr, imagePos)
    view.dispatch(tr)
    dispatch(view.state.tr, { remove: id })
    dispatch(view.state.tr, { add: findImage(view.state.doc, src)! + 1, id })
  }
  if (!view.isDestroyed) dispatch(view.state.tr, { remove: id })
  return late
}

/** After an image is viewed, the cursor goes behind it. */
export const leaveImage = (view: EditorView, { src, pos }: OpenedImage) => {
  const at = findImage(view.state.doc, src, pos)
  if (at !== null) view.dispatch(continueAfter(view.state.tr, at))
}

export const removeImage = (view: EditorView, { src, pos }: OpenedImage) => {
  const at = findImage(view.state.doc, src, pos)
  if (at !== null) view.dispatch(view.state.tr.delete(at, at + 1))
}

/** Images pasted from another note, by their path. */
export const foreignImages = (doc: DocNode, noteId: string): Map<string, AttachmentRef> => {
  const found = new Map<string, AttachmentRef>()
  doc.descendants((node) => {
    const ref = isImage(node) ? parseAttachmentPath(node.attrs.src) : null
    if (ref && ref.noteId !== noteId) found.set(node.attrs.src, ref)
  })
  return found
}

export const replaceImage = (view: EditorView, from: string, to: string) => {
  const { tr } = view.state
  view.state.doc.descendants((node, pos) => {
    if (isImage(node) && node.attrs.src === from) tr.setNodeAttribute(pos, 'src', to)
  })
  if (tr.docChanged) view.dispatch(tr.setMeta('addToHistory', false))
}

const urlOf = (src: string) => {
  const ref = parseAttachmentPath(src)
  return ref ? attachmentUrl(ref) : null
}

/** Only our own images are accepted, so nothing is ever loaded from another server. */
const readPath = (element: HTMLElement) => {
  const url = URL.parse(element.getAttribute('src') ?? '', location.origin)
  const ref = url?.origin === location.origin ? parseAttachmentUrl(url.pathname) : null
  return ref ? attachmentPath(ref) : null
}

export const StoredImage = Node.create<ImageOptions>({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,

  addOptions: () => ({ onOpen: () => {}, onFiles: () => {} }),
  addAttributes: () => ({ src: { default: '', parseHTML: readPath }, alt: { default: '' } }),
  parseHTML: () => [{ tag: 'img[src]', getAttrs: (element) => (readPath(element) ? null : false) }],
  renderHTML: ({ node }) => ['img', { src: urlOf(node.attrs.src), alt: node.attrs.alt }],

  addProseMirrorPlugins() {
    const { onOpen, onFiles } = this.options
    return [
      new Plugin<DecorationSet>({
        key: uploads,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            const mapped = set.map(tr.mapping, tr.doc)
            const action = tr.getMeta(uploads) as UploadAction | undefined
            if (!action) return mapped
            if ('add' in action) {
              return mapped.add(tr.doc, [
                Decoration.widget(action.add, placeholder, { id: action.id }),
              ])
            }
            return mapped.remove(
              mapped.find(undefined, undefined, (spec) => spec.id === action.remove),
            )
          },
        },
        props: {
          decorations: (state) => uploads.getState(state),
          handleClickOn(_view, _pos, node, pos, _event, direct) {
            if (!direct || !isImage(node)) return false
            onOpen({ src: node.attrs.src, pos })
            return true
          },
          handleClick(view, _pos, event) {
            const last = view.dom.lastElementChild
            const isBelow = last && event.clientY > last.getBoundingClientRect().bottom
            if (!view.editable || !isBelow || !isImage(view.state.doc.lastChild)) return false
            const { doc } = view.state
            view.dispatch(continueAfter(view.state.tr, doc.content.size - 1))
            return true
          },
          handleTextInput(view, _from, _to, text) {
            const { selection } = view.state
            if (!(selection instanceof NodeSelection) || !isImage(selection.node)) return false
            const paragraph = view.state.schema.nodes.paragraph!
            const tr = view.state.tr.insert(
              selection.to,
              paragraph.create(null, view.state.schema.text(text)),
            )
            const end = selection.to + 1 + text.length
            view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end)))
            return true
          },
          handlePaste(view, event) {
            const files = [...(event.clipboardData?.files ?? [])]
            // Office apps add a picture of the copied text, the text itself is better.
            if (files.length === 0 || event.clipboardData!.getData('text/plain')) return false
            onFiles(files, view.state.selection.from)
            return true
          },
          handleDrop(view, event, _slice, moved) {
            const files = [...(event.dataTransfer?.files ?? [])]
            if (moved || files.length === 0) return false
            event.preventDefault()
            const place = view.posAtCoords({ left: event.clientX, top: event.clientY })
            onFiles(files, place?.pos ?? view.state.doc.content.size)
            return true
          },
        },
      }),
    ]
  },
})
