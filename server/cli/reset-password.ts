import { randomInt } from 'node:crypto'
import { hashPassword } from '../auth/passwords.ts'
import { Users } from '../auth/users.ts'
import { loadConfig } from '../config.ts'
import { openAppDb } from '../db/app-db.ts'

// Without characters that are easy to mix up.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

const username = process.argv[2]
if (!username) {
  console.error('Usage: reset-password <username>')
  process.exit(1)
}

const db = openAppDb(loadConfig().dataDir)
const users = new Users(db)
const found = users.find(username)
if (!found) {
  console.error(`There is no user "${username}"`)
  process.exit(1)
}

const password = Array.from({ length: 4 }, () =>
  Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''),
).join('-')
users.setPassword(found.user.id, await hashPassword(password))
db.close()

console.log(`New password for ${found.user.username}: ${password}`)
console.log('All devices were signed out.')
console.log('If sign-in is blocked by too many attempts, wait 15 minutes or restart noteep.')
