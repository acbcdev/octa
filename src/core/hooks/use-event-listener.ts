import { type RefObject, useEffect, useEffectEvent } from "react"

type Target = Window | Document | HTMLElement | VisualViewport
type MapOf<T> = T extends Window
  ? WindowEventMap
  : T extends Document
    ? DocumentEventMap
    : T extends VisualViewport
      ? VisualViewportEventMap
      : HTMLElementEventMap
type Opts = { enabled?: boolean; capture?: boolean; passive?: boolean }

// Listener del DOM tipado por target: el handler recibe el evento del mapa (ClipboardEvent,
// WheelEvent…) sin casts. Un tipo por llamada. useEffectEvent: el handler siempre ve el render
// actual y la suscripción solo se rehace al cambiar target/type/enabled/capture/passive.
// Un ref se resuelve dentro del effect; un target que monta tarde (Radix Presence) entra como
// state desde un callback ref, no como ref.
export function useEventListener<T extends Target, K extends keyof MapOf<T> & string>(
  target: T | RefObject<T | null> | null | undefined,
  type: K,
  handler: (e: MapOf<T>[K]) => void,
  { enabled = true, capture, passive }: Opts = {},
) {
  const onEvent = useEffectEvent(handler)
  useEffect(() => {
    if (!enabled) return
    const t = target && "current" in target ? target.current : target
    if (!t) return
    const listener = onEvent as (e: Event) => void
    const opts = { capture, passive }
    t.addEventListener(type, listener, opts)
    return () => t.removeEventListener(type, listener, opts)
  }, [target, type, enabled, capture, passive])
}
