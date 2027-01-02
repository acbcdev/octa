import { useState } from "react"
import { useHotkeys } from "react-hotkeys-hook"
import { Flame, Plus, Target } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogTitle } from "@/core/ui/drialog"
import { cn } from "@/core/lib/utils"
import { ItemIcon } from "@/core/components/icon"
import { deriveHabit } from "@/core/store/derive"
import { streakText } from "@/habits/habits"
import { HabitForm } from "@/habits/habit-form"
import { useArchiveHabit, useHabitLog, useHabits } from "@/habits/habits.api"
import type { Habit } from "@/core/types/database"

// La vista completa de hábitos: lista + detalle. El detalle ES el form de edición — no hay "modo
// edición", se cambia un campo y se guarda (spec habits-dialog-github).
// Drialog y no ruta: un overlay no reabre el límite de pantallas (ui-principles), mismo criterio que el
// Settings dialog de CONTEXT.md.

export function HabitsDialog({ startNew, onClose }: { startNew: boolean; onClose: () => void }) {
  const { data: habits = [] } = useHabits()
  const { data: log = [] } = useHabitLog()
  const archive = useArchiveHabit()
  // Una sola selección: el id del hábito (null = el primero). Va aparte de `view` para que
  // Cancelar en el alta vuelva al que estaba seleccionado.
  const [selId, setSelId] = useState<string | null>(null)
  // list: mobile ve solo la lista (desktop ve lista + detalle del seleccionado). detail: mobile abre
  // el detalle encima con "volver". new: el alta.
  const [view, setView] = useState<"list" | "detail" | "new">(startNew ? "new" : "list")
  const creating = view === "new"
  // Ids de antes de crear: `save("habits")` no devuelve la fila, así que el nuevo es el que
  // aparece en el refetch y no estaba acá.
  const [known, setKnown] = useState<Set<string> | null>(null)
  const [archiving, setArchiving] = useState<Habit | null>(null)

  const fresh = known && habits.find((h) => !known.has(h.id))
  // setState en render, no effect: se corrige antes de pintar.
  if (fresh) {
    setKnown(null)
    setView("detail")
    setSelId(fresh.id)
  }

  const index = Math.max(
    habits.findIndex((h) => h.id === selId),
    0,
  )
  const current = creating ? null : habits[index]

  function select(i: number) {
    const h = habits[i]
    if (!h) return
    setView((v) => (v === "new" ? "detail" : v))
    setSelId(h.id)
  }

  // Mismo par que entre notas (ADR 0024), forzado en los inputs del form. useHotkeys pelado y no
  // useSafeHotkeys: ese se bloquea con cualquier dialog abierto, y este vive ADENTRO de uno. Se
  // apaga con el ConfirmDelete encima. Sin vuelta: en el último, ⌥J no hace nada.
  // Navegar estando en "Nuevo" sale del alta y vuelve al seleccionado (descarta el draft, story 33).
  const step = (delta: number) => select(creating ? index : index + delta)
  const hotkeys = {
    enableOnFormTags: true,
    preventDefault: true,
    enabled: !archiving,
  }
  useHotkeys("alt+j", () => step(1), hotkeys, [index, creating, habits])
  useHotkeys("alt+k", () => step(-1), hotkeys, [index, creating, habits])
  // ↑/↓ globales en el dialog, sin foco en la lista. SIN enableOnFormTags: en el input numérico las
  // flechas son del control. Los Select de Radix son un <button> (no es form tag) y abren con ↓:
  // sobre el trigger o su lista, la flecha es del Select y no cambia de hábito.
  const arrows = {
    preventDefault: true,
    enabled: !archiving,
    ignoreEventWhen: (e: KeyboardEvent) =>
      e.target instanceof Element &&
      !!e.target.closest('[role="combobox"], [data-slot="select-content"]'),
  }
  useHotkeys("down", () => step(1), arrows, [index, creating, habits])
  useHotkeys("up", () => step(-1), arrows, [index, creating, habits])

  return (
    <Drialog open onOpenChange={(next) => !next && onClose()}>
      <DrialogContent showCloseButton={false} className="gap-0 p-0 md:w-240 md:max-w-240">
        {/* Alto FIJO, no max-h: con alto al contenido el dialog salta de tamaño al cambiar de
            hábito, y el `+ Nuevo` se mueve abajo del cursor. */}
        <div className="grid h-[70vh] min-h-0 max-md:h-[85dvh] md:grid-cols-[300px_1fr]">
          <aside
            className={cn(
              "flex min-h-0 flex-col border-r max-md:border-r-0",
              view !== "list" && "max-md:hidden",
            )}
          >
            <div className="flex items-center gap-3 px-4 pt-4 pb-2">
              <DrialogTitle className="flex items-baseline gap-2.5 text-lg font-semibold">
                Hábitos
                {habits.length > 0 && (
                  <span className="mono-dim text-sm font-normal whitespace-nowrap">
                    {habits.length} activos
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
                Nuevo
              </Button>
            </div>
            {habits.length === 0 ? (
              <p className="px-4 py-2 text-sm text-muted-foreground">
                Todavía no hay hábitos. Creá el primero.
              </p>
            ) : (
              // Foco en la lista y la opción activa por aria-activedescendant: con ↑/↓ el lector de
              // pantalla anuncia el hábito seleccionado (las opciones no reciben foco propio).
              <div
                role="listbox"
                aria-label="Hábitos"
                tabIndex={0}
                aria-activedescendant={current ? `habit-opt-${current.id}` : undefined}
                className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto rounded-md p-2 pt-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
              >
                {habits.map((h, i) => {
                  const streak = deriveHabit(h, log).streak
                  const on = h.id === current?.id
                  return (
                    <div
                      key={h.id}
                      id={`habit-opt-${h.id}`}
                      role="option"
                      aria-selected={on}
                      onClick={() => {
                        select(i)
                        setView("detail")
                      }}
                      className={cn(
                        "flex cursor-pointer items-center gap-2.5 rounded-menu-item px-2.5 py-2 text-sm hover:bg-accent",
                        on && "bg-accent font-medium",
                      )}
                    >
                      <ItemIcon icon={h.icon} fallback={Target} className="size-4" />
                      <span className="min-w-0 flex-1 truncate">{h.name}</span>
                      {streak >= 2 && (
                        <span className="mono-dim inline-flex items-center gap-0.5 text-xs">
                          <Flame size={10} />
                          {streakText(h, streak)}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </aside>

          <section className={cn("min-h-0 min-w-0", view === "list" && "max-md:hidden")}>
            {(current || creating) && (
              // Keyeado al id: cambiar de hábito descarta el draft (mismo patrón que ADR 0015).
              <HabitForm
                key={current?.id ?? "new"}
                habit={current ?? null}
                log={log}
                onBack={() => setView("list")}
                onCancelNew={() => setView("list")}
                onCreate={() => setKnown(new Set(habits.map((h) => h.id)))}
                onCreateFailed={() => setKnown(null)}
                onArchive={setArchiving}
              />
            )}
          </section>
        </div>
      </DrialogContent>

      {/* Eliminar (soft delete en DB): el habit_log queda intacto y el hábito sale de la tira. */}
      <ConfirmDelete
        open={!!archiving}
        onOpenChange={(o) => !o && setArchiving(null)}
        what={archiving?.name ?? ""}
        verb="Eliminar"
        onConfirm={() => {
          if (archiving) {
            archive.mutate(archiving.id)
            // El siguiente, o el anterior si era el último; sin ninguno queda el estado vacío.
            const i = habits.findIndex((h) => h.id === archiving.id)
            setSelId((habits[i + 1] ?? habits[i - 1])?.id ?? null)
          }
          setArchiving(null)
        }}
      />
    </Drialog>
  )
}
