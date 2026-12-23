import type { Extensions } from '@tiptap/core'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import StarterKit from '@tiptap/starter-kit'
import { t } from '../i18n.ts'
import { ChecklistSink } from './checklist-sink.ts'
import { isSafeUrl } from './markdown.ts'

/** Exactly what the Markdown converter supports. Add new nodes there first. */
export const extensions = (): Extensions => [
  StarterKit.configure({
    blockquote: false,
    code: false,
    codeBlock: false,
    heading: false,
    horizontalRule: false,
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
  TaskList,
  TaskItem.configure({
    nested: true,
    a11y: { checkboxLabel: (node) => node.textContent || t('taskList') },
  }),
  Placeholder.configure({ placeholder: t('bodyPlaceholder') }),
  ChecklistSink,
]
