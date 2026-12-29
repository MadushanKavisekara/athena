import { z } from "zod"

export const httpUrlSchema = z.string().trim().url("Use a complete web address").max(2000).refine((value) => {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password
}, "Use an HTTP or HTTPS address without a password")
