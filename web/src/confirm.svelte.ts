export interface Question {
  text: string
  /** Says what happens, "OK" would not. */
  action: string
  /** Something will be lost. */
  danger: boolean
}

/** Asks inside the app instead of a window of the browser. */
class Confirmation {
  question = $state.raw<Question | null>(null)
  #resolve: ((agreed: boolean) => void) | null = null

  ask(text: string, action: string, danger = false): Promise<boolean> {
    this.answer(false)
    this.question = { text, action, danger }
    return new Promise((resolve) => (this.#resolve = resolve))
  }

  answer(agreed: boolean) {
    this.question = null
    this.#resolve?.(agreed)
    this.#resolve = null
  }
}

export const confirmation = new Confirmation()
