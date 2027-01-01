import { MODE_KEY } from "@/core/store/mode"
import { localStore } from "@/core/store/local-store"
import type { Store } from "@/core/store/types"
import { installClock, parseInstant, type Clock } from "@/testing/clock"
import { MemoryStorage } from "@/testing/memory-storage"
import { installRandom, seeded, subSeed } from "@/testing/random"
import { isScenario, SCENARIOS, type Scenario, type ScenarioName } from "@/testing/scenarios"
import { simulate, type Simulation } from "@/testing/simulate"
import { testStore } from "@/testing/test-store"

// Una sesión de prueba: escenario + semilla + hora + días simulados. Con los mismos cuatro valores se
// llega siempre al mismo estado, en el navegador y sin él: los dos arrancan por `startSession`.

export type Options = { scenario: ScenarioName; seed: number; now: string; days: number }

export const DEFAULTS: Options = { scenario: "demo", seed: 1, now: "2026-03-02T09:00", days: 0 }
const MAX_DAYS = 3650

export type Saved = {
  options: Options
  at: number
  running: boolean
  random: number
  storage: Record<string, string>
}

export type Session = {
  options: Options
  clock: Clock
  store: Store
  simulation: Simulation | null
  save(): Saved
  stop(): void
}

const PARAMS = ["test", "seed", "now", "days", "open"]

function natural(name: string, raw: string | null, fallback: number, max: number) {
  if (raw === null) return fallback
  if (/^\d+$/.test(raw) && Number(raw) <= max) return Number(raw)
  throw new Error(`${name} inválido: "${raw}". Va de 0 a ${max}`)
}

// Lee `?test=demo&seed=7&now=2026-03-02T09:00&days=30`. null = no es un enlace de prueba.
export function parseOptions(params: URLSearchParams): Options | null {
  const name = params.get("test")
  if (name === null) return null
  const scenario = name || DEFAULTS.scenario
  if (!isScenario(scenario))
    throw new Error(`No existe el escenario "${name}". Hay: ${Object.keys(SCENARIOS).join(", ")}`)
  const now = params.get("now") ?? DEFAULTS.now
  parseInstant(now)
  return {
    scenario,
    seed: natural("seed", params.get("seed"), DEFAULTS.seed, 2 ** 32 - 1),
    now,
    days: natural("days", params.get("days"), DEFAULTS.days, MAX_DAYS),
  }
}

// El enlace que abre ese estado. `path` puede traer su propia query.
export function sessionLink({ scenario, seed, now, days }: Options, path?: string) {
  const url = new URL(path ?? SCENARIOS[scenario].path, "http://octa.test")
  url.searchParams.set("test", scenario)
  url.searchParams.set("seed", String(seed))
  url.searchParams.set("now", now)
  if (days) url.searchParams.set("days", String(days))
  return url.pathname + url.search
}

// La misma URL sin lo del modo de prueba: recargar conserva el estado en vez de empezar de nuevo.
export function cleanUrl(href: string) {
  const url = new URL(href)
  for (const name of PARAMS) url.searchParams.delete(name)
  return url.pathname + url.search + url.hash
}

export async function startSession(options: Options, saved?: Saved): Promise<Session> {
  const { scenario, seed, days } = options
  const definition: Scenario = SCENARIOS[scenario]
  const storage = new MemoryStorage(saved?.storage)
  const own = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage })
  const random = seeded(saved?.random ?? subSeed(seed, "app"))
  const restoreRandom = installRandom(random)
  const clock = installClock(saved?.at ?? parseInstant(options.now), { running: saved?.running })
  const stop = () => {
    clock.uninstall()
    restoreRandom()
    if (own) Object.defineProperty(globalThis, "localStorage", own)
    else delete (globalThis as { localStorage?: Storage }).localStorage
  }

  try {
    if (!saved) {
      // Con un .env de Supabase la app no debe hablarle al proyecto real.
      localStorage.setItem(MODE_KEY, "local")
      // Los escenarios ya escriben en el formato de hoy.
      localStorage.setItem("bita-migrated-0011", "1")
      localStorage.setItem("bita-migrated-0012", "1")
      definition.build({ now: clock.now(), rng: seeded(subSeed(seed, "datos")) })
    }
    const store = definition.account === false ? localStore() : testStore(seed)
    const simulation =
      !saved && days > 0
        ? await simulate({ store, seed, rng: seeded(subSeed(seed, "uso")) }, clock, days)
        : null
    return {
      options,
      clock,
      store,
      simulation,
      save: () => ({
        options,
        at: clock.now().getTime(),
        running: clock.running(),
        random: random.state(),
        storage: storage.dump(),
      }),
      stop,
    }
  } catch (error) {
    stop()
    throw error
  }
}
