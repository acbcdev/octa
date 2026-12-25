import { useEffect, useState } from "react"

// El valor recién después de `ms` sin cambios. Arranca en `value` (sin lag al montar).
export function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return debounced
}
