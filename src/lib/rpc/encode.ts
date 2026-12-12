/**
 * How a button's arguments travel to the server: always as one FormData, so
 * forms and file uploads arrive intact. Plain values go as JSON (dates kept);
 * each FormData argument's fields are copied in under its own prefix.
 */
const ACTION = "__action"
const ARGS = "__args"

type Encoded = { t: "json"; v: unknown } | { t: "form" } | { t: "undef" }

export function encodeCall(name: string, args: unknown[]) {
  const body = new FormData()
  body.set(ACTION, name)
  const described: Encoded[] = args.map((arg, index) => {
    if (arg === undefined) return { t: "undef" }
    if (typeof FormData !== "undefined" && arg instanceof FormData) {
      for (const [key, value] of arg.entries()) body.append(`${index}:${key}`, value)
      return { t: "form" }
    }
    return { t: "json", v: arg }
  })
  body.set(ARGS, JSON.stringify(described, function (key, value) {
    const raw = (this as Record<string, unknown>)[key]
    return raw instanceof Date ? { $date: raw.toISOString() } : value
  }))
  return body
}

export function decodeCall(body: FormData) {
  const name = body.get(ACTION)
  const rawArgs = body.get(ARGS)
  if (typeof name !== "string" || typeof rawArgs !== "string") throw new Error("Unknown action.")
  const described = JSON.parse(rawArgs, (_key, value) =>
    value && typeof value === "object" && typeof value.$date === "string" && Object.keys(value).length === 1
      ? new Date(value.$date)
      : value,
  ) as Encoded[]
  if (!Array.isArray(described) || described.length > 10) throw new Error("Unknown action.")
  const args = described.map((item, index) => {
    if (item.t === "undef") return undefined
    if (item.t === "json") return item.v
    const form = new FormData()
    const prefix = `${index}:`
    for (const [key, value] of body.entries()) {
      if (key.startsWith(prefix)) form.append(key.slice(prefix.length), value)
    }
    return form
  })
  return { name, args }
}
