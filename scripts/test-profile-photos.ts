/**
 * Profile photos: the Google photo is picked up at sign-in, an upload wins
 * over it, a new upload replaces the old one, and removing the upload brings
 * the Google photo back. Removing a person takes their photo with them.
 *
 *   pnpm test:profile-photos
 */
import { eq } from "drizzle-orm"
import { db } from "../src/db"
import { prepareTestDb } from "./test-db"
import { appUsers, userAvatars } from "../src/db/schema"
import { addUser, getAvatar, getUser, recordSignIn, removeAvatar, removeUser, saveAvatar } from "../src/lib/auth/users"
import { avatarSrc, initials } from "../src/lib/auth/avatar"

const EMAIL = "person@example.com"
const GOOGLE = "https://lh3.googleusercontent.com/a/test=s96-c"

let passed = 0
let failed = 0

function check(label: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` (${detail})` : ""}`)
  if (ok) passed++
  else failed++
}

async function src() {
  const user = await getUser(EMAIL)
  return user ? avatarSrc(user) : "missing user"
}

async function main() {
  await prepareTestDb()
  await addUser(EMAIL)

  check("no photo before the first sign-in", (await src()) === null)

  await recordSignIn(EMAIL, "Pat Example", GOOGLE)
  check("sign-in stores the Google photo", (await src()) === GOOGLE)

  await recordSignIn(EMAIL, "Pat Example", null)
  check("a sign-in without a photo keeps the old one", (await src()) === GOOGLE)

  await saveAvatar(EMAIL, "image/jpeg", Buffer.from("first").toString("base64"))
  const first = (await getUser(EMAIL))!.avatarId!
  check("an upload wins over the Google photo", (await src()) === `/api/avatar/${first}`)

  const stored = await getAvatar(first)
  check("the upload can be read back", Buffer.from(stored?.data ?? "", "base64").toString() === "first")

  await saveAvatar(EMAIL, "image/png", Buffer.from("second").toString("base64"))
  const second = (await getUser(EMAIL))!.avatarId!
  check("a new upload gets a new address", second !== first)
  check("the old upload is deleted", (await getAvatar(first)) === null)

  await recordSignIn(EMAIL, "Pat Example", `${GOOGLE}-new`)
  check("signing in again doesn't replace the upload", (await src()) === `/api/avatar/${second}`)

  await removeAvatar(EMAIL)
  check("removing the upload brings back the Google photo", (await src()) === `${GOOGLE}-new`)
  const left = await db.select().from(userAvatars).where(eq(userAvatars.email, EMAIL))
  check("no uploads are left behind", left.length === 0)

  await saveAvatar(EMAIL, "image/jpeg", Buffer.from("third").toString("base64"))
  await removeUser(EMAIL)
  const retained = await db.select().from(userAvatars).where(eq(userAvatars.email, EMAIL))
  check("revoking access preserves the uploaded photo", retained.length === 1)
  check("the revoked person cannot sign in", (await getUser(EMAIL)) === null)
  check("the retained account is inactive", (await db.select().from(appUsers).where(eq(appUsers.email, EMAIL)))[0]?.active === false)
  await addUser(EMAIL)
  check("reapproval restores the person's photo", (await src()) === `/api/avatar/${retained[0].id}`)

  check("initials from a full name", initials("Pat van Example", EMAIL) === "PE")
  check("initials from one name", initials("pat", EMAIL) === "P")
  check("initials from the email", initials(null, EMAIL) === "P")

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
