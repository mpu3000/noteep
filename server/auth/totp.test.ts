import { expect, it } from 'vitest'
import { codeForStep, matchingStep, secretFromBase32, stepAt, toBase32 } from './totp.ts'

const SECRET = Buffer.from('12345678901234567890')

// RFC 6238, appendix B, last six digits.
it.each([
  [59, '287082'],
  [1111111109, '081804'],
  [1111111111, '050471'],
  [1234567890, '005924'],
  [2000000000, '279037'],
  [20000000000, '353130'],
])('gives the code from the standard at %i s', (seconds, code) => {
  expect(codeForStep(SECRET, stepAt(seconds * 1000))).toBe(code)
})

it('accepts a clock that is one step off, not more', () => {
  const code = codeForStep(SECRET, 100)
  const at = (step: number) => matchingStep(SECRET, code, step * 30_000)
  expect([98, 99, 100, 101, 102].map(at)).toEqual([null, 100, 100, 100, null])
  expect(matchingStep(SECRET, '', 0)).toBeNull()
  expect(matchingStep(SECRET, '12345é', 0)).toBeNull()
})

it('writes secrets the way authenticator apps read them', () => {
  expect(toBase32(SECRET)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  expect(secretFromBase32(toBase32(SECRET))).toEqual(SECRET)
  expect(secretFromBase32('GEZDGNBV')).toBeNull()
})
