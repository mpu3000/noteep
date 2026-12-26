import type { Extensions } from '@tiptap/core'
import { Bold } from '@tiptap/extension-bold'
import { Document } from '@tiptap/extension-document'
import { HardBreak } from '@tiptap/extension-hard-break'
import { Italic } from '@tiptap/extension-italic'
import { Link } from '@tiptap/extension-link'
import { BulletList, ListItem, ListKeymap, OrderedList, TaskList } from '@tiptap/extension-list'
import { Paragraph } from '@tiptap/extension-paragraph'
import { Text } from '@tiptap/extension-text'
import { Dropcursor, Gapcursor, Placeholder, UndoRedo } from '@tiptap/extensions'
import { t } from '../i18n.ts'
import { ChecklistDrag } from './checklist-drag.ts'
import { ChecklistItem } from './checklist-item.ts'
import { ChecklistSink } from './checklist-sink.ts'
import { StoredImage, type ImageOptions } from './images.ts'
import { isSafeUrl } from './markdown.ts'

/** Exactly what the Markdown converter supports. Add new nodes there first. */
export const extensions = (images: ImageOptions): Extensions => [
  BulletList,
  Document,
  Dropcursor,
  Gapcursor,
  HardBreak.configure({ keepMarks: false }),
  UndoRedo,
  ListItem,
  ListKeymap,
  Link.configure({
    autolink: true,
    defaultProtocol: 'https',
    openOnClick: true,
    isAllowedUri: (url) => isSafeUrl(url),
    // Without this, names like readme.md would become links.
    shouldAutoLink: (url) => /^https?:\/\//i.test(url),
    HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
  }),
  OrderedList,
  Paragraph,
  Text,
  // A new line starts without formatting.
  Bold.extend({ keepOnSplit: false }),
  Italic.extend({ keepOnSplit: false }),
  TaskList,
  ChecklistItem.configure({ nested: true }),
  // Styles show it only when there is no text yet.
  Placeholder.configure({ placeholder: t('bodyPlaceholder'), showOnlyCurrent: false }),
  ChecklistSink,
  ChecklistDrag,
  StoredImage.configure(images),
]
