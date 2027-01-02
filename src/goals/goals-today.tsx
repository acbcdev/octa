import { lazy, Suspense, useId, useState, type KeyboardEvent } from "react"
import { useSearchParams } from "react-router-dom"
import { LayoutGrid, List, Plus, Settings2 } from "lucide-react"
import { ViewPill } from "@/core/components/view-pill"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { Button } from "@/core/ui/button"
import { GoalCard, GoalListRow } from "@/goals/goal-card"
import { useAddOne, useGoals } from "@/goals/goals.api"
import { GoalsSkeleton } from "@/shell/skeletons"

// Se baja recién al abrir una meta o "Todas": Hoy es la carga inicial.
const GoalsDialog = lazy(() =>
  import("@/goals/goals-dialog").then((m) => ({ default: m.GoalsDialog })),
)

// Enter y las flechas son de la card de Repaso: con el foco en esta sección, no.
function keepKeys(e: KeyboardEvent) {
  if (["ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) e.stopPropagation()
}

type DialogState = { mode: "all" | "new"; goalId: string | null } | null

// Metas en Hoy: cuánto va de cada una y qué falta para llegar.
export function Goals() {
  const headingId = useId()
  const { data } = useGoals()
  const addOne = useAddOne()
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState<"tarjetas" | "lista">("tarjetas")
  const [dialog, setDialog] = useState<DialogState>(null)
  useSaveSample(!!data, { goals: data?.current.length ?? 0 })
  if (!data || forceLoading()) return <GoalsSkeleton />

  const isNewParam = params.get("goal") === "new"
  const activeDialog: DialogState = dialog ?? (isNewParam ? { mode: "new", goalId: null } : null)
  const met = data.current.filter((e) => e.state.met).length

  function closeDialog() {
    setDialog(null)
    if (params.has("goal")) setParams({}, { replace: true })
  }

  // Sin ninguna meta la sección no se dibuja, pero atiende `?goal=new`.
  return (
    <>
      {data.current.length + data.ended.length > 0 && (
        <section aria-labelledby={headingId} onKeyDown={keepKeys} className="mb-8">
          <div data-section="metas" className="mb-4 flex items-center gap-3">
            <h2 id={headingId} className="text-xl font-semibold tracking-tight">
              <button
                type="button"
                onClick={() => setDialog({ mode: "all", goalId: null })}
                className="group flex cursor-pointer items-baseline gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-md:flex-col max-md:items-start max-md:gap-0.5"
              >
                Metas
                {data.current.length > 0 && (
                  <span className="mono-dim whitespace-nowrap transition-colors group-hover:text-foreground">
                    {met}/{data.current.length} cumplidas
                  </span>
                )}
              </button>
            </h2>

            <div className="ml-auto flex items-center gap-3 max-md:gap-2">
              {data.current.length > 0 && (
                <ViewPill
                  value={view}
                  onChange={setView}
                  options={{ tarjetas: <LayoutGrid />, lista: <List /> }}
                  className="max-md:hidden"
                />
              )}
              <Button
                variant="secondary"
                aria-label="Ver todas las metas"
                onClick={() => setDialog({ mode: "all", goalId: null })}
                className="max-md:h-10 max-md:px-4"
              >
                <Settings2 />
                Todas
              </Button>
              <Button
                variant="secondary"
                aria-label="Nueva meta"
                onClick={() => setDialog({ mode: "new", goalId: null })}
                className="max-md:h-10 max-md:px-4"
              >
                <Plus />
                Nueva
              </Button>
            </div>
          </div>

          {data.current.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ninguna en curso.</p>
          ) : view === "lista" ? (
            <ul className="grid gap-2 @2xl:grid-cols-2">
              {data.current.map((entry) => (
                <li key={entry.goal.id} className="min-w-0">
                  <GoalListRow
                    entry={entry}
                    onOpen={() => setDialog({ mode: "all", goalId: entry.goal.id })}
                    onAdd={() =>
                      entry.goal.unit === "count"
                        ? addOne(entry.goal)
                        : setDialog({ mode: "all", goalId: entry.goal.id })
                    }
                  />
                </li>
              ))}
            </ul>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-3">
              {data.current.map((entry) => (
                <li key={entry.goal.id} className="min-w-0">
                  <GoalCard
                    entry={entry}
                    onOpen={() => setDialog({ mode: "all", goalId: entry.goal.id })}
                    // Lo que se cuenta suma de a uno; la plata pide el monto.
                    onAdd={() =>
                      entry.goal.unit === "count"
                        ? addOne(entry.goal)
                        : setDialog({ mode: "all", goalId: entry.goal.id })
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <Suspense fallback={null}>
        {activeDialog && (
          <GoalsDialog
            current={data.current}
            ended={data.ended}
            initialId={activeDialog.goalId}
            startNew={activeDialog.mode === "new"}
            onClose={closeDialog}
          />
        )}
      </Suspense>
    </>
  )
}
