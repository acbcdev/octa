import { useEffect } from "react"

// Última forma vista de cada pantalla (cuántos hábitos, filas, qué grupos del sidebar estaban
// abiertos), para que los skeletons dibujen lo que va a haber y no salte el layout al cargar.
// Un solo objeto en una sola key: agregar un campo es tocar `Sample` y `DEFAULTS`, nada más.
// Es solo una pista, así que si el JSON está roto o vacío se cae a los defaults.
type SidebarGroup = { rows: number; open: boolean }
type Sample = {
  // Si hay notas para repasar.
  review: boolean
  // Si Hoy ofrecía agregar las secciones que faltan.
  adding: boolean
  habits: number
  notebooks: number
  // Activos con Operaciones.
  investments: number
  flashcards: number
  // Guardados pendientes de Ver luego.
  saved: number
  // Suscripciones y fechas.
  due: number
  // Metas que se ven en Hoy.
  goals: number
  sidebar: Record<"pinned" | "active" | "recent" | "chats", SidebarGroup>
}

const KEY = "octa:sample"
const DEFAULTS: Sample = {
  review: true,
  adding: false,
  habits: 3,
  notebooks: 6,
  investments: 0,
  flashcards: 0,
  saved: 0,
  due: 0,
  goals: 0,
  sidebar: {
    pinned: { rows: 0, open: true },
    active: { rows: 4, open: true },
    recent: { rows: 0, open: false },
    chats: { rows: 0, open: true },
  },
}

export function readSample(): Sample {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}")
    // sidebar mergeado por grupo: un sample viejo sin `chats` no lo deja undefined.
    return { ...DEFAULTS, ...saved, sidebar: { ...DEFAULTS.sidebar, ...saved.sidebar } }
  } catch {
    return DEFAULTS
  }
}

export function saveSample(patch: Partial<Sample>) {
  localStorage.setItem(KEY, JSON.stringify({ ...readSample(), ...patch }))
}

// Guarda el patch cuando `ready` y su contenido cambia. El objeto patch es nuevo en cada render,
// así que la dep es el JSON (null si no está listo) y no el objeto.
export function useSaveSample(ready: boolean, patch: Partial<Sample>) {
  const json = ready ? JSON.stringify(patch) : null
  useEffect(() => {
    if (json) saveSample(JSON.parse(json))
  }, [json])
}

// Debug: `localStorage.setItem("octa:debug-loading", "1")` + recargar deja los skeletons fijos.
export const forceLoading = () => localStorage.getItem("octa:debug-loading") === "1"
