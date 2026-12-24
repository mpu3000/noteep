// Filled in by the build, see `vite.config.ts`.
declare const NOTEEP_VERSION: string
declare const NOTEEP_BUILD_TIME: string

export const VERSION = NOTEEP_VERSION
/** Shows whether a device already has the last update. */
export const BUILD_TIME = NOTEEP_BUILD_TIME

/** Offered to every user, as the license asks. */
export const SOURCE_URL = 'https://github.com/mpu3000/noteep'
