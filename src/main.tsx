import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { BrowserRouter } from "react-router-dom"
import { LucideProvider } from "lucide-react"
import * as Sentry from "@sentry/react"
import { toast } from "sonner"
import { App } from "@/app"
import { ErrorBoundary } from "@/core/components/error-boundary"
import { initSentry, initWebAnalytics, onMutationError, watchConnection } from "@/core/lib/report"
import { storageMode } from "@/core/store/mode"
import "@/index.css"

initSentry()
initWebAnalytics()

// Un deploy borra los chunks viejos: una pestaña abierta puede pedir uno que ya no existe. Se avisa
// en vez de recargar solo porque también pasa sin red o con una nota a medio guardar.
window.addEventListener("vite:preloadError", () => {
  toast.error("No se pudo cargar una parte de la app", {
    id: "preload-error",
    action: { label: "Recargar", onClick: () => location.reload() },
  })
})

// Tooltip nativo (title) para cualquier texto cortado con truncate/line-clamp, en toda la app.
// Un listener acá y no `title` en cada span: solo aparece cuando el texto REALMENTE no entra.
document.addEventListener("mouseover", (e) => {
  const el = e.target
  if (!(el instanceof HTMLElement)) return
  const auto = "autoTitle" in el.dataset
  if ((el.title && !auto) || el.closest("[data-tooltip]")) return
  const s = getComputedStyle(el)
  const clamps = s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none"
  const cut = el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight
  if (clamps && cut) {
    el.title = el.textContent ?? ""
    el.dataset.autoTitle = ""
  } else if (auto) {
    el.removeAttribute("title")
    delete el.dataset.autoTitle
  }
})

// El onError de mutations va acá y no hook por hook: son seis mutations y ninguna necesita
// un mensaje propio.
// The local store needs no network: without this, React Query holds its reads and writes offline.
const local = storageMode() === "local"
const queryClient = new QueryClient({
  defaultOptions: local
    ? { queries: { networkMode: "always" }, mutations: { networkMode: "always" } }
    : undefined,
  mutationCache: new MutationCache({
    onError: onMutationError,
  }),
})

if (!local) watchConnection(queryClient)

// Hooks de React 19: cubren todos los boundaries desde un lugar (el ErrorBoundary atrapa y
// window.onerror nunca lo ve). Sin init, Sentry es no-op.
createRoot(document.getElementById("root")!, {
  onCaughtError: Sentry.reactErrorHandler(),
  onUncaughtError: Sentry.reactErrorHandler(),
}).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        {/* Iconos del DS: 16px, stroke 1.5. Se setea una vez acá y no en cada <Icon />. */}
        <LucideProvider size={16} strokeWidth={1.5}>
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
        </LucideProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
