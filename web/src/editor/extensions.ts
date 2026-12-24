import type { Extensions } from '@tiptap/core'
import { Bold } from '@tiptap/extension-bold'
import { Italic } from '@tiptap/extension-italic'
import { TaskList } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import StarterKit from '@tiptap/starter-kit'
import { t } from '../i18n.ts'
import { ChecklistDrag } from './checklist-drag.ts'
import { ChecklistItem } from './checklist-item.ts'
import { ChecklistSink } from './checklist-sink.ts'
import { StoredImage, type ImageOptions } from './images.ts'
import { isSafeUrl } from './markdown.ts'

/** Exactly what the Markdown converter supports. Add new nodes there first. */
export const extensions = (images: ImageOptions): Extensions => [
  StarterKit.configure({
    blockquote: false,
    bold: false,
    code: false,
    codeBlock: false,
    hardBreak: { keepMarks: false },
    heading: false,
    horizontalRule: false,
    italic: false,
    strike: false,
    trailingNode: false,
    underline: false,
    link: {
      autolink: true,
      defaultProtocol: 'https',
      openOnClick: true,
      isAllowedUri: (url) => isSafeUrl(url),
      // Without this, names like readme.md would become links.
      shouldAutoLink: (url) => /^https?:\/\//i.test(url),
      HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
    },
  }),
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
