import { expect, it } from 'vitest'
import { LoginLimiter } from './rate-limit.ts'

it('blocks after five failures and unblocks after fifteen minutes', () => {
  let now = 0
  const limiter = new LoginLimiter(() => now)
  for (let i = 0; i < 5; i++) expect(limiter.attempt('a', '1.1.1.1')).not.toBeNull()
  expect(limiter.attempt('a', '1.1.1.1')).toBeNull()
  expect(limiter.attempt('a', '2.2.2.2')).not.toBeNull()
  now = 15 * 60_000
  expect(limiter.attempt('a', '1.1.1.1')).not.toBeNull()
})

it('limits one address across accounts and one account across addresses', () => {
  const byIp = new LoginLimiter(() => 0)
  for (let i = 0; i < 20; i++) expect(byIp.attempt(`user${i}`, '1.1.1.1')).not.toBeNull()
  expect(byIp.attempt('another', '1.1.1.1')).toBeNull()

  const byUser = new LoginLimiter(() => 0)
  for (let i = 0; i < 100; i++) expect(byUser.attempt('a', `10.0.0.${i}`)).not.toBeNull()
  expect(byUser.attempt('a', '10.0.1.1')).toBeNull()
})

it('does not count successful sign-ins', () => {
  const limiter = new LoginLimiter(() => 0)
  for (let i = 0; i < 30; i++) limiter.attempt('a', '1.1.1.1')!()
  expect(limiter.attempt('a', '1.1.1.1')).not.toBeNull()
})
