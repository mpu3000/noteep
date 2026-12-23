import { resolve } from 'node:path'

export interface Config {
  port: number
  dataDir: string
  publicUrl: URL | null
  trustProxy: boolean
  historyVersions: number
  historyDays: number
}

const integer = (name: string, value: string | undefined, fallback: number, min: number) => {
  if (value === undefined || value === '') return fallback
  const number = Number(value)
  if (!Number.isInteger(number) || number < min) {
    throw new Error(`${name} must be a whole number of at least ${min}, got "${value}"`)
  }
  return number
}

const boolean = (name: string, value: string | undefined) => {
  if (value === undefined || value === '' || value === 'false') return false
  if (value === 'true') return true
  throw new Error(`${name} must be true or false, got "${value}"`)
}

const url = (name: string, value: string | undefined) => {
  if (!value) return null
  if (!URL.canParse(value)) throw new Error(`${name} must be a full URL, got "${value}"`)
  return new URL(value)
}

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => ({
  port: integer('PORT', env.PORT, 8091, 1),
  dataDir: resolve(env.DATA_DIR || '/data'),
  publicUrl: url('PUBLIC_URL', env.PUBLIC_URL),
  trustProxy: boolean('TRUST_PROXY', env.TRUST_PROXY),
  historyVersions: integer('HISTORY_VERSIONS', env.HISTORY_VERSIONS, 20, 1),
  historyDays: integer('HISTORY_DAYS', env.HISTORY_DAYS, 5, 0),
})
