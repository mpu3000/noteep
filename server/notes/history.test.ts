import { expect, it } from 'vitest'
import { expiredSnapshots } from './history.ts'

const now = new Date('2026-12-18T12:00:00Z')
const at = (time: string) => new Date(time)

it('keeps the newest versions and the last one from recent days of editing', () => {
  const kept = [
    at('2026-12-18T11:00:00Z'),
    at('2026-12-18T10:00:00Z'),
    at('2026-12-17T20:00:00Z'),
    at('2026-11-02T08:00:00Z'),
  ]
  const expired = [
    at('2026-12-18T09:00:00Z'),
    at('2026-12-17T08:00:00Z'),
    at('2026-11-02T07:00:00Z'),
    at('2026-10-01T08:00:00Z'),
  ]
  const result = expiredSnapshots([...expired, ...kept], now, { versions: 2, days: 2 })
  expect(new Set(result)).toEqual(new Set(expired))
})

it('deletes nothing below the limits', () => {
  expect(expiredSnapshots([now], now, { versions: 20, days: 5 })).toEqual([])
})
