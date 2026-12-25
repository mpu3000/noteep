/** Everything that moves is short. Nothing moves when the system asks for less motion. */
export const isStill = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

export const duration = (ms: number): number => (isStill() ? 0 : ms)
