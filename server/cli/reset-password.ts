import { hashPassword } from '../auth/passwords.ts'
import { temporaryPassword } from '../auth/random-code.ts'
import { Sessions } from '../auth/sessions.ts'
import { turnOffTwoFactor } from '../auth/two-factor.ts'
import { Users } from '../auth/users.ts'
import { loadConfig } from '../config.ts'
import { backupAppDb, openAppDb } from '../db/app-db.ts'

const username = process.argv[2]
if (!username) {
  console.error('Usage: reset-password <username>')
  process.exit(1)
}

process.umask(0o077)
const { dataDir } = loadConfig()
const db = openAppDb(dataDir)
const users = new Users(db)
const found = users.find(username)
if (!found) {
  console.error(`There is no user "${username}"`)
  process.exit(1)
}

const { id } = found.user
const password = temporaryPassword()
const passwordHash = await hashPassword(password)
db.transaction(() => {
  users.setPassword(id, passwordHash)
  turnOffTwoFactor(db, id)
  new Sessions(db).deleteAll(id)
})()
await backupAppDb(db, dataDir)
db.close()

console.log(`New password for ${found.user.username}: ${password}`)
console.log('2FA is off and all devices were signed out.')
console.log('If sign-in is blocked by too many attempts, wait 15 minutes or restart noteep.')
