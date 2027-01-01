import type { Snapshot } from "@/core/store/types"
import type { Clock } from "@/testing/clock"
import { blockNetwork } from "@/testing/network"
import { SCENARIOS } from "@/testing/scenarios"
import {
  cleanUrl,
  parseOptions,
  sessionLink,
  startSession,
  type Options,
  type Saved,
} from "@/testing/session"
import type { Simulation } from "@/testing/simulate"
import type { Store } from "@/core/store/types"

// Entrada de la app en `pnpm dev` (vite.config.ts la pone en lugar de main.tsx). Sin `?test=` carga
// la app tal cual; con él, prepara la sesión de prueba ANTES de que se importe cualquier módulo.
// El build de producción no pasa por acá. Ver docs/testing-mode.md.

const SAVED_KEY = "octa-test"
const OVERLAYS = ["palette", "cheat", "settings", "habits-list", "habits-new"] as const
type Overlay = (typeof OVERLAYS)[number]

export type OctaTest = {
  options: Options
  clock: Clock
  store: Store
  // Lo que se abre encima de la pantalla al cargar.
  overlay: Overlay | null
  simulation: Simulation | null
  scenarios: Record<string, string>
  state(): Promise<Snapshot>
  // El enlace al estado inicial de esta sesión, en la pantalla actual.
  link(): string
  // Vuelve al estado inicial, o sale a la app normal.
  reset(): void
  exit(): void
}

declare global {
  var octa: OctaTest | undefined
}

function parseOverlay(raw: string | null): Overlay | null {
  if (raw === null) return null
  const found = OVERLAYS.find((o) => o === raw)
  if (!found) throw new Error(`open inválido: "${raw}". Hay: ${OVERLAYS.join(", ")}`)
  return found
}

async function start() {
  const params = new URLSearchParams(location.search)
  if (params.get("test") === "off") {
    sessionStorage.removeItem(SAVED_KEY)
    history.replaceState(history.state, "", cleanUrl(location.href))
    return
  }
  const fresh = parseOptions(params)
  const overlay = fresh ? parseOverlay(params.get("open")) : null
  const raw = sessionStorage.getItem(SAVED_KEY)
  const saved: Saved | undefined = !fresh && raw ? JSON.parse(raw) : undefined
  const options = fresh ?? saved?.options
  if (!options) return

  const session = await startSession(options, saved)
  blockNetwork()
  if (fresh) history.replaceState(history.state, "", cleanUrl(location.href))

  let keep = true
  const save = () => {
    if (keep) sessionStorage.setItem(SAVED_KEY, JSON.stringify(session.save()))
  }
  save()
  window.addEventListener("pagehide", save)
  const leave = (to: string) => {
    keep = false
    sessionStorage.removeItem(SAVED_KEY)
    location.assign(to)
  }

  // El script de index.html leyó el tema del navegador real, antes de que existiera la sesión.
  document.documentElement.classList.toggle("dark", localStorage.getItem("bita-theme") !== "light")

  const link = () => sessionLink(options, location.pathname + location.search)
  globalThis.octa = {
    options,
    clock: session.clock,
    store: session.store,
    overlay,
    simulation: session.simulation,
    scenarios: Object.fromEntries(
      Object.entries(SCENARIOS).map(([name, s]) => [name, s.description]),
    ),
    state: () => session.store.snapshot(),
    link,
    reset: () => leave(link()),
    exit: () => leave(location.pathname + location.search),
  }
}

try {
  await start()
  await import("@/main")
} catch (error) {
  // Un enlace mal escrito tiene que decir qué está mal, no dejar la pantalla en blanco.
  document.getElementById("root")!.textContent = String(error)
  throw error
}
