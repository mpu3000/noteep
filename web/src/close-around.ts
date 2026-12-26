/**
 * Closes a window by a click next to it. The whole click has to be there, because selecting a text
 * often ends out of the window.
 */
export const closeAround =
  (close: () => void) =>
  (dialog: HTMLDialogElement): (() => void) => {
    let isAround = false
    const onpointerdown = (event: PointerEvent) => (isAround = event.target === dialog)
    const onclick = (event: MouseEvent) => {
      if (isAround && event.target === dialog) close()
    }
    dialog.addEventListener('pointerdown', onpointerdown)
    dialog.addEventListener('click', onclick)
    return () => {
      dialog.removeEventListener('pointerdown', onpointerdown)
      dialog.removeEventListener('click', onclick)
    }
  }
