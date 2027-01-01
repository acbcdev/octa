import { useSyncExternalStore } from "react"
import { dayKey } from "@/core/lib/day-key"

export { dayKey }

export function todayKey() {
  return dayKey(new Date())
}

// El día como estado de React: a medianoche re-renderiza a quien lo lea, sin recargar (no se
// pierde un modal abierto ni un timer). Intervalo y no setTimeout a medianoche: con la laptop
// dormida el timeout se corre. El snapshot es el string → sólo notifica un cambio real de día.
function subscribeDay(cb: () => void) {
  const id = setInterval(cb, 60_000)
  document.addEventListener("visibilitychange", cb)
  return () => {
    clearInterval(id)
    document.removeEventListener("visibilitychange", cb)
  }
}

export function useToday() {
  return useSyncExternalStore(subscribeDay, todayKey)
}

// "25 dic" en hora local (read_at es timestamptz). El año sólo si no es el actual: en enero,
// "25 dic" a secas es ambiguo.
export function shortDay(iso: string | null | undefined, now = new Date()) {
  if (!iso) return "—"
  const date = new Date(iso)
  const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric"
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year })
    .format(date)
    .replace(".", "")
}

// Días desde ese instante (⩽ 0 clamp a 0: un read_at a futuro es clock skew, no "hace -2d").
// Injectable `now` para tests. La usa la frescura del sidebar del notebook.
export function daysSince(iso: string | null | undefined, now = new Date()) {
  if (!iso) return null
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000))
}

const RTF = new Intl.RelativeTimeFormat("es", { numeric: "auto" })

// "hace 2 semanas" — para tarjetas, donde la fecha exacta importa menos que la sensación de tiempo.
export function relativeDay(iso: string | null | undefined) {
  if (!iso) return "—"
  const diffDays = Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000)
  const abs = Math.abs(diffDays)
  if (abs < 1) return RTF.format(0, "day")
  if (abs < 7) return RTF.format(diffDays, "day")
  if (abs < 30) return RTF.format(Math.round(diffDays / 7), "week")
  if (abs < 365) return RTF.format(Math.round(diffDays / 30), "month")
  return RTF.format(Math.round(diffDays / 365), "year")
}
