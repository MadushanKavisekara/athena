
import { Toggle } from "./Toggle"
import { useId, useState, useTransition } from "react"
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { RiArrowDownSLine, RiArrowUpSLine, RiDraggable } from "@remixicon/react"
import { Button } from "@/components/Button"
import { navigation, type NavGroup, type NavItem } from "@/app/siteConfig"
import { updateHiddenPages, updateSidebarOrder } from "@/actions/sidebar"
import { ALWAYS_ON_PAGES, serializeSidebarOrder } from "@/lib/sidebarOrder"
import { cx, focusRing } from "@/lib/utils"

const controlClass = cx("flex size-7 shrink-0 items-center justify-center rounded-md text-(--muted-2) hover:bg-(--ink)/[0.05] hover:text-(--fg) disabled:pointer-events-none disabled:opacity-25", focusRing)

function MoveButtons({ name, index, count, disabled, onMove }: { name: string; index: number; count: number; disabled: boolean; onMove: (from: number, to: number) => void }) {
  return <div className="flex shrink-0 gap-0.5">
    <button type="button" className={controlClass} aria-label={`Move ${name} up`} disabled={disabled || index === 0} onClick={() => onMove(index, index - 1)}><RiArrowUpSLine className="size-4" aria-hidden /></button>
    <button type="button" className={controlClass} aria-label={`Move ${name} down`} disabled={disabled || index === count - 1} onClick={() => onMove(index, index + 1)}><RiArrowDownSLine className="size-4" aria-hidden /></button>
  </div>
}

function SortablePage({ item, section, index, count, disabled, hidden, onToggle, onMove }: { item: NavItem; section: string; index: number; count: number; disabled: boolean; hidden: boolean; onToggle: (href: string, on: boolean) => void; onMove: (from: number, to: number) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.href, disabled })
  const alwaysOn = ALWAYS_ON_PAGES.includes(item.href)
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cx("relative flex items-center gap-2 rounded-lg bg-surface px-2 py-1", isDragging && "z-10 shadow-lg ring-1 ring-(--ink)/20")}>
    <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} className={cx(controlClass, "touch-none cursor-grab active:cursor-grabbing")} aria-label={`Drag ${item.name} in ${section}`} disabled={disabled}><RiDraggable className="size-4" aria-hidden /></button>
    <span className={cx("min-w-0 flex-1 truncate text-xs", hidden ? "text-(--dim) line-through" : "text-(--fg-3)")}>{item.name}</span>
    {alwaysOn ? <span className="shrink-0 text-[11px] text-(--dim)">Always on</span> : <Toggle label={`Show ${item.name}`} on={!hidden} disabled={disabled} onChange={(on) => onToggle(item.href, on)} />}
    <MoveButtons name={`${item.name} in ${section}`} index={index} count={count} disabled={disabled} onMove={onMove} />
  </li>
}

function SortableSection({ group, index, count, disabled, hidden, onToggle, onMove, onItems }: { group: NavGroup; index: number; count: number; disabled: boolean; hidden: string[]; onToggle: (hrefs: string[], on: boolean) => void; onMove: (from: number, to: number) => void; onItems: (id: string, items: NavItem[]) => void }) {
  const id = useId()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: group.id, disabled })
  const moveItem = (from: number, to: number) => onItems(group.id, arrayMove(group.items, from, to))
  const switchable = group.items.map((item) => item.href).filter((href) => !ALWAYS_ON_PAGES.includes(href))
  // A section is on while any of its pages shows; switching it covers them all.
  const sectionOn = group.items.some((item) => !hidden.includes(item.href))
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = group.items.findIndex((item) => item.href === active.id)
    const to = group.items.findIndex((item) => item.href === over.id)
    if (from >= 0 && to >= 0) moveItem(from, to)
  }
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cx("relative rounded-xl border border-(--ink)/[0.08] bg-surface p-2", isDragging && "z-20 shadow-xl ring-1 ring-(--ink)/20")}>
    <div className="mb-1 flex items-center gap-2 px-2 py-1">
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} className={cx(controlClass, "touch-none cursor-grab active:cursor-grabbing")} aria-label={`Drag ${group.section} section`} disabled={disabled}><RiDraggable className="size-4" aria-hidden /></button>
      <h3 className={cx("min-w-0 flex-1 text-sm font-medium", sectionOn ? "text-(--fg)" : "text-(--dim)")}>{group.section}</h3>
      {switchable.length > 0 && <Toggle label={`Show ${group.section} section`} on={sectionOn} disabled={disabled} onChange={(on) => onToggle(switchable, on)} />}
      <MoveButtons name={group.section} index={index} count={count} disabled={disabled} onMove={onMove} />
    </div>
    <DndContext id={id} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={group.items.map((item) => item.href)} strategy={verticalListSortingStrategy}>
        <ul aria-label={`${group.section} pages`} className="space-y-0.5 pl-2">
          {group.items.map((item, itemIndex) => <SortablePage key={item.href} item={item} section={group.section} index={itemIndex} count={group.items.length} disabled={disabled} hidden={hidden.includes(item.href)} onToggle={(href, on) => onToggle([href], on)} onMove={moveItem} />)}
        </ul>
      </SortableContext>
    </DndContext>
  </li>
}

export function SidebarCustomizer({ groups, hidden, workspaceId, workspaceName }: { groups: NavGroup[]; hidden: string[]; workspaceId: string; workspaceName: string }) {
  const id = useId()
  const [savedGroups, setSavedGroups] = useState(groups)
  const [savedHidden, setSavedHidden] = useState(hidden)
  const [draft, setDraft] = useState(groups)
  const [draftHidden, setDraftHidden] = useState(hidden)
  const [error, setError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState("")
  const [pending, startTransition] = useTransition()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  if (groups !== savedGroups || hidden !== savedHidden) {
    setSavedGroups(groups)
    setSavedHidden(hidden)
    setDraft(groups)
    setDraftHidden(hidden)
  }
  const orderDirty = JSON.stringify(serializeSidebarOrder(draft)) !== JSON.stringify(serializeSidebarOrder(groups))
  const hiddenDirty = JSON.stringify([...draftHidden].sort()) !== JSON.stringify([...hidden].sort())
  const dirty = orderDirty || hiddenDirty
  const moveSection = (from: number, to: number) => {
    setDraft((previous) => arrayMove(previous, from, to))
    setAnnouncement(`${draft[from].section} moved to section ${to + 1}.`)
  }
  const onItems = (groupId: string, items: NavItem[]) => {
    setDraft((previous) => previous.map((group) => group.id === groupId ? { ...group, items } : group))
    setAnnouncement(`Page order updated in ${draft.find((group) => group.id === groupId)?.section}.`)
  }
  const onToggle = (hrefs: string[], on: boolean) => {
    setDraftHidden((previous) => on ? previous.filter((href) => !hrefs.includes(href)) : [...new Set([...previous, ...hrefs])])
    const names = draft.flatMap((group) => group.items).filter((item) => hrefs.includes(item.href)).map((item) => item.name)
    setAnnouncement(`${names.join(", ")} ${on ? "turned on" : "turned off"}. Save to apply.`)
  }
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = draft.findIndex((group) => group.id === active.id)
    const to = draft.findIndex((group) => group.id === over.id)
    if (from >= 0 && to >= 0) moveSection(from, to)
  }
  const save = () => startTransition(async () => {
    setError(null)
    try {
      if (orderDirty) {
        const result = await updateSidebarOrder(serializeSidebarOrder(draft))
        if (!result.ok) { setError(result.error); return }
      }
      if (hiddenDirty) {
        const result = await updateHiddenPages(workspaceId, draftHidden)
        if (!result.ok) { setError(result.error); return }
      }
      setAnnouncement("Sidebar saved.")
    } catch { setError("Your sidebar could not be saved. Try again.") }
  })

  return <div className="flex max-h-[70dvh] flex-col">
      <p className="shrink-0 border-b border-(--ink)/[0.06] px-5 py-3 text-xs leading-4 text-(--muted-2)">The order applies to all your websites. Switches turn pages on or off for <span className="text-(--fg-2)">{workspaceName}</span> only. Turning off Audits or Indexing also pauses their weekly checks.</p>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <DndContext id={id} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={draft.map((group) => group.id)} strategy={verticalListSortingStrategy}>
            <ul aria-label="Sidebar sections" className="space-y-3">
              {draft.map((group, index) => <SortableSection key={group.id} group={group} index={index} count={draft.length} disabled={pending} hidden={draftHidden} onToggle={onToggle} onMove={moveSection} onItems={onItems} />)}
            </ul>
          </SortableContext>
        </DndContext>
      </div>
      <div className="shrink-0 border-t border-(--ink)/[0.06] px-5 py-4">
        {error && <p role="alert" className="mb-3 text-xs text-(--bad-text)">{error}</p>}
        <p role="status" className="mb-2 text-xs text-(--fg-3)">{announcement}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="ghost" disabled={pending} onClick={() => { setDraft(navigation); setDraftHidden([]); setAnnouncement("Default order restored and every page turned on. Save to apply it.") }}>Reset to default</Button>
          <div className="flex gap-2"><Button type="button" variant="secondary" disabled={pending || !dirty} onClick={() => { setDraft(groups); setDraftHidden(hidden); setError(null); setAnnouncement("Changes discarded.") }}>Cancel</Button><Button type="button" isLoading={pending} disabled={!dirty} onClick={save}>Save changes</Button></div>
        </div>
      </div>
  </div>
}
