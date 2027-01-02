import { lazy, Suspense, useId, useState, type KeyboardEvent } from "react"
import { useSearchParams } from "react-router-dom"
import { Plus } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogTitle } from "@/core/ui/drialog"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { GoalCard } from "@/goals/goal-card"
import { useAddOne, useDeleteGoal, useGoals } from "@/goals/goals.api"
import type { GoalEntry } from "@/goals/goals"
import { GoalsSkeleton } from "@/shell/skeletons"

// Se bajan recién al abrir una meta: Hoy es la carga inicial.
const GoalDetail = lazy(() =>
  import("@/goals/goal-detail").then((m) => ({ default: m.GoalDetail })),
)
const GoalForm = lazy(() => import("@/goals/goal-form").then((m) => ({ default: m.GoalForm })))

// Enter y las flechas son de la card de Repaso: con el foco en esta sección, no.
function keepKeys(e: KeyboardEvent) {
  if (["ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) e.stopPropagation()
}

// Metas en Hoy: cuánto va de cada una y qué falta para llegar.
export function Goals() {
  const headingId = useId()
  const { data } = useGoals()
  const addOne = useAddOne()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<"current" | "ended">("current")
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  useSaveSample(!!data, { goals: data?.current.length ?? 0 })
  if (!data || forceLoading()) return <GoalsSkeleton />

  const view = data.ended.length > 0 ? tab : "current"
  const items = data[view]
  const open = [...data.current, ...data.ended].find((e) => e.goal.id === openId)
  const isNew = creating || params.get("goal") === "new"

  function closeNew() {
    setCreating(false)
    if (params.has("goal")) setParams({}, { replace: true })
  }

  // Sin ninguna meta la sección no se dibuja, pero atiende `?goal=new`.
  return (
    <>
      {data.current.length + data.ended.length > 0 && (
        <section aria-labelledby={headingId} onKeyDown={keepKeys} className="mb-8">
          <div data-section="metas" className="mb-4 flex items-center gap-3">
            <h2 id={headingId} className="text-xl font-semibold tracking-tight">
              Metas
            </h2>
            <div className="ml-auto flex items-center gap-3 max-md:gap-2">
              {data.ended.length > 0 && (
                <ToggleGroup
                  type="single"
                  value={view}
                  onValueChange={(next) => next && setTab(next as typeof tab)}
                  aria-label="Mostrar"
                  className="max-md:h-10"
                >
                  <ToggleGroupItem value="current" className="max-md:h-8">
                    En curso
                  </ToggleGroupItem>
                  <ToggleGroupItem value="ended" className="max-md:h-8">
                    Pasadas
                  </ToggleGroupItem>
                </ToggleGroup>
              )}
              <Button
                variant="secondary"
                aria-label="Nueva meta"
                onClick={() => setCreating(true)}
                className="max-md:h-10 max-md:px-4"
              >
                <Plus />
                Nueva
              </Button>
            </div>
          </div>

          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ninguna en curso.</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-3">
              {items.map((entry) => (
                <li key={entry.goal.id} className="min-w-0">
                  <GoalCard
                    entry={entry}
                    onOpen={() => setOpenId(entry.goal.id)}
                    // Lo que se cuenta suma de a uno; la plata pide el monto.
                    onAdd={() =>
                      entry.goal.unit === "count" ? addOne(entry.goal) : setOpenId(entry.goal.id)
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <Suspense fallback={null}>
        {isNew && (
          <Panel onClose={closeNew}>
            <DrialogTitle className="sr-only">Nueva meta</DrialogTitle>
            <GoalForm goal={null} onClose={closeNew} />
          </Panel>
        )}
        {open && <OpenGoal key={open.goal.id} entry={open} onClose={() => setOpenId(null)} />}
      </Suspense>
    </>
  )
}

function Panel({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <Drialog open onOpenChange={(next) => !next && onClose()}>
      <DrialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        className="flex flex-col gap-0 p-0 max-md:max-h-[85dvh] md:max-h-[80vh] md:max-w-lg"
      >
        {children}
      </DrialogContent>
    </Drialog>
  )
}

// Una meta abierta: su detalle, o el form para editarla en el mismo lugar.
function OpenGoal({ entry, onClose }: { entry: GoalEntry; onClose: () => void }) {
  const del = useDeleteGoal()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  return (
    <Panel onClose={onClose}>
      {editing ? (
        <>
          <DrialogTitle className="sr-only">Editar {entry.goal.name}</DrialogTitle>
          <GoalForm goal={entry.goal} onClose={() => setEditing(false)} />
        </>
      ) : (
        <GoalDetail
          entry={entry}
          onEdit={() => setEditing(true)}
          onDelete={() => setDeleting(true)}
        />
      )}
      <ConfirmDelete
        open={deleting}
        onOpenChange={setDeleting}
        what={entry.goal.name}
        onConfirm={() => {
          onClose()
          del.mutate(entry.goal.id)
        }}
      />
    </Panel>
  )
}
