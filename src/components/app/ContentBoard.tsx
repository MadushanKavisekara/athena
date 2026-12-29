
import { useCanEdit } from "@/components/app/Access"
import * as React from "react"
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { RiAlertFill, RiMore2Fill, RiTimeLine } from "@remixicon/react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu"
import { moveContentItem } from "@/actions/content"
import { CONTENT_STATUSES, type ContentStatus } from "@/lib/constants"
import { cx, focusRing } from "@/lib/utils"
import type { BoardItem } from "@/db/outcomes"
import {
  BlockedTag,
  DeleteContentItemDialog,
  EditContentItemDialog,
} from "./ContentTracker"
import { StatusMessage, type Status } from "./StatusMessage"
import { tagSizeClasses } from "./tagStyle"

type Columns = Record<ContentStatus, string[]>

const STATUS_IDS = CONTENT_STATUSES.map((s) => s.id)

/** How far along each stage is, drawn as a filling circle in the column header. */
const STAGE_ICON: Record<ContentStatus, { fill: number; color: string }> = {
  planned: { fill: 0, color: "text-(--fg-3)" },
  research: { fill: 0.25, color: "text-(--chart-2)" },
  writing: { fill: 0.5, color: "text-(--accent)" },
  review: { fill: 0.75, color: "text-(--chart-3)" },
  published: { fill: 1, color: "text-(--chart-5)" },
}

const PRIORITY_BARS: Record<string, number> = { high: 3, medium: 2, low: 1 }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function group(items: BoardItem[]): Columns {
  const columns = Object.fromEntries(STATUS_IDS.map((id) => [id, []])) as unknown as Columns
  const sorted = [...items].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )
  for (const item of sorted) {
    const status = (STATUS_IDS as string[]).includes(item.status)
      ? (item.status as ContentStatus)
      : "planned"
    columns[status].push(item.id)
  }
  return columns
}

export function ContentBoard({
  items,
  workspaceId,
  defaultDate,
  keywordOptions,
}: {
  items: BoardItem[]
  workspaceId: string
  defaultDate: string
  keywordOptions: string[]
}) {
  const [byId, setById] = React.useState(() => new Map(items.map((i) => [i.id, i])))
  const [columns, setColumns] = React.useState<Columns>(() => group(items))
  const [activeId, setActiveId] = React.useState<string | null>(null)
  const [message, setMessage] = React.useState<Status>(null)
  const snapshot = React.useRef<Columns | null>(null)

  // Fresh data from the server replaces the local copy.
  const [syncedItems, setSyncedItems] = React.useState(items)
  if (items !== syncedItems) {
    setSyncedItems(items)
    setById(new Map(items.map((i) => [i.id, i])))
    setColumns(group(items))
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const findColumn = React.useCallback(
    (id: string, cols = columns): ContentStatus | undefined => {
      if ((STATUS_IDS as string[]).includes(id)) return id as ContentStatus
      return STATUS_IDS.find((status) => cols[status].includes(id))
    },
    [columns],
  )

  const move = React.useCallback(
    async (id: string, status: ContentStatus, list: string[]) => {
      const previous = byId.get(id)
      if (!previous) return
      const index = list.indexOf(id)
      setById((map) => {
        const next = new Map(map)
        list.forEach((cardId, i) => {
          const card = next.get(cardId)
          if (card) next.set(cardId, { ...card, sortOrder: i + 1 })
        })
        next.set(id, { ...previous, status, sortOrder: index + 1 })
        return next
      })
      const result = await moveContentItem({ workspaceId, id, status, orderedIds: list })
      if (!result.ok) {
        setMessage(result)
        setById(new Map(byId))
        setColumns(group([...byId.values()]))
      } else {
        setMessage(null)
      }
    },
    [byId, workspaceId],
  )

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id))
    snapshot.current = columns
  }

  function onDragOver({ active, over }: DragOverEvent) {
    if (!over) return
    const activeKey = String(active.id)
    const overKey = String(over.id)
    const from = findColumn(activeKey)
    const to = findColumn(overKey)
    if (!from || !to || from === to) return

    setColumns((cols) => {
      const target = cols[to]
      const overIndex = target.indexOf(overKey)
      const index = overIndex >= 0 ? overIndex : target.length
      return {
        ...cols,
        [from]: cols[from].filter((id) => id !== activeKey),
        [to]: [...target.slice(0, index), activeKey, ...target.slice(index)],
      }
    })
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null)
    const activeKey = String(active.id)
    if (!over) {
      if (snapshot.current) setColumns(snapshot.current)
      return
    }
    const column = findColumn(activeKey)
    if (!column) return
    let list = columns[column]
    const from = list.indexOf(activeKey)
    const to = list.indexOf(String(over.id))
    if (to >= 0 && from !== to) {
      list = arrayMove(list, from, to)
      setColumns((cols) => ({ ...cols, [column]: list }))
    }
    const before = snapshot.current?.[column]
    const unchanged =
      before && before.length === list.length && before.every((id, i) => id === list[i])
    if (!unchanged) void move(activeKey, column, list)
  }

  /** Menu and keyboard fallback: send a card to the bottom of a column. */
  function moveTo(id: string, status: ContentStatus) {
    const from = findColumn(id)
    if (!from || from === status) return
    const list = [...columns[status], id]
    setColumns((cols) => ({
      ...cols,
      [from]: cols[from].filter((x) => x !== id),
      [status]: list,
    }))
    void move(id, status, list)
  }

  const active = activeId ? byId.get(activeId) : null

  return (
    <div>
      <StatusMessage state={message} className="mb-3" />
      <DndContext
        id="content-board"
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setActiveId(null)
          if (snapshot.current) setColumns(snapshot.current)
        }}
      >
        <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          <div className="grid min-w-[1100px] grid-cols-5 items-start gap-3">
            {CONTENT_STATUSES.map((status) => (
              <BoardColumn
                key={status.id}
                status={status.id}
                label={status.label}
                ids={columns[status.id]}
              >
                {columns[status.id].map((id) => {
                  const item = byId.get(id)
                  if (!item) return null
                  return (
                    <SortableCard
                      key={id}
                      item={item}
                      workspaceId={workspaceId}
                      defaultDate={defaultDate}
                      keywordOptions={keywordOptions}
                      today={defaultDate}
                      onMove={(to) => moveTo(id, to)}
                    />
                  )
                })}
              </BoardColumn>
            ))}
          </div>
        </div>
        <DragOverlay>
          {active ? <CardBody item={active} today={defaultDate} dragging /> : null}
        </DragOverlay>
      </DndContext>
    </div>
  )
}

function BoardColumn({
  status,
  label,
  ids,
  children,
}: {
  status: ContentStatus
  label: string
  ids: string[]
  children: React.ReactNode
}) {
  const canChange = useCanEdit()
  const { setNodeRef, isOver } = useDroppable({ id: status })
  return (
    <section
      aria-label={label}
      className={cx(
        "lane flex flex-col p-1.5 transition-colors",
        isOver && "bg-(--ink)/[0.035]",
      )}
    >
      <header className="flex h-9 items-center gap-2 px-2">
        <StageIcon status={status} />
        <h3 className="text-sm font-medium leading-5 text-(--fg)">{label}</h3>
        <span className="rounded-md bg-(--ink)/[0.06] px-1.5 text-xs leading-5 tabular-nums text-(--fg-3)">
          {ids.length}
        </span>
      </header>
      <SortableContext id={status} items={ids} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="flex min-h-16 flex-col gap-1.5">
          {children}
          {ids.length === 0 && (
            <p className="flex flex-1 items-center justify-center px-2 py-5 text-center text-xs text-(--line-strong)">
              {canChange ? "Drop a blog here" : "Nothing here"}
            </p>
          )}
        </div>
      </SortableContext>
    </section>
  )
}

function StageIcon({ status }: { status: ContentStatus }) {
  const { fill, color } = STAGE_ICON[status]
  if (fill === 1) {
    return (
      <svg viewBox="0 0 16 16" className={cx("size-3.5 shrink-0", color)} aria-hidden>
        <circle cx="8" cy="8" r="7" fill="currentColor" />
        <path
          d="M5 8.2 7 10.2 11 6"
          fill="none"
          stroke="var(--panel)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  // A pie slice that starts at twelve o'clock and sweeps clockwise.
  const angle = fill * 2 * Math.PI
  const x = 8 + 4 * Math.sin(angle)
  const y = 8 - 4 * Math.cos(angle)
  const large = fill > 0.5 ? 1 : 0
  return (
    <svg viewBox="0 0 16 16" className={cx("size-3.5 shrink-0", color)} aria-hidden>
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      {fill === 0.5 ? (
        <path d="M8 4 A4 4 0 0 1 8 12 Z" fill="currentColor" />
      ) : fill > 0 ? (
        <path d={`M8 8 L8 4 A4 4 0 ${large} 1 ${x} ${y} Z`} fill="currentColor" />
      ) : null}
    </svg>
  )
}

function SortableCard({
  item,
  workspaceId,
  defaultDate,
  keywordOptions,
  today,
  onMove,
}: {
  item: BoardItem
  workspaceId: string
  defaultDate: string
  keywordOptions: string[]
  today: string
  onMove: (status: ContentStatus) => void
}) {
  const canChange = useCanEdit()
  const [editing, setEditing] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id, disabled: !canChange })

  if (!canChange) return <div ref={setNodeRef}><CardBody item={item} today={today} /></div>

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cx("group relative", isDragging && "opacity-40")}
    >
      <div
        {...attributes}
        {...listeners}
        role="button"
        aria-label={`${item.title}. Press space to pick up, or enter to edit.`}
        onClick={() => setEditing(true)}
        onKeyDown={(event) => {
          listeners?.onKeyDown?.(event)
          if (event.key === "Enter") setEditing(true)
        }}
        className={cx("cursor-grab rounded-xl active:cursor-grabbing", focusRing)}
      >
        <CardBody item={item} today={today} />
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`More actions for ${item.title}`}
            className={cx(
              "absolute right-1.5 top-1.5 rounded-md p-1 text-(--dim) opacity-0 transition-opacity hover:bg-(--ink)/[0.06] [@media(hover:none)]:opacity-100 hover:text-(--fg) focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100",
              focusRing,
            )}
          >
            <RiMore2Fill className="size-4" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onSelect={() => setEditing(true)}>Edit</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Move to</DropdownMenuLabel>
          {CONTENT_STATUSES.filter((s) => s.id !== item.status).map((s) => (
            <DropdownMenuItem key={s.id} onSelect={() => onMove(s.id)}>
              {s.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => setDeleting(true)}
            className="text-(--bad-text) dark:text-(--bad-text)"
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DeleteContentItemDialog
        item={item}
        workspaceId={workspaceId}
        open={deleting}
        onOpenChange={setDeleting}
      />
      <EditContentItemDialog
        item={item}
        workspaceId={workspaceId}
        defaultDate={defaultDate}
        keywordOptions={keywordOptions}
        open={editing}
        onOpenChange={setEditing}
      />
    </div>
  )
}

function CardBody({
  item,
  today,
  dragging,
}: {
  item: BoardItem
  today: string
  dragging?: boolean
}) {
  const published = item.status === "published"
  const date = published ? item.publishedAt : item.plannedPublishDate
  const daysLeft = date ? daysBetween(today, date) : null
  const overdue = !published && daysLeft !== null && daysLeft < 0
  const dueToday = !published && daysLeft === 0
  const priority = item.keywordPriority

  return (
    <article
      className={cx(
        // One layer only: the lane is the outer layer for the cards inside it.
        "panel card-interactive p-3 text-left shadow-[0_0_0_1px_color-mix(in_srgb,var(--ink)_8%,transparent),inset_0_1px_0_color-mix(in_srgb,var(--ink)_4%,transparent),0_1px_2px_rgba(0,0,0,0.35)]",
        item.blocked && "shadow-[0_0_0_1px_rgba(239,68,68,0.3),0_1px_2px_rgba(0,0,0,0.35)]!",
        dragging && "rotate-1 bg-surface-hover shadow-[0_0_0_1px_color-mix(in_srgb,var(--ink)_10%,transparent),0_12px_32px_rgba(0,0,0,0.5)]!",
      )}
    >
      <p className="line-clamp-2 pr-5 text-sm font-medium leading-5 text-(--fg)">
        {item.title}
      </p>
      {item.targetKeyword && (
        <p className="mt-0.5 truncate text-xs leading-4 text-(--muted-2)" title={item.targetKeyword}>
          {item.targetKeyword}
        </p>
      )}

      {(priority || date || item.kind === "refresh" || item.blocked) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs leading-4 text-(--muted-2)">
          {priority && <PriorityBars priority={priority} />}
          {date && (
            <span
              className={cx(
                "inline-flex items-center gap-1",
                overdue && "text-(--bad-text)",
              )}
            >
              {overdue && <RiTimeLine className="size-3" aria-label="Overdue" />}
              {dueToday && (
                <RiAlertFill className="size-3 text-(--warn-text)" aria-label="Due today" />
              )}
              {formatDay(date, daysLeft)}
            </span>
          )}
          {(item.kind === "refresh" || item.blocked) && (
            <span className="ml-auto flex items-center gap-1.5">
              {item.blocked && <BlockedTag reason={item.blockedReason} />}
              {item.kind === "refresh" && (
                <span className={cx(tagSizeClasses, "bg-(--ink)/[0.06] text-(--fg-3)")}>
                  Refresh
                </span>
              )}
            </span>
          )}
        </div>
      )}
      {item.blocked && item.blockedReason && (
        <p className="mt-1.5 line-clamp-2 text-xs leading-4 text-(--bad-text)/80">
          {item.blockedReason}
        </p>
      )}
    </article>
  )
}

/** Three signal bars, filled to the keyword's priority. */
function PriorityBars({ priority }: { priority: string }) {
  const filled = PRIORITY_BARS[priority] ?? 0
  return (
    <svg
      viewBox="0 0 12 12"
      className="size-3 shrink-0 text-(--fg-3)"
      role="img"
      aria-label={`${priority} priority`}
    >
      <title>{`${priority[0].toUpperCase()}${priority.slice(1)} priority`}</title>
      {[4, 7, 10].map((height, i) => (
        <rect
          key={height}
          x={1 + i * 4}
          y={11 - height}
          width="2.2"
          height={height}
          rx="0.6"
          fill="currentColor"
          opacity={i < filled ? 1 : 0.25}
        />
      ))}
    </svg>
  )
}

function daysBetween(fromIso: string, toIso: string) {
  const [fy, fm, fd] = fromIso.split("-").map(Number)
  const [ty, tm, td] = toIso.split("-").map(Number)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
}

function formatDay(iso: string, daysLeft: number | null) {
  if (daysLeft === 0) return "Today"
  if (daysLeft === -1) return "Yesterday"
  if (daysLeft === 1) return "Tomorrow"
  const [, month, day] = iso.split("-").map(Number)
  return `${day} ${MONTHS[month - 1]}`
}
