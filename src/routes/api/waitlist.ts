import { createFileRoute } from "@tanstack/react-router"
import { isSameOrigin, requestOrigin } from "@/lib/appOrigin"
import { joinWaitlist } from "@/lib/waitlist"
import { consumeRequestLimit, requestClient, RequestLimitError } from "@/lib/requestLimits"

/** The public waitlist form posts here. */
export const Route = createFileRoute("/api/waitlist")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let origin: string
        try { origin = requestOrigin(request) } catch { return new Response("Use Athena's configured address.", { status: 400 }) }
        if (!isSameOrigin(request)) return new Response("Use the waitlist form on Athena.", { status: 403 })
        const go = (query: string) => new Response(null, { status: 303, headers: { Location: `${origin}/waitlist?${query}`, "Cache-Control": "private, no-store" } })
        try {
          await consumeRequestLimit("waitlist", requestClient(request.headers), { count: 10, seconds: 600 })
          await consumeRequestLimit("waitlist-total", "installation", { count: 100, seconds: 600 })
          // Bound the stream as well as Content-Length before parsing the native form.
          if (!request.body) return go("error=details")
          const reader = request.body.getReader()
          const chunks: Uint8Array[] = []
          let size = 0
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            size += value.byteLength
            if (size > 8192) { await reader.cancel(); return go("error=details") }
            chunks.push(value)
          }
          const form = new URLSearchParams(Buffer.concat(chunks).toString("utf8"))
          if (form.get("company")) return go("joined=1")
          const result = await joinWaitlist({ email: (form.get("email") ?? "").trim(), name: form.get("name") ?? "", website: form.get("website") ?? "" })
          return go(result.ok ? "joined=1" : "error=details")
        } catch (error) {
          return go(error instanceof RequestLimitError ? "error=limit" : "error=unavailable")
        }
      },
    },
  },
})
