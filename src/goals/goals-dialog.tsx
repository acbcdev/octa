import { useState } from "react"
import { useHotkeys } from "react-hotkeys-hook"
import { ArrowLeft, Check, Plus } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogTitle } from "@/core/ui/drialog"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { GoalIcon } from "@/goals/goal-card"
import { GoalDetail } from "@/goals/goal-detail"
import { GoalForm } from "@/goals/goal-form"
import type { GoalEntry } from "@/goals/goals"
import { useDeleteGoal } from "@/goals/goals.api"

// Vista completa de metas: lista + detalle (espejo de HabitsDialog).
// Drialog y no ruta: overlay sobre Hoy, sin abrir una pantalla nueva (ui-principles).
export function GoalsDialog({
  current,
  ended,
  initialId,
  startNew,
  onClose,
}: {
  current: GoalEntry[]
  ended: GoalEntry[]
  initialId: string | null
  startNew: boolean
  onClose: () => void
}) {
  const del = useDeleteGoal()
  const initialTab = initialId && ended.some((e) => e.goal.id === initialId) ? "ended" : "current"
  const [tab, setTab] = useState<"current" | "ended">(initialTab)
  const [selId, setSelId] = useState<string | null>(initialId)
  // list: mobile ve la lista (desktop ve lista + detalle). detail/edit/new: panel derecho.
  const [view, setView] = useState<"list" | "detail" | "edit" | "new">(
    startNew ? "new" : initialId ? "detail" : "list",
  )
  const [deleting, setDeleting] = useState<GoalEntry | null>(null)

  const activeTab = ended.length > 0 ? tab : "current"
  const items = activeTab === "ended" ? ended : current
  const index = Math.max(
    items.findIndex((e) => e.goal.id === selId),
    0,
  )
  const selected = view === "new" ? null : (items[index] ?? null)
  const totalCount = current.length + ended.length

  function select(i: number) {
    const next = items[i]
    if (!next) return
    setSelId(next.goal.id)
    setView("detail")
  }

  // Mismo par que HabitsDialog y Notebook (ADR 0024).
  const step = (delta: number) => select(view === "new" ? index : index + delta)
  const hotkeys = {
    enableOnFormTags: true,
    preventDefault: true,
    enabled: !deleting && items.length > 0,
  }
  useHotkeys("alt+j", () => step(1), hotkeys, [index, view, items])
  useHotkeys("alt+k", () => step(-1), hotkeys, [index, view, items])
  useHotkeys(
    "down",
    () => step(1),
    { preventDefault: true, enabled: !deleting && items.length > 0 },
    [index, view, items],
  )
  useHotkeys(
    "up",
    () => step(-1),
    { preventDefault: true, enabled: !deleting && items.length > 0 },
    [index, view, items],
  )

  function closeForm() {
    if (view === "edit") {
      setView("detail")
      return
    }
    if (totalCount === 0) {
      onClose()
      return
    }
    setView("list")
  }

  return (
    <Drialog open onOpenChange={(next) => !next && onClose()}>
      <DrialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        className="gap-0 p-0 md:w-240 md:max-w-240"
      >
        <div className="grid h-[70vh] min-h-0 max-md:h-[85dvh] md:grid-cols-[300px_1fr]">
          <aside
            className={cn(
              "flex min-h-0 flex-col border-r max-md:border-r-0",
              view !== "list" && "max-md:hidden",
            )}
          >
            <div className="flex items-center gap-3 px-4 pt-4 pb-2">
              <DrialogTitle className="flex items-baseline gap-2.5 text-lg font-semibold">
                Metas
                {totalCount > 0 && (
                  <span className="mono-dim text-sm font-normal whitespace-nowrap">
                    {totalCount}
                  </span>
                )}
              </DrialogTitle>
              <Button
                variant="secondary"
                size="sm"
                className="ml-auto"
                onClick={() => setView("new")}
              >
                <Plus />
                Nueva
              </Button>
            </div>

            {ended.length > 0 && (
              <div className="px-4 pb-2">
                <ToggleGroup
                  type="single"
                  aria-label="Mostrar"
                  value={activeTab}
                  onValueChange={(next) => {
                    if (!next) return
                    const nextTab = next as "current" | "ended"
                    setTab(nextTab)
                    const nextItems = nextTab === "ended" ? ended : current
                    setSelId(nextItems[0]?.goal.id ?? null)
                    setView("list")
                  }}
                  className="w-full"
                >
                  <ToggleGroupItem value="current" className="flex-1">
                    En curso
                  </ToggleGroupItem>
                  <ToggleGroupItem value="ended" className="flex-1">
                    Pasadas
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            )}

            {items.length === 0 ? (
              <p className="px-4 py-2 text-sm text-muted-foreground">
                {activeTab === "ended" ? "Sin metas pasadas." : "Sin metas en curso."}
              </p>
            ) : (
              <div
                role="listbox"
                aria-label="Metas"
                className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2 pt-1"
              >
                {items.map((entry, i) => {
                  const on = view !== "new" && entry.goal.id === selected?.goal.id
                  return (
                    <div
                      key={entry.goal.id}
                      role="option"
                      aria-selected={on}
                      onClick={() => select(i)}
                      className={cn(
                        "flex cursor-pointer flex-col gap-1.5 rounded-menu-item px-2.5 py-2 text-sm transition-colors hover:bg-accent",
                        on && "bg-accent font-medium",
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <GoalIcon entry={entry} className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{entry.goal.name}</span>
                        <span className="mono-dim inline-flex shrink-0 items-center gap-1 tabular-nums">
                          {entry.state.met && (
                            <Check aria-hidden size={12} strokeWidth={3} className="text-signal" />
                          )}
                          {Math.floor(entry.state.done * 100)}%
                        </span>
                      </div>
                      <div className="relative h-1 w-full rounded-xs bg-track">
                        <div
                          className={cn(
                            "h-full rounded-xs",
                            entry.state.met ? "bg-signal" : "bg-foreground/80",
                          )}
                          style={{ width: `${entry.state.done * 100}%` }}
                        />
                        {!entry.state.met && !entry.state.ended && entry.state.expected > 0 && (
                          <span
                            aria-hidden
                            className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-xs bg-muted-foreground/70"
                            style={{ left: `${entry.state.expected * 100}%` }}
                          />
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </aside>

          <section
            className={cn("flex min-h-0 min-w-0 flex-col", view === "list" && "max-md:hidden")}
          >
            {view === "new" ? (
              <div className="min-h-0 flex-1 overflow-y-auto">
                {totalCount > 0 && (
                  <div className="flex items-center px-4 pt-3 md:hidden">
                    <Button variant="ghost" size="sm" onClick={() => setView("list")}>
                      <ArrowLeft />
                      Volver
                    </Button>
                  </div>
                )}
                <GoalForm
                  key="new"
                  goal={null}
                  onClose={() => {
                    if (totalCount === 0) onClose()
                    else setView("detail")
                  }}
                />
              </div>
            ) : view === "edit" && selected ? (
              <div className="min-h-0 flex-1 overflow-y-auto">
                <GoalForm
                  key={`edit-${selected.goal.id}`}
                  goal={selected.goal}
                  onClose={closeForm}
                />
              </div>
            ) : selected ? (
              <GoalDetail
                key={selected.goal.id}
                entry={selected}
                onBack={() => setView("list")}
                onEdit={() => setView("edit")}
                onDelete={() => setDeleting(selected)}
              />
            ) : (
              <div className="m-auto flex flex-col items-center gap-3 p-6 text-center">
                <p className="text-sm text-muted-foreground">Todavía no hay metas.</p>
                <Button onClick={() => setView("new")}>
                  <Plus />
                  Nueva meta
                </Button>
              </div>
            )}
          </section>
        </div>
      </DrialogContent>

      <ConfirmDelete
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        what={deleting?.goal.name ?? ""}
        onConfirm={() => {
          if (deleting) {
            const i = items.findIndex((e) => e.goal.id === deleting.goal.id)
            const fallback = items[i + 1] ?? items[i - 1]
            del.mutate(deleting.goal.id)
            setSelId(fallback?.goal.id ?? null)
            if (totalCount <= 1) onClose()
            else setView("list")
          }
          setDeleting(null)
        }}
      />
    </Drialog>
  )
}
