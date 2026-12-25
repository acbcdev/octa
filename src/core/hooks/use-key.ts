import { useEventListener } from "@/core/hooks/use-event-listener"

type Opts = { capture?: boolean; enabled?: boolean; target?: Window | Document }

// keydown en window (o `target`) mientras `enabled`. El handler filtra la tecla: varios sitios
// atienden más de una (dígitos, Esc/Enter).
// `capture` importa: Radix escucha Esc en capture sobre document; window+capture corre antes.
export function useKey(
  handler: (e: KeyboardEvent) => void,
  { capture = false, enabled = true, target }: Opts = {},
) {
  useEventListener(target ?? window, "keydown", handler, { capture, enabled })
}
