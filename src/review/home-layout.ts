import { useMemo } from "react"
import { setStored, useStored } from "@/core/hooks/use-stored"
import { store } from "@/core/store"

// Los widgets de Hoy, en su orden por defecto. Una sección nueva de Hoy se agrega acá: TypeScript pide
// después su contenido en review.tsx y su esqueleto en skeletons.tsx.
export const WIDGETS = {
  repaso: "Repaso",
  flashcards: "Flashcards",
  habitos: "Hábitos",
  guardados: "Ver luego",
  fechas: "Suscripciones y fechas",
  metas: "Metas",
  inversiones: "Inversiones",
  notebooks: "Notebooks",
} as const

export type WidgetId = keyof typeof WIDGETS
// half: media columna donde entran dos.
export type Widget = { id: WidgetId; half: boolean; hidden: boolean }

const DEFAULT_ORDER = Object.keys(WIDGETS) as WidgetId[]
// Sin nada organizado, Flashcards va al lado de Repaso.
const SIDE_BY_SIDE = new Set<WidgetId>(["repaso", "flashcards"])
// Preferencia de este dispositivo, como los notebooks fijados: el celular y el escritorio se ordenan aparte.
const KEY = "octa:home-layout"

const isWidget = (x: unknown): x is { id: WidgetId; half?: unknown; hidden?: unknown } =>
  typeof x === "object" && x !== null && "id" in x && DEFAULT_ORDER.includes(x.id as WidgetId)

function read(raw: string | null): unknown[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]")
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

// Siempre devuelve todos los widgets, una vez cada uno. El que no estaba guardado (una sección que
// llegó en otra versión) entra detrás del que lo precede por defecto.
export function parseLayout(raw: string | null): Widget[] {
  const layout: Widget[] = []
  for (const x of read(raw)) {
    if (isWidget(x) && !layout.some((w) => w.id === x.id))
      layout.push({ id: x.id, half: x.half === true, hidden: x.hidden === true })
  }
  const untouched = layout.length === 0
  DEFAULT_ORDER.forEach((id, i) => {
    if (layout.some((w) => w.id === id)) return
    const before = layout.findIndex((w) => w.id === DEFAULT_ORDER[i - 1])
    layout.splice(before + 1, 0, {
      id,
      half: untouched && SIDE_BY_SIDE.has(id),
      hidden: false,
    })
  })
  return layout
}

// Lleva `id` al lugar de `target`, y corre los del medio.
export function moveWidget(layout: Widget[], id: WidgetId, target: WidgetId): Widget[] {
  const to = layout.findIndex((w) => w.id === target)
  const moved = layout.find((w) => w.id === id)
  if (!moved || to < 0) return layout
  return layout.filter((w) => w !== moved).toSpliced(to, 0, moved)
}

export function useHomeLayout() {
  const raw = useStored(KEY)
  const layout = useMemo(
    // El modo local no tiene Inversiones.
    () => parseLayout(raw).filter((w) => store.mode !== "local" || w.id !== "inversiones"),
    [raw],
  )
  return { layout, customized: raw !== null }
}

const save = (layout: Widget[]) => setStored(KEY, JSON.stringify(layout))

// Parten de lo guardado y no de un render: dos cambios seguidos no se pisan.
export const placeWidget = (id: WidgetId, target: WidgetId) =>
  save(moveWidget(parseLayout(localStorage.getItem(KEY)), id, target))

export const updateWidget = (id: WidgetId, change: Partial<Omit<Widget, "id">>) =>
  save(parseLayout(localStorage.getItem(KEY)).map((w) => (w.id === id ? { ...w, ...change } : w)))

export const resetLayout = () => setStored(KEY, null)
