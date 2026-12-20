import { setStored, useLocalStorage, type Codec } from "@/core/lib/hooks/use-stored"

// Pin es preferencia de UI pura (qué notebooks aparecen fijados en el sidebar), no dato de negocio:
// localStorage alcanza, sin tabla ni migración. Apoyado en el seam compartido `useLocalStorage`
// para sincronizar tanto árboles distintos en la misma pestaña como entre pestañas (`storage`).
// Versión en la clave: si la forma cambia, se cambia la clave y lo viejo se ignora sin crashear.
const KEY = "bita-pinned-notebooks:v1"
const LEGACY_KEYS = ["bita-pinned-notebooks", "bita-pinned-courses"] // la segunda: pre-renombre 0012 (ADR 0014)

const codec: Codec<string[]> = {
  parse(raw) {
    try {
      const source = raw ?? LEGACY_KEYS.map((k) => localStorage.getItem(k)).find(Boolean) ?? null
      if (!source) return []
      const parsed: unknown = JSON.parse(source)
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : []
    } catch {
      return []
    }
  },
  serialize: (ids) => JSON.stringify(ids),
}

export function isNotebookPinned(id: string) {
  return codec.parse(localStorage.getItem(KEY)).includes(id)
}

export function togglePinnedNotebook(id: string) {
  const ids = codec.parse(localStorage.getItem(KEY))
  const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
  setStored(KEY, codec.serialize(next))
}

export function usePinnedNotebookIds() {
  return useLocalStorage(KEY, codec)[0]
}
