import { useEffect, useState } from "react"
import { useLatest } from "@/core/hooks/use-latest"

type Debounced<A extends unknown[]> = ((...args: A) => void) & { flush(): void; cancel(): void }

// Debounce trailing-edge de una acción: cada llamada reinicia el timer y se queda con los últimos
// args. `flush()` corre lo pendiente ya (no-op si no hay) y `cancel()` lo descarta. Al desmontar
// cancela, o flushea con `flushOnUnmount` (un borrador no pierde lo tipeado). Identidad estable;
// `fn` se lee por useLatest, así que siempre corre la versión commiteada más reciente.
export function useDebouncedCallback<A extends unknown[]>(
  fn: (...args: A) => void,
  ms: number,
  opts?: { flushOnUnmount?: boolean },
): Debounced<A> {
  const fnRef = useLatest(fn)
  const msRef = useLatest(ms)
  const flushOnUnmount = useLatest(opts?.flushOnUnmount)
  const [debounced] = useState(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let pending: A | undefined
    const cancel = () => {
      clearTimeout(timer)
      timer = undefined
      pending = undefined
    }
    const flush = () => {
      const args = pending
      cancel()
      if (args) fnRef.current(...args)
    }
    const call = (...args: A) => {
      clearTimeout(timer)
      pending = args
      timer = setTimeout(flush, msRef.current)
    }
    return Object.assign(call, { flush, cancel })
  })

  useEffect(
    () => () => (flushOnUnmount.current ? debounced.flush() : debounced.cancel()),
    [debounced, flushOnUnmount],
  )
  return debounced
}
