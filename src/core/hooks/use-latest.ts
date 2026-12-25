import { useLayoutEffect, useRef } from "react"

// Ref con el último valor commiteado. Se sincroniza post-commit (layout effect), nunca durante
// el render: React puede descartar ese render y el ref quedaría con un valor que nunca existió.
// Regla: callback invocado desde un effect → useEffectEvent; valor leído desde fuera de React
// (timers, handlers de ProseMirror, cleanups) → useLatest.
export function useLatest<T>(value: T) {
  const ref = useRef(value)
  useLayoutEffect(() => {
    ref.current = value
  })
  return ref
}
