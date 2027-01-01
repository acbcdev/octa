import * as Sentry from "@sentry/react"
import { onlineManager, type QueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

// Sólo en el build de prod con DSN (Vercel): `pnpm dev`, e2e y tests no reportan.
// Sin tracing ni Replay a propósito.
export function initSentry() {
  const dsn = import.meta.env.VITE_SENTRY_DSN
  if (!import.meta.env.PROD || !dsn) return
  Sentry.init({
    dsn,
    // Equivalente v11 de `sendDefaultPii: false`. Los defaults de `dataCollection` son `true`:
    // sin esto viajan los bodies de los POST a Supabase = contenido de notas.
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [] },
    // Red, no bug: Chrome / Firefox / Safari iOS. El toast sigue avisando.
    ignoreErrors: [/Failed to fetch/, /NetworkError/, /Load failed/],
  })
}

// Cloudflare Web Analytics (vitals, sin cookies) con el snippet JS: el host es Vercel, no hay
// toggle. Mismo guard que Sentry: sin esto `pnpm preview` mandaría vitals de la máquina de dev.
export function initWebAnalytics() {
  const token = import.meta.env.VITE_CF_BEACON_TOKEN
  if (!import.meta.env.PROD || !token) return
  const s = document.createElement("script")
  s.defer = true
  s.src = "https://static.cloudflareinsights.com/beacon.min.js"
  s.dataset.cfBeacon = JSON.stringify({ token })
  document.head.append(s)
}

// Writes wait while offline (React Query pauses them), so no error ever fires: say it here, and
// ask before closing the tab with writes still pending.
export function watchConnection(qc: QueryClient) {
  onlineManager.subscribe((online) => {
    if (online) toast.dismiss("offline")
    else
      toast.warning("Sin conexión. No cierres Octa: los cambios se guardan al volver.", {
        id: "offline",
        // Not permanent: it would cover the screen's main action.
        duration: 10_000,
      })
  })
  window.addEventListener("beforeunload", (e) => {
    if (qc.isMutating()) e.preventDefault()
  })
}

// Toda mutation que falla se reporta y avisa. El mensaje propio de la app (un `Error` plano) se
// muestra; el del servidor no, porque es jerga en inglés.
export function onMutationError(e: Error) {
  Sentry.captureException(e)
  // supabase-js reports a dropped request as "TypeError: Failed to fetch". The fixed id keeps
  // several failures from stacking.
  if (/Failed to fetch|NetworkError|Load failed/.test(e.message))
    toast.error("Sin conexión. El cambio no se guardó.", { id: "offline" })
  else if (e.name === "Error" && !("code" in e)) toast.error(e.message)
  else toast.error("No se guardó el cambio. Probá de nuevo.")
}
