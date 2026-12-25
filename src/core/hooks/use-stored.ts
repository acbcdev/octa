import { useCallback, useSyncExternalStore } from "react"

// localStorage reactivo en la misma pestaña (evento propio con el nombre de la key) y entre
// pestañas (`storage`). `setStored(key, null)` borra.
export function setStored(key: string, value: string | null) {
  if (value === null) localStorage.removeItem(key)
  else localStorage.setItem(key, value)
  window.dispatchEvent(new Event(key))
}

export function useStored(key: string): string | null {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener(key, cb)
      window.addEventListener("storage", cb)
      return () => {
        window.removeEventListener(key, cb)
        window.removeEventListener("storage", cb)
      }
    },
    () => localStorage.getItem(key),
  )
}

// parse recibe null si la key no existe: ahí vive el valor por defecto. Definir el Codec a nivel
// módulo (identidad estable) para que el setter no cambie entre renders.
export type Codec<T> = { parse: (raw: string | null) => T; serialize: (v: T) => string }

export function useLocalStorage<T>(key: string, codec: Codec<T>) {
  const raw = useStored(key)
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      // Se resuelve fuera de React (no en un updater): una escritura, aunque React reinvoque.
      const v =
        typeof next === "function"
          ? (next as (p: T) => T)(codec.parse(localStorage.getItem(key)))
          : next
      setStored(key, codec.serialize(v))
    },
    [key, codec],
  )
  return [codec.parse(raw), set] as const
}
