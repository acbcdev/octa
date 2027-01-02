import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { ChevronDown, Columns2, EyeOff, GripVertical, Plus, RotateCcw, Square } from "lucide-react"
import { Button } from "@/core/ui/button"
import { trackPointer } from "@/core/lib/track-pointer"
import { cn } from "@/core/lib/utils"
import {
  placeWidget,
  resetLayout,
  updateWidget,
  WIDGETS,
  type Widget,
  type WidgetId,
} from "@/review/home-layout"

// Dos columnas recién cuando una media alcanza para la cabecera de Hábitos. Por el ancho de Hoy y no
// el de la ventana: el panel del Agente la angosta.
const COLUMNS = "relative grid grid-cols-1 gap-x-6 @min-[920px]:grid-cols-2"
const FULL = "@min-[920px]:col-span-2"
const EASE = "cubic-bezier(0.23, 1, 0.32, 1)"
// A esta distancia del borde, arrastrar hace scroll.
const EDGE = 72

type Point = { x: number; y: number }

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches

// Barra flotante del organizador: sigue el scroll pegada arriba con el popover de secciones ocultas.
export function ArrangeDock({
  widgets,
  customized,
  onDone,
}: {
  widgets: Widget[]
  customized: boolean
  onDone: () => void
}) {
  const [hiddenOpen, setHiddenOpen] = useState(false)
  const dockRef = useRef<HTMLDivElement>(null)
  const hidden = widgets.filter((w) => w.hidden)

  useEffect(() => {
    if (!hiddenOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (!dockRef.current?.contains(e.target as Node)) setHiddenOpen(false)
    }
    window.addEventListener("pointerdown", onPointerDown)
    return () => window.removeEventListener("pointerdown", onPointerDown)
  }, [hiddenOpen])

  return (
    <div
      ref={dockRef}
      className="sticky top-3 z-30 mb-6 flex flex-col items-center max-md:top-bar max-md:pt-2"
    >
      <div className="flex max-w-full items-center gap-1.5 rounded-pill border border-border bg-popover/95 p-1.5 pl-4 shadow-hero backdrop-blur-md max-md:pl-2">
        <h1 className="mr-1 text-sm font-semibold tracking-tight max-md:sr-only">Organizar</h1>

        {hidden.length > 0 && (
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={hiddenOpen}
            onClick={() => setHiddenOpen((o) => !o)}
            className="gap-1.5 tabular-nums max-md:h-10 max-md:px-3.5"
          >
            Ocultas
            <span className="font-mono text-xs text-muted-foreground">{hidden.length}</span>
            <ChevronDown
              className={cn(
                "size-3.5 transition-transform duration-150",
                hiddenOpen && "rotate-180",
              )}
            />
          </Button>
        )}

        {customized && (
          <Button
            variant="ghost"
            size="sm"
            aria-label="Restablecer"
            onClick={() => {
              resetLayout()
              setHiddenOpen(false)
            }}
            className="max-md:size-10 max-md:px-0"
          >
            <RotateCcw className="size-3.5" />
            <span className="max-md:sr-only">Restablecer</span>
          </Button>
        )}

        <Button size="sm" onClick={onDone} className="px-4 max-md:h-10 max-md:px-5">
          Listo
        </Button>
      </div>

      {hiddenOpen && hidden.length > 0 && (
        <div className="mt-2 flex max-w-md flex-wrap justify-center gap-1.5 rounded-xl border border-border bg-popover p-2.5 shadow-hero">
          {hidden.map(({ id }) => (
            <Button
              key={id}
              variant="secondary"
              size="sm"
              aria-label={`Mostrar ${WIDGETS[id]}`}
              onClick={() => {
                updateWidget(id, { hidden: false })
                if (hidden.length === 1) setHiddenOpen(false)
              }}
              className="max-w-full max-md:h-10 max-md:px-3.5"
            >
              <Plus className="size-3.5 shrink-0" />
              <span className="truncate">{WIDGETS[id]}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}

// Las secciones de Hoy en el orden y ancho que eligió el usuario. Organizando, quedan a escala 1:1
// con controles flotantes en cada esquina; el árbol es el mismo, así que entrar y salir no remonta nada.
export function WidgetGrid({
  widgets,
  content,
  arranging = false,
}: {
  widgets: Widget[]
  content: Record<WidgetId, ReactNode>
  arranging?: boolean
}) {
  const { grid, dragging, startDrag, step } = useArrange(widgets, arranging)
  const shown = widgets.filter((w) => !w.hidden)
  const hidden = widgets.filter((w) => w.hidden)

  return (
    <div className="@container">
      {arranging && shown.length === 0 ? (
        <div className="flex min-h-72 flex-col items-center justify-center gap-5 rounded-2xl border border-dashed border-border px-6 py-12 text-center">
          <p className="text-sm font-medium text-fg-secondary">Sin secciones visibles</p>
          <div className="flex flex-wrap justify-center gap-2">
            {hidden.map(({ id }) => (
              <Button
                key={id}
                variant="secondary"
                aria-label={`Mostrar ${WIDGETS[id]}`}
                onClick={() => updateWidget(id, { hidden: false })}
                className="max-w-full max-md:h-11 max-md:px-4"
              >
                <Plus className="size-3.5 shrink-0" />
                <span className="truncate">{WIDGETS[id]}</span>
              </Button>
            ))}
          </div>
          <Button variant="ghost" size="sm" onClick={resetLayout} className="max-md:h-11">
            <RotateCcw className="size-3.5" />
            Restablecer
          </Button>
        </div>
      ) : (
        <ul ref={grid} className={cn(COLUMNS, arranging && "gap-y-6")}>
          {shown.map(({ id, half }, i) => (
            <li
              key={id}
              data-widget={id}
              onPointerDown={(e) => {
                // Con el dedo sólo arrastra la manija: el resto de la tarjeta hace scroll.
                if (arranging && e.pointerType === "mouse") startDrag(id, e)
              }}
              className={cn(
                "min-w-0 scroll-my-20",
                !half && FULL,
                // Una sección sin nada que mostrar no deja un hueco al lado de otra.
                !arranging && "has-[>div>div:empty]:hidden",
                arranging &&
                  "cursor-grab rounded-2xl border border-dashed border-border/80 p-3 transition-[border-color,box-shadow,background-color] duration-150 select-none hover:border-border-strong/50",
                dragging === id &&
                  "z-20 cursor-grabbing border-solid border-ring/50 bg-background/95 shadow-hero ring-2 ring-ring/40",
              )}
            >
              {arranging && (
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      data-grip
                      aria-label={`Mover ${WIDGETS[id]}, ${i + 1} de ${shown.length}`}
                      onPointerDown={(e) => {
                        if (e.pointerType !== "mouse") startDrag(id, e)
                      }}
                      onKeyDown={(e) => step(id, e)}
                      className="cursor-grab touch-none max-md:size-11"
                    >
                      <GripVertical />
                    </Button>
                    <h2 className="eyebrow min-w-0 truncate">{WIDGETS[id]}</h2>
                  </div>

                  <div
                    className="flex shrink-0 items-center gap-0.5 rounded-pill border border-border bg-popover/90 p-0.5 shadow-card"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      title={half ? "Ancho completo" : "Medio ancho"}
                      aria-label={`${half ? "Ancho completo" : "Medio ancho"}: ${WIDGETS[id]}`}
                      onClick={() => updateWidget(id, { half: !half })}
                      className="hidden @min-[920px]:inline-flex"
                    >
                      {half ? <Square /> : <Columns2 />}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      title="Quitar"
                      aria-label={`Quitar ${WIDGETS[id]}`}
                      onClick={() => updateWidget(id, { hidden: true })}
                      className="max-md:size-10"
                    >
                      <EyeOff />
                    </Button>
                  </div>
                </div>
              )}
              <div
                inert={arranging}
                className={cn(
                  arranging &&
                    "pointer-events-none opacity-85 has-[>div:empty]:hidden **:data-section:hidden",
                )}
              >
                <div className="@container">{content[id]}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function useArrange(widgets: Widget[], arranging: boolean) {
  const grid = useRef<HTMLUListElement>(null)
  const [dragging, setDragging] = useState<WidgetId | null>(null)
  const held = useRef<WidgetId | null>(null)
  const stop = useRef<(() => void) | null>(null)
  const places = useRef(new Map<string, Point>())
  const items = () => [...(grid.current?.querySelectorAll<HTMLElement>("[data-widget]") ?? [])]

  // FLIP: los demás se deslizan a su lugar nuevo. offsetLeft/Top no cuentan transforms, así que una
  // animación a medias no ensucia la medida.
  useLayoutEffect(() => {
    const before = places.current
    places.current = new Map()
    if (!arranging) return
    for (const el of items()) {
      const id = el.dataset.widget ?? ""
      const now = { x: el.offsetLeft, y: el.offsetTop }
      places.current.set(id, now)
      const old = before.get(id)
      if (!old || id === held.current || (old.x === now.x && old.y === now.y)) continue
      if (reducedMotion()) continue
      el.animate([{ translate: `${old.x - now.x}px ${old.y - now.y}px` }, { translate: "none" }], {
        duration: 260,
        easing: EASE,
      })
    }
  }, [widgets, arranging])

  // Salir a mitad de un arrastre (Esc, atrás) lo suelta.
  useEffect(() => () => stop.current?.(), [arranging])

  function startDrag(id: WidgetId, e: React.PointerEvent) {
    const list = grid.current
    const el = items().find((x) => x.dataset.widget === id)
    if (!list || !el || e.button !== 0 || held.current) return
    const scroller = list.closest("main")
    const local = (p: PointerEvent | React.PointerEvent): Point => {
      const r = list.getBoundingClientRect()
      return { x: p.clientX - r.left, y: p.clientY - r.top }
    }
    const start = local(e)
    const grab = { x: start.x - el.offsetLeft, y: start.y - el.offsetTop }
    held.current = id
    setDragging(id)
    // El último que cedió su lugar: no vuelve a cederlo hasta que el puntero salga de él.
    let yielded: string | undefined

    const end = () => {
      stop.current = null
      untrack()
      held.current = null
      setDragging(null)
      const from = el.style.translate
      el.style.translate = ""
      if (from && !reducedMotion())
        el.animate([{ translate: from }, { translate: "none" }], { duration: 200, easing: EASE })
    }
    const untrack = trackPointer(window, {
      move: (p) => {
        if (scroller?.scrollBy) {
          const view = scroller.getBoundingClientRect()
          if (p.clientY < view.top + EDGE) scroller.scrollBy(0, -12)
          else if (p.clientY > view.bottom - EDGE) scroller.scrollBy(0, 12)
        }
        const at = local(p)
        const over = items().find(
          (x) =>
            x !== el &&
            at.x >= x.offsetLeft &&
            at.x <= x.offsetLeft + x.offsetWidth &&
            at.y >= x.offsetTop &&
            at.y <= x.offsetTop + x.offsetHeight,
        )?.dataset.widget
        if (over && over !== yielded) flushSync(() => placeWidget(id, over as WidgetId))
        yielded = over
        el.style.translate = `${at.x - grab.x - el.offsetLeft}px ${at.y - grab.y - el.offsetTop}px`
      },
      up: end,
      cancel: end,
    })
    stop.current = end
  }

  // Las flechas sobre la manija mueven el widget un lugar.
  function step(id: WidgetId, e: React.KeyboardEvent<HTMLElement>) {
    const by = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]
    if (!by) return
    e.preventDefault()
    const ids = widgets.filter((w) => !w.hidden).map((w) => w.id)
    const target = ids[ids.indexOf(id) + by]
    if (!target) return
    const grip = e.currentTarget
    flushSync(() => placeWidget(id, target))
    // Reordenar saca el nodo del documento un instante y suelta el foco.
    grip.focus()
  }

  return { grid, dragging, startDrag, step }
}
