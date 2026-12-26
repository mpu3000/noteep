import { TaskItem } from '@tiptap/extension-list'
import type { ViewMutationRecord } from '@tiptap/pm/view'
import { t } from '../i18n.ts'
import { strike } from '../strike.ts'

/**
 * An item with a handle for moving, see `checklist-drag.ts`. Unlike the original one, checking it
 * does not open the keyboard on a phone.
 */
export const ChecklistItem = TaskItem.extend({
  addNodeView() {
    return ({ node, view, getPos }) => {
      const dom = document.createElement('li')
      const label = document.createElement('label')
      const checkbox = document.createElement('input')
      const contentDOM = document.createElement('div')
      const grip = document.createElement('span')
      label.contentEditable = 'false'
      checkbox.type = 'checkbox'
      grip.contentEditable = 'false'
      grip.className = 'grip'
      grip.title = t('moveItem')
      label.append(checkbox)
      dom.append(label, contentDOM, grip)

      const show = (item: typeof node) => {
        dom.dataset.checked = String(item.attrs.checked)
        checkbox.checked = item.attrs.checked === true
        checkbox.setAttribute('aria-label', item.firstChild?.textContent || t('taskList'))
      }
      show(node)
      // The cursor stays where it was.
      label.addEventListener('mousedown', (event) => event.preventDefault())
      checkbox.addEventListener('change', () => {
        const pos = getPos()
        if (!view.editable || pos === undefined) {
          checkbox.checked = !checkbox.checked
          return
        }
        view.dispatch(view.state.tr.setNodeAttribute(pos, 'checked', checkbox.checked))
        if (checkbox.checked) strike(contentDOM.firstElementChild)
        // With a mouse the next Ctrl+Z belongs to the text. A phone would open the keyboard.
        if (!matchMedia('(pointer: coarse)').matches) view.focus()
      })

      return {
        dom,
        contentDOM,
        update: (item) => {
          if (item.type !== node.type) return false
          show(item)
          return true
        },
        stopEvent: ({ target }) => label.contains(target as Node) || target === grip,
        // Everything around the text belongs to the app, also when the item is being moved.
        ignoreMutation: (mutation: ViewMutationRecord) =>
          mutation.type !== 'selection' &&
          (!contentDOM.contains(mutation.target) ||
            (mutation.type === 'attributes' && mutation.target === contentDOM)),
      }
    }
  },
})
