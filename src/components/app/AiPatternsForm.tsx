
import { useActionState } from "react"
import { Button } from "@/components/Button"
import { Label } from "@/components/Label"
import { Textarea } from "@/components/Textarea"
import { saveAiReferrerPatterns } from "@/actions/settings"
import { AI_SOURCES } from "@/lib/constants"
import { StatusMessage } from "./StatusMessage"

export function AiPatternsForm({
  patterns,
}: {
  patterns: Record<string, string[]>
}) {
  const [state, action, pending] = useActionState(saveAiReferrerPatterns, null)

  return (
    <form action={action} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {AI_SOURCES.map((source) => (
          <div key={source.id}>
            <Label htmlFor={`pattern_${source.id}`}>
              <span className="flex items-center gap-2">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: source.color }}
                />
                {source.name}
              </span>
            </Label>
            <Textarea
              id={`pattern_${source.id}`}
              name={`pattern_${source.id}`}
              rows={2}
              defaultValue={(patterns[source.id] ?? []).join("\n")}
              placeholder="one hostname per line"
              className="mt-1.5 font-mono text-xs"
            />
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" isLoading={pending}>
          Save hostnames
        </Button>
        <StatusMessage state={state} />
      </div>
    </form>
  )
}
