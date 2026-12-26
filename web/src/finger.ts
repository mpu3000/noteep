/** After such a pause a finger that is lifted is not a flick. */
const PAUSE_MS = 100

/** Follows a finger in one direction. The speed is in pixels per millisecond. */
export class Finger {
  /** Where it is now. */
  at: number
  speed = 0
  #time: number

  constructor(at: number, { timeStamp }: TouchEvent) {
    this.at = at
    this.#time = timeStamp
  }

  move(at: number, { timeStamp }: TouchEvent) {
    if (timeStamp > this.#time) this.speed = (at - this.at) / (timeStamp - this.#time)
    this.at = at
    this.#time = timeStamp
  }

  lift({ timeStamp }: TouchEvent) {
    if (timeStamp - this.#time > PAUSE_MS) this.speed = 0
  }
}
