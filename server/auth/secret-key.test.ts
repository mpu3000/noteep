import { chmod, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { SecretKey } from './secret-key.ts'

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'noteep-'))
})
afterEach(() => rm(dir, { recursive: true, force: true }))

it('keeps one key, readable only by the app', async () => {
  const text = SecretKey.open(dir).encrypt(Buffer.from('secret'), 'a')
  expect(await readdir(dir)).toEqual(['secret.key'])
  expect((await stat(join(dir, 'secret.key'))).mode & 0o777).toBe(0o600)
  const again = SecretKey.open(dir)
  expect(again.decrypt(text, 'a')).toEqual(Buffer.from('secret'))
  expect(again.decrypt(text, 'b')).toBeNull()
  expect(again.hash('x', 'a')).not.toBe(again.hash('x', 'b'))
})

it('does not read data of another key or damaged data', async () => {
  const text = SecretKey.open(dir).encrypt(Buffer.from('secret'), 'a')
  await rm(join(dir, 'secret.key'))
  expect(SecretKey.open(dir).decrypt(text, 'a')).toBeNull()
  expect(SecretKey.open(dir).decrypt('', 'a')).toBeNull()
})

it('never replaces a damaged key', async () => {
  await writeFile(join(dir, 'secret.key'), 'oops')
  await chmod(join(dir, 'secret.key'), 0o600)
  expect(() => SecretKey.open(dir)).toThrow('damaged')
})
