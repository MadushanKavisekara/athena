import { format } from "date-fns"
import { ANNOTATION_TYPES, type AnnotationType } from "@/lib/constants"
import { ANNOTATION_COLORS } from "@/lib/chartTheme"
import type { Annotation } from "@/db/schema"
import { fromISO } from "@/lib/dates"

export function AnnotationList({
  annotations,
}: {
  annotations: Annotation[]
}) {
  if (annotations.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-(--muted-2)">
        Nothing marked in this range.
      </p>
    )
  }

  return (
    <ol>
      {annotations.map((a, i) => (
        <li key={a.id} className="relative flex gap-4 pb-5 last:pb-0">
          {/* The line that joins each marker to the next one. */}
          {i < annotations.length - 1 && (
            <span className="absolute top-5 bottom-0 left-[5px] w-px bg-(--ink)/[0.08]" aria-hidden />
          )}
          <span
            className="relative mt-1.5 size-[11px] shrink-0 rounded-full ring-[3px] ring-surface"
            style={{
              backgroundColor:
                ANNOTATION_COLORS[a.type] ?? ANNOTATION_COLORS.other,
            }}
            aria-hidden
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="text-sm font-medium leading-6 text-(--fg)">{a.title}</p>
              <time dateTime={a.date} className="text-xs tabular-nums text-(--muted-2)">
                {formatDay(a.date)}
              </time>
            </div>
            <p className="text-xs leading-4 text-(--muted-2)">
              {ANNOTATION_TYPES[a.type as AnnotationType]?.label ?? a.type}
              {a.workspaceId === null && " · all workspaces"}
            </p>
            {a.description && (
              <p className="mt-1.5 text-sm leading-5 text-(--fg-3)">{a.description}</p>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}

function formatDay(iso: string) {
  return format(fromISO(iso), "d MMM yyyy")
}
