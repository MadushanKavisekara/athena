import assert from "node:assert/strict"
import { eq } from "drizzle-orm"
import { db } from "../src/db"
import { annotations, appUsers, keywords, settings, workspaces } from "../src/db/schema"
import { purgeAccount } from "../src/db/deleteData"
import { isSignupOpen, setSignupOpen } from "../src/lib/auth/signup"
import { getUser, removeUser, signUpUser } from "../src/lib/auth/users"
import { prepareTestDb } from "./test-db"

async function main() {
  await prepareTestDb()

  assert.equal(await isSignupOpen(), true)
  assert.equal(await signUpUser("New@Example.com"), true)
  assert.equal((await getUser("new@example.com"))?.role, "member")
  assert.equal(await signUpUser("new@example.com"), false)
  console.log("PASS open sign-up creates a member account once, with the email lower-cased")

  await removeUser("new@example.com")
  assert.equal(await signUpUser("new@example.com"), false)
  assert.equal(await getUser("new@example.com"), null)
  console.log("PASS signing up again does not bring back a person the owner removed")

  await setSignupOpen(false)
  assert.equal(await isSignupOpen(), false)
  await setSignupOpen(true)
  assert.equal(await isSignupOpen(), true)
  console.log("PASS the owner can close and reopen sign-up")

  await db.insert(appUsers).values([{ email: "leaver@example.com" }, { email: "stayer@example.com" }])
  await db.insert(workspaces).values([
    { id: "ws_leave", ownerEmail: "leaver@example.com", name: "Leave", slug: "leave", domain: "leave.example" },
    { id: "ws_stay", ownerEmail: "stayer@example.com", name: "Stay", slug: "stay", domain: "stay.example" },
  ])
  await db.insert(keywords).values([
    { id: "kw_leave", workspaceId: "ws_leave", keyword: "leave" },
    { id: "kw_stay", workspaceId: "ws_stay", keyword: "stay" },
  ])
  await db.insert(annotations).values([
    { id: "an_leave", ownerEmail: "leaver@example.com", date: "2026-12-01", title: "Mine" },
    { id: "an_stay", ownerEmail: "stayer@example.com", date: "2026-12-01", title: "Theirs" },
  ])
  await db.insert(settings).values([
    { key: "sidebar_order:leaver@example.com", value: {} },
    { key: "sidebar_order:stayer@example.com", value: {} },
  ])

  await purgeAccount("Leaver@example.com")
  assert.equal((await db.select().from(appUsers).where(eq(appUsers.email, "leaver@example.com"))).length, 0)
  assert.equal((await db.select().from(workspaces).where(eq(workspaces.ownerEmail, "leaver@example.com"))).length, 0)
  assert.equal((await db.select().from(keywords).where(eq(keywords.workspaceId, "ws_leave"))).length, 0)
  assert.equal((await db.select().from(annotations).where(eq(annotations.id, "an_leave"))).length, 0)
  assert.equal((await db.select().from(settings).where(eq(settings.key, "sidebar_order:leaver@example.com"))).length, 0)
  console.log("PASS deleting an account removes its workspaces, their data, its notes and its settings")

  assert.equal((await db.select().from(workspaces).where(eq(workspaces.id, "ws_stay"))).length, 1)
  assert.equal((await db.select().from(keywords).where(eq(keywords.id, "kw_stay"))).length, 1)
  assert.equal((await db.select().from(annotations).where(eq(annotations.id, "an_stay"))).length, 1)
  assert.equal((await db.select().from(settings).where(eq(settings.key, "sidebar_order:stayer@example.com"))).length, 1)
  console.log("PASS other people's accounts and data are untouched")
  console.log("Account tests passed.")
}
main().then(() => process.exit(0)).catch((error) => { console.error(error); process.exit(1) })
