import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { LayoutDashboard } from "lucide-react"
import { toast } from "sonner"
import { ReviewCardSkeleton, ReviewSkeleton } from "@/shell/skeletons"
import { Button } from "@/core/ui/button"
import { Card } from "@/core/ui/card"
import { useNotebooks } from "@/notebooks/notebooks.api"
import { useReviewSession } from "@/review/review-session"
import { NoteCard } from "@/review/note-card"
import { useSnapshot } from "@/core/lib/snapshot"
import { LoadError } from "@/core/components/load-error"
import {
  dailyCompliance,
  EMPTY_READ_STATS,
  readGoal,
  readStats,
  reviewQueue,
} from "@/core/store/derive"
import { cn } from "@/core/lib/utils"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { Notebooks } from "@/notebooks/notebooks"
import { AddSections, useEmptySections } from "@/review/add-sections"
import { ReadChip, ReviewStats } from "@/review/review-stats"
import { ReadGoalForm } from "@/review/read-goal-form"
import { HabitTiles } from "@/habits/habit-tiles"
import { Saved } from "@/saved/saved"
import { DueSection } from "@/due/due-section"
import { Goals } from "@/goals/goals-today"
import { InvestmentsToday } from "@/investments/today"
import { resetLayout, useHomeLayout, type WidgetId } from "@/review/home-layout"
import { WidgetGrid } from "@/review/widget-grid"

// Pantalla Hoy / Repaso (screen 1) — la que abre 2–3×/día. Keyboard-first:
//   Enter = abrir la nota (adentro, Enter otra vez = leído + siguiente) · ← = volver · → = siguiente.
// Desde la card de una nota NO se marca leído: ahí solo se ve el preview. Eso vive en el dialog,
// gateado a haber llegado al final (CONTEXT.md), y desde ahí sí avanza. El footer de la card es
// navegación y nada más — las mismas ←/→ como botones, que sin teclado son la única salida.
// El repaso, la tira de hábitos, Ver luego, Suscripciones y fechas, Metas, Inversiones y la lista de
// notebooks son widgets: su orden, ancho y visibilidad los elige el usuario con `?arrange=1` (home-layout.ts).
// El diálogo arrastra el editor (tiptap): se baja recién al abrir una nota.
const NoteDialog = lazy(() =>
  import("@/review/note-dialog").then((m) => ({ default: m.NoteDialog })),
)

function useReviewSectionFocus(loading: boolean, shown: string) {
  const cardRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [listFocused, setListFocused] = useState(false)
  useEffect(() => {
    const card = cardRef.current
    const list = listRef.current
    const visible = new Map<Element, number>()
    // ponytail: thresholds cada 5%, en una lista muy alta el cambio salta con ~100px de retraso
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visible.set(e.target, e.intersectionRect.height)
        const height = (el: Element | null) => (el && visible.get(el)) ?? 0
        setListFocused(height(list) > height(card))
      },
      { threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
    )
    if (card) io.observe(card)
    if (list) io.observe(list)
    return () => io.disconnect()
    // `shown`: quitar o volver a mostrar un widget cambia qué hay para observar.
  }, [loading, shown])
  return { cardRef, listRef, listFocused }
}

// El parámetro con el que se pide algo de una sección desde cualquier lado (⌘K, `N`).
const ASKS: [param: string, WidgetId][] = [
  ["new", "notebooks"],
  ["save", "guardados"],
  ["due", "fechas"],
  ["goal", "metas"],
  ["asset", "inversiones"],
]

function useArranging() {
  const [params, setParams] = useSearchParams()
  const arranging = params.has("arrange")
  const asked = ASKS.find(([param]) => params.has(param))?.[1]
  // La sección borra su parámetro al atenderlo: sin recordarla, una quitada se iría en ese instante.
  const [revealed, setRevealed] = useState(asked)
  if (asked && asked !== revealed) setRevealed(asked)
  if (arranging && revealed) setRevealed(undefined)
  const { layout, customized } = useHomeLayout()
  const stopArranging = useCallback(() => setParams({}, { replace: true }), [setParams])
  useSafeHotkeys("esc", stopArranging, { enabled: arranging }, [stopArranging, arranging])

  // Las miniaturas y las secciones miden distinto: se entra y se sale desde arriba.
  useEffect(() => {
    if (!arranging) return
    const toTop = () => document.querySelector("main")?.scrollTo?.({ top: 0 })
    toTop()
    return toTop
  }, [arranging])

  // Lo pedido se ve aunque su sección esté quitada.
  const widgets = revealed
    ? layout.map((w) => (w.id === revealed ? { ...w, hidden: false } : w))
    : layout

  // Con su sección quitada nadie más atiende estas teclas: piden lo mismo que ⌘K.
  const ask = (param: string) => setParams({ [param]: "1" })
  const removed = (id: WidgetId) => ({
    preventDefault: true,
    enabled: !arranging && widgets.some((w) => w.id === id && w.hidden),
  })
  useSafeHotkeys("n", () => ask("new"), removed("notebooks"))
  useSafeHotkeys("v", () => ask("save"), removed("guardados"))
  useSafeHotkeys("s", () => ask("due"), removed("fechas"))

  return { arranging, stopArranging, params, setParams, widgets, customized }
}

export function Review() {
  const session = useReviewSession()
  const { data: notebooks = [] } = useNotebooks()
  const { data: stats = EMPTY_READ_STATS } = useSnapshot((s) => readStats(s))
  const { data: days = [] } = useSnapshot((s) => dailyCompliance(s))
  const { data: goal } = useSnapshot((s) => readGoal(s))
  const navigate = useNavigate()
  const [dialogOpen, setDialogOpen] = useState(false)
  const { item, card: noteCard, openNote, marked, reads, isLoading } = session
  const cardNote = noteCard?.note
  const notebook = notebooks.find((c) => c.id === (cardNote ?? item)?.notebook_id)
  const readToday = stats?.today ?? 0
  const streak = goal?.streak ?? 0
  const readChip = goal && <ReadChip streak={streak} readToday={readToday} goal={goal.target} />
  // Dos hotkeys "enter" prendidos a la vez disparan los dos: los hotkeys de la pantalla se apagan
  // juntos cuando hay dialog abierto (ver comentario en cada uso).
  // ←/→/Enter los comparten la cola y la lista de notebooks embebida: los tiene la sección con
  // más px visibles. intersectionRect ya viene recortado por el scroll de <main>.
  const loading = isLoading || forceLoading()
  const { arranging, stopArranging, params, setParams, widgets, customized } = useArranging()
  const shown = widgets.filter((w) => !w.hidden).map((w) => w.id)
  const { data: hasQueue } = useSnapshot((s) => reviewQueue(s).length > 0)
  // La sesión conserva su cola aunque las notas ya no estén.
  const hasNotes = !!hasQueue || session.length > 0
  // La cola se congela un render después de llegar: con length 0 todavía no terminó.
  const finished = session.done && session.length > 0
  // Ver luego se escribe en su propio campo: sin guardados, se muestra desde que se pide.
  const [saving, setSaving] = useState(false)
  if (params.has("save") && !saving) setSaving(true)
  const empty = useEmptySections()
  // Lo que se quitó con Organizar no falta: no se vuelve a ofrecer.
  const offered = empty?.filter((id) => shown.includes(id)) ?? []
  const missing = offered.filter(
    (id) => !(id === "guardados" && saving) && !(id === "notebooks" && params.has("new")),
  )
  const first =
    missing.length > 0 && shown.every((id) => (id === "repaso" ? !hasNotes : missing.includes(id)))
  useSaveSample(!!empty && hasQueue !== undefined, {
    review: hasNotes,
    adding: missing.length > 0 && !first,
  })
  const { cardRef, listRef, listFocused } = useReviewSectionFocus(
    loading,
    [...shown, hasNotes, finished, ...missing].join(),
  )
  // Con Repaso arriba a todo el ancho, la esquina queda libre para el botón del Agente. En otro orden
  // puede caer ahí un botón de la sección: baja la página para que no se tapen.
  const page = cn(
    "fade-in mx-auto max-w-shell px-4 pb-16 max-md:pt-3 sm:px-8",
    arranging || customized ? "pt-14" : "pt-9",
  )
  // Sin la card a la vista, Enter abriría una nota que nadie está viendo.
  const keysEnabled =
    !dialogOpen && !listFocused && !arranging && hasNotes && shown.includes("repaso")

  // Cada ítem nuevo arranca sin la nota abierta.
  useEffect(() => {
    setDialogOpen(false)
  }, [session.index])

  // Navegar la cola. Avance optimista (ui-principles): no espera al refetch.
  const next = session.next
  const prev = session.prev
  const mark = session.mark

  // Desde el dialog leído SÍ avanza: cierra y pasa a la siguiente de una. El dialog lo cierra el
  // effect de [index]. El toast es el feedback de que la fila entró en read_log.
  const markReadAndNext = useCallback(() => {
    if (marked) return
    mark()
    next()
    toast.success(reads === 0 ? "Leído por primera vez" : `Leído · ${reads + 1} repasos`)
  }, [marked, mark, next, reads])

  // Enter con la card cerrada abre el dialog. NO marca leído: desde la card solo se ve
  // título + 3 líneas, marcar leído sin haber leído la nota es basura en read_log. Marcar leído
  // por teclado vive en el dialog, gateado a haber scrolleado hasta el final.
  const onEnter = useCallback(() => setDialogOpen(true), [])

  // enabled: dos hotkeys "enter" prendidos a la vez disparan los dos. Con el dialog abierto Enter
  // es suyo (gateado a haber scrolleado hasta el final).
  // useSafeHotkeys ya bloquea si el foco está en un overlay de otro contexto (Hábitos,
  // IconPicker), con foco en un editor inline (data-hotkeys-block) o si hay un dialog porteado abierto.
  useSafeHotkeys("enter", onEnter, { preventDefault: true, enabled: keysEnabled }, [
    onEnter,
    keysEnabled,
  ])

  // mod+enter: vista expandida de la nota (misma acción que el botón Maximize2 del dialog),
  // sin pasar primero por el dialog chico.
  // Cuando el dialog está abierto, el hotkey vive en NoteDialog (raw useHotkeys) porque
  // useSafeHotkeys se bloquea solo con cualquier dialog abierto (incluido el propio).
  const openExpanded = useCallback(() => {
    if (!item) return
    setDialogOpen(false)
    navigate(item.notebook_id ? `/notebook/${item.notebook_id}/${item.id}` : `/note/${item.id}`)
  }, [item, navigate])

  useSafeHotkeys("mod+enter", openExpanded, { preventDefault: true, enabled: keysEnabled }, [
    openExpanded,
    keysEnabled,
  ])

  // "Focus" del menú de acciones vive en NoteActions (única superficie que lo usaba desde el
  // dialog): cruza el seam de useFocusMode con focusHref — sin props perforados por acá.

  useSafeHotkeys("left", prev, { preventDefault: true, enabled: keysEnabled }, [prev, keysEnabled]) // volver
  useSafeHotkeys("right", next, { preventDefault: true, enabled: keysEnabled }, [next, keysEnabled]) // siguiente, sin contar

  if (loading)
    return (
      <div className={page}>
        <ReviewSkeleton />
      </div>
    )

  return (
    <div className={page}>
      {arranging && (
        <div className="sticky top-0 z-20 mb-4 flex items-center gap-2 bg-background py-2 max-md:top-bar">
          <h1 className="text-xl font-semibold tracking-tight max-md:sr-only">Organizar</h1>
          <div className="ml-auto flex items-center gap-2">
            {customized && (
              <Button variant="ghost" onClick={resetLayout} className="max-md:h-11">
                Restablecer
              </Button>
            )}
            <Button onClick={stopArranging} className="max-md:h-11 max-md:px-5">
              Listo
            </Button>
          </div>
        </div>
      )}

      {!arranging && <AddSections missing={missing} first={first} />}

      <WidgetGrid
        widgets={widgets}
        arranging={arranging}
        content={{
          repaso: hasNotes && (
            <>
              {/* Cabecera para la barra de mobile: ahí la de ReviewStats no se muestra. */}
              <div data-section="repaso" />
              {!arranging && !finished && <ReviewStats days={days} />}

              {/* Sin meta todavía (usuario nuevo): se pide acá, donde se usa. Después vive en Ajustes.
                  Con meta, el progreso vive en el ReadChip de la card. */}
              {!goal && (
                <Card className="mb-8 flex-row items-center justify-between gap-4 px-5 py-4">
                  <p className="text-sm">¿Cuántas notas querés leer por día?</p>
                  <ReadGoalForm />
                </Card>
              )}

              {/* La card que importa (ADR 0023): --hero sube por luminancia en dark y por sombra en light.
                  `relative`: el target de abrir es un overlay sobre la Card entera (abajo). */}
              {finished ? (
                <div className="mb-8 flex items-baseline gap-3">
                  <h2 className="text-xl font-semibold tracking-tight">Repasaste todo</h2>
                  <span className="mono-dim">
                    {readToday} {readToday === 1 ? "leída" : "leídas"} hoy
                  </span>
                </div>
              ) : (
                <Card ref={cardRef} className="relative mb-8 rounded-2xl bg-hero py-5 shadow-hero">
                  {session.retry ? (
                    <LoadError onRetry={session.retry} />
                  ) : !noteCard ? (
                    <ReviewCardSkeleton />
                  ) : (
                    <div className="w-full px-5 sm:px-10">
                      <NoteCard
                        note={cardNote}
                        notebook={notebook}
                        position={noteCard.position}
                        stats={readChip}
                        onOpen={() => setDialogOpen(true)}
                        onOpenExpanded={openExpanded}
                        onPrev={prev}
                        onNext={next}
                        isFirst={noteCard.isFirst}
                      />
                    </div>
                  )}
                </Card>
              )}
            </>
          ),
          habitos: <HabitTiles />,
          guardados: <Saved hideEmpty={!saving} onCancel={() => setSaving(false)} />,
          fechas: <DueSection />,
          metas: <Goals />,
          inversiones: <InvestmentsToday />,
          notebooks: <Notebooks embed ref={listRef} hotkeys={listFocused && !arranging} />,
        }}
      />

      {/* Con Hoy vacío no hay nada que organizar, salvo volver a mostrar lo quitado. */}
      {!arranging && (!first || customized) && (
        <Button
          variant="secondary"
          onClick={() => setParams({ arrange: "1" })}
          className="mx-auto flex max-md:h-11 max-md:px-5"
        >
          <LayoutDashboard />
          Organizar
        </Button>
      )}

      {item && openNote && (
        <Suspense fallback={null}>
          <NoteDialog
            note={openNote}
            notebook={notebook}
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            marked={marked}
            reads={reads}
            onMarkRead={markReadAndNext}
            onExpand={openExpanded}
            onDeleted={() => {
              setDialogOpen(false)
              session.removeCurrent()
            }}
          />
        </Suspense>
      )}
    </div>
  )
}
