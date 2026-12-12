
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { metricDaily, workspaces } from "@/db/schema"
import { upsertFacts, clearOverride } from "@/db/facts"
import { METRIC_BY_KEY } from "@/lib/constants"
import { manualMetricInputSchema } from "@/lib/manualMetrics"

export type ActionResult =
  | { ok: true; message: string }
  | { ok: false; error: string }

/**
 * Writes a hand-entered number through the same path as every sync, so it
 * shows up on the charts immediately and outranks synced data for that cell.
 */
export async function saveManualMetric(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const parsed = manualMetricInputSchema.safeParse({
    workspaceId: formData.get("workspaceId"),
    date: formData.get("date"),
    metricKey: formData.get("metricKey"),
    value: formData.get("value"),
    note: formData.get("note") || undefined,
  })

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  }
  await requireWorkspaceAccess(String(formData.get("workspaceId") ?? ""))

  const { workspaceId, date, value, metricKey, note } = parsed.data
  const def = METRIC_BY_KEY[metricKey]
  const [workspace] = await db.select({ id: workspaces.id }).from(workspaces)
    .where(eq(workspaces.id, workspaceId)).limit(1)
  if (!workspace) return { ok: false, error: "Workspace not found." }

  if (metricKey === "position") {
    const [impressions] = await db.select({ value: metricDaily.value }).from(metricDaily)
      .where(and(
        eq(metricDaily.workspaceId, workspaceId),
        eq(metricDaily.channelId, def.channel),
        eq(metricDaily.date, date),
        eq(metricDaily.metricKey, "impressions"),
      )).limit(1)
    if (!impressions || impressions.value <= 0) {
      return { ok: false, error: "Enter impressions for this date before average position. They provide its weight." }
    }
  }

  await upsertFacts([{ workspaceId, date, metricKey, channelId: def.channel, value, note, source: "manual" }])

  revalidatePath("/", "layout")
  return {
    ok: true,
    message: `Saved ${def.label} for ${date}.`,
  }
}

export async function removeManualMetric(
  workspaceId: string,
  channelId: string,
  date: string,
  metricKey: string,
): Promise<ActionResult> {
  await requireUser()
  await requireWorkspaceAccess(workspaceId)
  const def = METRIC_BY_KEY[metricKey]
  if (!def || def.channel !== channelId) return { ok: false, error: "Invalid metric." }
  const [entry] = await db.select({ source: metricDaily.source }).from(metricDaily).where(and(
    eq(metricDaily.workspaceId, workspaceId),
    eq(metricDaily.channelId, channelId),
    eq(metricDaily.date, date),
    eq(metricDaily.metricKey, metricKey),
  )).limit(1)
  if (entry?.source !== "manual") return { ok: false, error: "Manual entry not found." }
  await clearOverride(workspaceId, channelId, date, metricKey)
  revalidatePath("/", "layout")
  return { ok: true, message: "Removed. The next sync can repopulate this cell." }
}
