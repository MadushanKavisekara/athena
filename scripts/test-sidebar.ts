import assert from "node:assert/strict"
import { eq } from "drizzle-orm"
import { db } from "../src/db"
import { appUsers, settings, workspaces } from "../src/db/schema"
import { getSidebarNavigation, saveHiddenPages, saveSidebarOrder } from "../src/db/sidebar"
import { navigation } from "../src/app/siteConfig"
import { resolveHiddenPages, resolveSidebarOrder, serializeSidebarOrder, turnedOffPage, visibleGroups } from "../src/lib/sidebarOrder"
import { prepareTestDb } from "./test-db"

async function main() {
  await prepareTestDb()
  const defaultIds = navigation.map((group) => group.id)
  assert(defaultIds.indexOf("signals") < defaultIds.indexOf("research"))
  assert.deepEqual(await getSidebarNavigation("new@example.com"), navigation)
  console.log("PASS new accounts use the default order with Signals before Research")

  const order = serializeSidebarOrder(navigation)
  order.sections = ["research", "channels", "work", "signals", "data"]
  order.items.signals = ["/backlinks", "/competitors", "/keywords", "/annotations"]
  await saveSidebarOrder("FIRST@example.com", order)
  const saved = await getSidebarNavigation("first@example.com")
  assert.equal(saved[0].id, "research")
  assert.equal(saved.find((group) => group.id === "signals")?.items[0].href, "/backlinks")
  assert.deepEqual(await getSidebarNavigation("second@example.com"), navigation)
  console.log("PASS section and page ordering persists, is case-normalized, and is isolated by account")

  const stale = resolveSidebarOrder({ sections: ["research", "research", "removed"], items: { research: ["/research/saved", "/research/saved", "/removed", "/keywords"] } })
  assert.equal(stale.length, navigation.length)
  assert.equal(stale[0].items[0].href, "/research/saved")
  assert.equal(stale[0].items.length, navigation.find((group) => group.id === "research")!.items.length)
  assert.equal(stale.flatMap((group) => group.items).length, navigation.flatMap((group) => group.items).length)
  assert.deepEqual(resolveSidebarOrder({ invalid: true }), navigation)
  console.log("PASS removed, unknown, and duplicate entries are discarded while new sections and pages remain visible")

  await db.insert(settings).values({ key: "sidebar_order:broken@example.com", value: { sections: "broken" } })
  assert.deepEqual(await getSidebarNavigation("broken@example.com"), navigation)
  await saveSidebarOrder("first@example.com", serializeSidebarOrder(navigation))
  assert.deepEqual(await getSidebarNavigation("first@example.com"), navigation)
  const rows = await db.select().from(settings).where(eq(settings.key, "sidebar_order:first@example.com"))
  assert.equal(rows.length, 1)
  console.log("PASS malformed storage falls back safely and resetting replaces the saved order")

  assert.deepEqual(resolveHiddenPages(["/annotations", "/annotations", "/", "/data", "/removed", 4]), [])
  assert.deepEqual(resolveHiddenPages(["/annotations", "/annotations", "/", "/data", "/removed"]), ["/annotations"])
  const research = navigation.find((group) => group.id === "research")!.items.map((item) => item.href)
  const visible = visibleGroups(navigation, ["/annotations", ...research])
  assert(!visible.some((group) => group.id === "research"))
  assert(!visible.flatMap((group) => group.items).some((item) => item.href === "/annotations"))
  assert.equal(visible.find((group) => group.id === "work")?.items.length, 3)
  console.log("PASS Overview stays on, unknown pages are dropped, and a fully turned-off section disappears")

  assert.equal(turnedOffPage("/audits/run_1", ["/audits"])?.name, "Audits")
  assert.equal(turnedOffPage("/audits", ["/audits"])?.name, "Audits")
  assert.equal(turnedOffPage("/research/keywords", ["/keywords"]), undefined)
  assert.equal(turnedOffPage("/keywords-old", ["/keywords"]), undefined)
  assert.equal(turnedOffPage("/", ["/content"]), undefined)
  console.log("PASS a turned-off page covers its sub-pages without catching similar addresses")

  await db.insert(appUsers).values({ email: "owner@example.com" }).onConflictDoNothing()
  await db.insert(workspaces).values([
    { id: "ws_side_a", ownerEmail: "owner@example.com", name: "A", slug: "side-a", domain: "a.example" },
    { id: "ws_side_b", ownerEmail: "owner@example.com", name: "B", slug: "side-b", domain: "b.example" },
  ])
  assert.deepEqual(await saveHiddenPages("ws_side_a", ["/audits", "/", "/audits"]), ["/audits"])
  const [a, b] = await Promise.all(["ws_side_a", "ws_side_b"].map(async (id) => (await db.select().from(workspaces).where(eq(workspaces.id, id)))[0]))
  assert.deepEqual(a.hiddenPages, ["/audits"])
  assert.deepEqual(b.hiddenPages, [])
  console.log("PASS turned-off pages are saved per website and cleaned before saving")
  console.log("Sidebar tests passed.")
}
main().then(() => process.exit(0)).catch((error) => { console.error(error); process.exit(1) })
