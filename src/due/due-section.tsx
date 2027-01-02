import { lazy, Suspense, useEffect, useId, useState } from "react"
import { Plus } from "lucide-react"
import { useSearchParams } from "react-router-dom"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { shortDay } from "@/core/lib/day"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { Card } from "@/core/ui/card"
import { amountText, CYCLES, whenText, type Due } from "@/due/due"
import { DUE_SHOWN, useDue } from "@/due/due.api"
import { keepKeys } from "@/investments/today-list"
import { DueSkeleton } from "@/shell/skeletons"

// El dialog completo se baja recién al abrirlo: Hoy es la carga inicial.
const DueDialog = lazy(() => import("@/due/due-dialog").then((m) => ({ default: m.DueDialog })))

// A partir de acá ya se acerca: el texto deja de ser gris.
const SOON = 7

// Suscripciones y fechas en Hoy: lo próximo que se cobra o vence, y cuánto se va al mes.
export function DueSection() {
  const headingId = useId()
  const { data } = useDue()
  const [params, setParams] = useSearchParams()
  const [all, setAll] = useState(false)
  const [dialog, setDialog] = useState<{ id: string | null; startNew: boolean } | null>(null)
  useSaveSample(!!data, { due: data?.rows.length ?? 0 })
  useSafeHotkeys("s", () => setDialog({ id: null, startNew: true }), { preventDefault: true })

  // `?due=1`: el alta pedida desde la paleta, en cualquier pantalla.
  const asked = params.has("due")
  useEffect(() => {
    if (!asked) return
    setDialog({ id: null, startNew: true })
    setParams(
      (prev) => {
        prev.delete("due")
        return prev
      },
      { replace: true },
    )
  }, [asked, setParams])

  if (!data || forceLoading()) return <DueSkeleton />
  const { rows, monthly } = data
  const shown = all ? rows : rows.slice(0, DUE_SHOWN)

  // Sin nada guardado la sección no se dibuja, pero atiende su atajo y `?due=1`.
  return (
    <>
      {rows.length > 0 && (
        <section aria-labelledby={headingId} className="mb-8">
          <div data-section="fechas" className="mb-4 flex min-h-8 items-center gap-3">
            <div className="flex min-w-0 items-baseline gap-x-3 max-md:flex-col max-md:gap-y-0.5">
              <h2 id={headingId} className="text-xl font-semibold tracking-tight">
                Suscripciones y fechas
              </h2>
              {monthly.length > 0 && (
                <span className="mono-dim">
                  {monthly.map((m) => amountText(m.amount, m.currency)).join(" + ")} al mes
                </span>
              )}
            </div>
            <Button
              variant="secondary"
              onClick={() => setDialog({ id: null, startNew: true })}
              onKeyDown={keepKeys}
              className="ml-auto max-md:h-10"
            >
              <Plus />
              Agregar
            </Button>
          </div>

          <Card className="gap-0 p-2" onKeyDown={keepKeys}>
            <ul>
              {shown.map((due) => (
                <li key={due.item.id}>
                  <DueRow
                    due={due}
                    onOpen={() => setDialog({ id: due.item.id, startNew: false })}
                  />
                </li>
              ))}
            </ul>
            {rows.length > shown.length && (
              <Button
                variant="ghost"
                onClick={() => setAll(true)}
                className="mt-1 self-center max-md:h-10"
              >
                Ver {rows.length - shown.length} más
              </Button>
            )}
          </Card>
        </section>
      )}
      {dialog && (
        <Suspense fallback={null}>
          <DueDialog
            rows={rows}
            monthly={monthly}
            initialId={dialog.id}
            startNew={dialog.startNew}
            onClose={() => setDialog(null)}
          />
        </Suspense>
      )}
    </>
  )
}

function DueRow({ due: { item, day, days }, onOpen }: { due: Due; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full cursor-pointer items-center gap-4 rounded-lg px-3 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-track max-md:gap-3 max-md:px-2"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-medium">{item.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {shortDay(`${day}T12:00`)}
          {item.cycle && ` · ${CYCLES[item.cycle]}`}
        </span>
      </span>
      <span className="shrink-0 text-right">
        {item.amount !== null && item.currency && (
          <span className="mono block">{amountText(item.amount, item.currency)}</span>
        )}
        <span
          className={cn(
            "block text-xs",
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
    </button>
  )
}
