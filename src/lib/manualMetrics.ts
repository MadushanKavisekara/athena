import { z } from "zod"
import { METRIC_BY_KEY } from "./constants"
import { isoDateSchema } from "./outcomes"

export const manualMetricInputSchema = z.object({
  workspaceId: z.string().trim().min(1),
  date: isoDateSchema,
  metricKey: z.string().trim().min(1),
  value: z.coerce.number().finite().nonnegative(),
  note: z.string().trim().max(500).optional(),
}).superRefine((entry, ctx) => {
  const def = METRIC_BY_KEY[entry.metricKey]
  if (!def || def.aggregation === "derived") {
    ctx.addIssue({ code: "custom", path: ["metricKey"], message: "Choose a metric that can be entered directly." })
  } else if (def.format === "number" && !Number.isInteger(entry.value)) {
    ctx.addIssue({ code: "custom", path: ["value"], message: "Use a whole number for this metric." })
  } else if (def.key === "position" && entry.value <= 0) {
    ctx.addIssue({ code: "custom", path: ["value"], message: "Position must be greater than zero." })
  }
})
