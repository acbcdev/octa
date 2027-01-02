import { useState } from "react"
import { useHotkeys } from "react-hotkeys-hook"
import { Plus } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { shortDay } from "@/core/lib/day"
import { cn } from "@/core/lib/utils"
import type { DueItem } from "@/core/types/database"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogTitle } from "@/core/ui/drialog"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { amountText, CYCLES, whenText, type Due } from "@/due/due"
import { useDeleteDue } from "@/due/due.api"
import { DueForm } from "@/due/due-form"

const SOON = 7
type Filter = "all" | "subscription" | "date"

// Vista completa de Suscripciones y fechas: lista + ficha editable (hermana de HabitsDialog y
// GoalsDialog). Drialog y no ruta: overlay sobre Hoy, sin reabrir el límite de pantallas.
export function DueDialog({
  rows,
  monthly,
  initialId,
  startNew,
  onClose,
}: {
  rows: Due[]
  monthly: { currency: string; amount: number }[]
  initialId: string | null
  startNew: boolean
  onClose: () => void
}) {
  const remove = useDeleteDue()
  const [filter, setFilter] = useState<Filter>("all")
  const [selId, setSelId] = useState<string | null>(initialId)
  const [view, setView] = useState<"list" | "detail" | "new">(
    startNew ? "new" : initialId ? "detail" : "list",
  )
  const [deleting, setDeleting] = useState<DueItem | null>(null)

  const creating = view === "new"
  const hasSubs = rows.some((r) => r.item.cycle !== null)
  const hasDates = rows.some((r) => r.item.cycle === null)
  const activeFilter = hasSubs && hasDates ? filter : "all"

  const filtered = rows.filter((r) => {
    if (activeFilter === "subscription") return r.item.cycle !== null
    if (activeFilter === "date") return r.item.cycle === null
    return true
  })

  const index = Math.max(
    filtered.findIndex((r) => r.item.id === selId),
    0,
  )
  const current = creating ? null : (filtered[index]?.item ?? null)

  function select(i: number) {
    const next = filtered[i]
    if (!next) return
    setView("detail")
    setSelId(next.item.id)
  }

  // Mismo par que HabitsDialog y GoalsDialog (ADR 0024).
  const step = (delta: number) => select(creating ? index : index + delta)
  const hotkeys = {
    enableOnFormTags: true,
    preventDefault: true,
    enabled: !deleting && filtered.length > 0,
  }
  useHotkeys("alt+j", () => step(1), hotkeys, [index, creating, filtered])
  useHotkeys("alt+k", () => step(-1), hotkeys, [index, creating, filtered])
  useHotkeys(
    "down",
    () => step(1),
    { preventDefault: true, enabled: !deleting && filtered.length > 0 },
    [index, creating, filtered],
  )
  useHotkeys(
    "up",
    () => step(-1),
    { preventDefault: true, enabled: !deleting && filtered.length > 0 },
    [index, creating, filtered],
  )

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
                Suscripciones
                {rows.length > 0 && (
                  <span className="mono-dim text-sm font-normal whitespace-nowrap tabular-nums">
                    {rows.length}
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

            {monthly.length > 0 && (
              <p className="mono-dim truncate px-4 pb-2.5 tabular-nums">
                {monthly.map((m) => amountText(m.amount, m.currency)).join(" + ")} al mes
              </p>
            )}

            {hasSubs && hasDates && (
              <div className="px-4 pb-2">
                <ToggleGroup
                  type="single"
                  aria-label="Mostrar"
                  value={activeFilter}
                  onValueChange={(next) => next && setFilter(next as Filter)}
                  className="w-full"
                >
                  <ToggleGroupItem value="all" className="flex-1">
                    Todas
                  </ToggleGroupItem>
                  <ToggleGroupItem value="subscription" className="flex-1">
                    Suscripciones
                  </ToggleGroupItem>
                  <ToggleGroupItem value="date" className="flex-1">
                    Fechas
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            )}

            {filtered.length === 0 ? (
              <p className="px-4 py-2 text-sm text-muted-foreground">
                Todavía no hay suscripciones ni fechas.
              </p>
            ) : (
              <div
                role="listbox"
                aria-label="Suscripciones y fechas"
                className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2 pt-1"
              >
                {filtered.map(({ item, day, days }, i) => {
                  const on = !creating && item.id === current?.id
                  return (
                    <div
                      key={item.id}
                      role="option"
                      aria-selected={on}
                      onClick={() => select(i)}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-menu-item px-2.5 py-2 text-sm transition-colors hover:bg-accent",
                        on && "bg-accent font-medium",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{item.name}</span>
                        <span className="block truncate text-xs font-normal text-muted-foreground">
                          {shortDay(`${day}T12:00`)}
                          {item.cycle && ` · ${CYCLES[item.cycle]}`}
                        </span>
                      </span>
                      <span className="shrink-0 text-right font-normal">
                        {item.amount !== null && item.currency && (
                          <span className="mono block tabular-nums">
                            {amountText(item.amount, item.currency)}
                          </span>
                        )}
                        <span
                          className={cn(
                            "block text-xs tabular-nums",
                            days < 0
                              ? "text-destructive"
                              : days <= SOON
                                ? "text-foreground"
                                : "text-muted-foreground",
                          )}
                        >
                          {whenText(days, item.cycle)}
                        </span>
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </aside>

          <section
            className={cn("flex min-h-0 min-w-0 flex-col", view === "list" && "max-md:hidden")}
          >
            {creating || current ? (
              <DueForm
                key={creating ? "new" : current!.id}
                item={creating ? undefined : current!}
                lastCurrency={monthly[0]?.currency}
                onBack={rows.length > 0 ? () => setView("list") : undefined}
                onCancelNew={() => {
                  if (rows.length === 0) onClose()
                  else setView("list")
                }}
                onSaved={(id, wasCreated) => {
                  if (wasCreated && rows.length === 0) {
                    onClose()
                    return
                  }
                  setSelId(id)
                  setView("detail")
                }}
                onDelete={setDeleting}
              />
            ) : (
              <div className="m-auto flex flex-col items-center gap-3 p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  Todavía no hay suscripciones ni fechas.
                </p>
                <Button onClick={() => setView("new")}>
                  <Plus />
                  Agregar
                </Button>
              </div>
            )}
          </section>
        </div>
      </DrialogContent>

      <ConfirmDelete
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        what={deleting?.name ?? ""}
        onConfirm={() => {
          if (deleting) {
            const i = filtered.findIndex((r) => r.item.id === deleting.id)
            const fallback = filtered[i + 1] ?? filtered[i - 1]
            remove.mutate(deleting.id)
            setSelId(fallback?.item.id ?? null)
            if (rows.length <= 1) onClose()
            else setView("list")
          }
          setDeleting(null)
        }}
      />
    </Drialog>
  )
}
