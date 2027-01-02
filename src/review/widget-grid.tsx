import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { Columns2, GripVertical, Plus, Square, X } from "lucide-react"
import { Button } from "@/core/ui/button"
import { trackPointer } from "@/core/lib/track-pointer"
import { cn } from "@/core/lib/utils"
import {
  placeWidget,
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

// Las secciones de Hoy en el orden y ancho que eligió el usuario. Organizando, cada una es una miniatura
// inerte que se arrastra; el árbol es el mismo, así que entrar y salir no remonta nada.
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

  return (
    <div className="@container">
      <ul ref={grid} className={cn(COLUMNS, arranging && "gap-y-4")}>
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
              arranging && "cursor-grab rounded-xl bg-card p-3 shadow-card select-none",
              dragging === id && "z-10 cursor-grabbing shadow-hero ring-2 ring-ring/50",
            )}
          >
            {arranging && (
              <div className="mb-3 flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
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
                <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{WIDGETS[id]}</h2>
                <Button
                  variant="ghost"
                  size="icon"
                  title={half ? "Ancho completo" : "Medio ancho"}
                  aria-label={`${half ? "Ancho completo" : "Medio ancho"}: ${WIDGETS[id]}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => updateWidget(id, { half: !half })}
                  className="hidden @min-[920px]:inline-flex"
                >
                  {half ? <Square /> : <Columns2 />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Quitar"
                  aria-label={`Quitar ${WIDGETS[id]}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => updateWidget(id, { hidden: true })}
                  className="max-md:size-11"
                >
                  <X />
                </Button>
              </div>
            )}
            <div
              inert={arranging}
              className={cn(
                arranging &&
                  "pointer-events-none h-40 overflow-hidden has-[>div:empty]:hidden mask-b-from-60% max-md:h-24 **:data-section:hidden",
              )}
            >
              <div className={cn("@container", arranging && "zoom-50")}>{content[id]}</div>
            </div>
          </li>
        ))}
      </ul>
      {arranging && shown.length < widgets.length && (
        <div className="mt-6 flex flex-wrap gap-2">
          {widgets
            .filter((w) => w.hidden)
            .map(({ id }) => (
              <Button
                key={id}
                variant="secondary"
                aria-label={`Mostrar ${WIDGETS[id]}`}
                onClick={() => updateWidget(id, { hidden: false })}
                className="max-md:h-11 max-md:px-4"
              >
                <Plus />
                {WIDGETS[id]}
              </Button>
            ))}
        </div>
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
