import { expect, it } from 'vitest'
import { LoginLimiter, networkOf } from './rate-limit.ts'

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

it('gives a known device its own limit', () => {
  const limiter = new LoginLimiter(() => 0)
  for (let i = 0; i < 100; i++) limiter.attempt('a', `10.0.0.${i}`)
  expect(limiter.attempt('a', '10.0.1.1')).toBeNull()
  for (let i = 0; i < 5; i++) expect(limiter.attempt('a', '10.0.1.1', 'phone')).not.toBeNull()
  expect(limiter.attempt('a', '10.0.2.2', 'phone')).toBeNull()
  expect(limiter.attempt('a', '10.0.1.1', 'laptop')).not.toBeNull()
})

it('counts a whole IPv6 network as one address', () => {
  expect(networkOf('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2::/64')
  expect(networkOf('2001:0DB8:1:2::9')).toBe('2001:db8:1:2::/64')
  expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0::/64')
  expect(networkOf('fe80::1%eth0')).toBe('fe80:0:0:0::/64')
  expect(networkOf('::1')).toBe('0:0:0:0::/64')
  expect(networkOf('::')).toBe('0:0:0:0::/64')
  // Addresses of IPv4 stay apart, however they are written.
  expect(networkOf('1.2.3.4')).toBe('1.2.3.4')
  expect(networkOf('::ffff:1.2.3.4')).not.toBe(networkOf('::ffff:1.2.3.5'))
  expect(networkOf('unknown')).toBe('unknown')

  const limiter = new LoginLimiter(() => 0)
  for (let i = 0; i < 5; i++) limiter.attempt('a', `2001:db8:1:2::${i}`)
  expect(limiter.attempt('a', '2001:db8:1:2:ffff::1')).toBeNull()
  expect(limiter.attempt('a', '2001:db8:1:3::1')).not.toBeNull()
})
