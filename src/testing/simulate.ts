import { dayKey } from "@/core/lib/day-key"
import {
  dailyCompliance,
  habitHistory,
  HISTORY_DAYS,
  habitState,
  nextNotePosition,
  notebooksPage,
  periodKey,
  readStats,
  reviewQueue,
} from "@/core/store/derive"
import type { Snapshot, Store } from "@/core/store/types"
import { held, portfolio } from "@/investments/portfolio"
import type { Clock } from "@/testing/clock"
import { closes, TEST_TRM } from "@/testing/market"
import type { Rng } from "@/testing/random"

// Un usuario inventado que usa Octa día tras día, sin pantalla: escribe por el `Store` y lee con las
// mismas derivaciones que la app. Al cerrar cada día revisa reglas que tienen que valer siempre.

type Context = { store: Store; rng: Rng; seed: number }
// Lo que el simulador sabe por su cuenta, para comparar con lo que dice la app.
type Expected = { reads: number; quantity: Map<string, number> }

export type Violation = { day: string; rule: string; detail: string }
export type Simulation = { actions: number; violations: Violation[] }

type Action = (ctx: Context, snap: Snapshot, expected: Expected) => Promise<void>

const TITLES = ["Consenso", "Índices", "Caché", "Colas", "Verbos", "Módulos profundos"]

const addNotebook: Action = async ({ store, rng }) => {
  await store.save("notebooks", { name: `${rng.pick(TITLES)} ${rng.int(1, 999)}` })
}
const addNote: Action = async ({ store, rng }, snap) => {
  if (!snap.notebooks.length) return
  const notebook_id = rng.pick(snap.notebooks).id
  await store.save("notes", {
    notebook_id,
    title: rng.pick(TITLES),
    position: nextNotePosition(snap, notebook_id),
  })
}
const editNote: Action = async ({ store, rng }, snap) => {
  if (snap.notes.length)
    await store.save("notes", {
      id: rng.pick(snap.notes).id,
      title: `${rng.pick(TITLES)} (editada)`,
    })
}
const review: Action = async ({ store }, snap, expected) => {
  const [next] = reviewQueue(snap)
  if (!next) return
  await store.save("read_log", { note_id: next.id })
  expected.reads++
}
const logHabit: Action = async ({ store, rng }, snap) => {
  const own = snap.habits.filter((h) => !h.tracks)
  if (!own.length) return
  const h = rng.pick(own)
  await store.save("habit_log", {
    habit_id: h.id,
    day: dayKey(new Date()),
    amount: rng.int(0, h.target * 2),
    target: h.target,
  })
}
const addHabit: Action = async ({ store, rng }) => {
  const metric = rng.pick(["check", "count", "time"] as const)
  await store.save("habits", {
    name: `Hábito ${rng.int(1, 999)}`,
    kind: rng.pick(["good", "bad"] as const),
    period: rng.pick(["day", "week", "month"] as const),
    metric,
    target: metric === "check" ? 1 : rng.int(1, metric === "time" ? 3600 : 10),
  })
}
const changeTarget: Action = async ({ store, rng }, snap) => {
  const counted = snap.habits.filter((h) => h.metric !== "check")
  if (counted.length)
    await store.save("habits", { id: rng.pick(counted).id, target: rng.int(1, 10) })
}
const remove =
  (entity: "notebooks" | "notes" | "habits"): Action =>
  async ({ store, rng }, snap) => {
    if (snap[entity].length)
      await store.softDelete(entity, rng.pick<{ id: string }>(snap[entity]).id)
  }
const trade: Action = async ({ store, rng, seed }, snap, { quantity }) => {
  if (!snap.assets.length) return
  const asset = rng.pick(snap.assets)
  const own = quantity.get(asset.id) ?? 0
  const sells = own > 0 && rng.chance(0.4)
  // Lo que se tiene puede ser menos de una unidad (crypto): ahí se vende todo.
  const units = sells ? Math.min(own, rng.int(1, Math.ceil(own))) : rng.int(1, 5)
  await store.save("operations", {
    asset_id: asset.id,
    type: sells ? "sell" : "buy",
    day: dayKey(new Date()),
    quantity: units,
    price: closes(seed, asset, new Date()).at(-1)![1],
    currency: "USD",
    rate: TEST_TRM,
  })
  quantity.set(asset.id, own + (sells ? -units : units))
}

const ACTIONS: [weight: number, action: Action][] = [
  [30, logHabit],
  [25, review],
  [12, addNote],
  [12, editNote],
  [2, addNotebook],
  [2, addHabit],
  [2, changeTarget],
  [2, remove("notes")],
  [1, remove("habits")],
  [1, remove("notebooks")],
]

function choose(rng: Rng, actions: typeof ACTIONS) {
  let at = rng.next() * actions.reduce((sum, [weight]) => sum + weight, 0)
  return actions.find(([weight]) => (at -= weight) < 0)?.[1] ?? actions[0][1]
}

const sameIds = (a: { id: string }[], b: { id: string }[]) =>
  a.length === b.length && new Set([...a, ...b].map((r) => r.id)).size === a.length

// Cada regla devuelve qué está mal, o nada.
const RULES: Record<string, (snap: Snapshot, now: Date, expected: Expected) => string | undefined> =
  {
    "los repasos de hoy son los que se hicieron": (snap, now, { reads }) => {
      const { today } = readStats(snap, now)
      return today === reads ? undefined : `dice ${today}, fueron ${reads}`
    },
    "la cola de repaso tiene una vez cada nota viva": (snap) => {
      const ids = new Set(snap.notebooks.map((n) => n.id))
      const notes = snap.notes.filter((n) => n.notebook_id && ids.has(n.notebook_id))
      const queue = reviewQueue(snap)
      return sameIds(queue, notes) ? undefined : `${queue.length} en la cola, ${notes.length} notas`
    },
    "lo nunca leído va primero en la cola": (snap) => {
      const read = new Set(snap.reads.map((r) => r.note_id))
      const flags = reviewQueue(snap).map((n) => read.has(n.id))
      const first = flags.indexOf(true)
      return first >= 0 && flags.includes(false, first)
        ? "hay una leída antes que una nueva"
        : undefined
    },
    "dos notas de un notebook no comparten posición": (snap) => {
      const keys = snap.notes
        .filter((n) => n.notebook_id)
        .map((n) => `${n.notebook_id}:${n.position}`)
      const repeated = keys.find((key, i) => keys.indexOf(key) !== i)
      return repeated && `repetida: ${repeated}`
    },
    "la lista de notebooks los tiene a todos": (snap) => {
      const { rows } = notebooksPage(snap, {
        q: "",
        status: "todos",
        sort: "recientes",
        page: 1,
        pageSize: snap.notebooks.length + 1,
      })
      return sameIds(rows, snap.notebooks)
        ? undefined
        : `${rows.length} de ${snap.notebooks.length}`
    },
    "la racha no es más larga que la vida del hábito": (snap, now) => {
      for (const h of snap.habits) {
        const { streak } = habitState(snap, h.id, now)!
        const days = Math.ceil((now.getTime() - new Date(h.created_at).getTime()) / 86_400_000) + 1
        // Los períodos que toca ese tramo, como mucho.
        const most = { day: days, week: days / 7 + 2, month: days / 28 + 2 }[h.period]
        if (streak < 0 || streak > most) return `${h.name}: racha ${streak} en ${days} días`
      }
    },
    "la historia de un hábito termina en el período actual": (snap, now) => {
      for (const h of snap.habits) {
        const last = habitHistory(h, snap.habitLog, now).at(-1)
        if (!last || periodKey(last.start, h.period) !== periodKey(now, h.period)) return h.name
      }
    },
    "el cumplimiento diario va de 0 a 1": (snap, now) => {
      const days = dailyCompliance(snap, now)
      if (days.length !== HISTORY_DAYS) return `${days.length} días`
      const bad = days.find((d) => !(d.progress >= 0 && d.progress <= 1) || d.met > d.total)
      return bad && JSON.stringify(bad)
    },
    "el portafolio tiene lo comprado menos lo vendido": (snap, _, { quantity }) => {
      const { holdings } = portfolio(snap.assets, snap.operations, TEST_TRM)
      for (const h of holdings) {
        const own = quantity.get(h.asset.id) ?? 0
        const shown = h.position.incomplete ? "incompleto" : h.position.quantity
        if (shown === "incompleto" || Math.abs(shown - own) > 1e-9 || held(h) !== own > 0)
          return `${h.asset.symbol}: dice ${shown}, son ${own}`
      }
    },
  }

export function check(snap: Snapshot, now: Date, expected: Expected): Omit<Violation, "day">[] {
  return Object.entries(RULES).flatMap(([rule, find]) => {
    const detail = find(snap, now, expected)
    return detail === undefined ? [] : [{ rule, detail }]
  })
}

const initialQuantity = (snap: Snapshot) => {
  const quantity = new Map<string, number>()
  for (const op of snap.operations) {
    if (op.type !== "buy" && op.type !== "sell") continue
    const units = op.type === "buy" ? op.quantity : -op.quantity
    quantity.set(op.asset_id, (quantity.get(op.asset_id) ?? 0) + units)
  }
  return quantity
}

// Usa la app `days` días desde donde está el reloj y lo deja en el último. Se corta en el primer día
// con una regla rota: lo que sigue serían ecos del mismo error.
export async function simulate(ctx: Context, clock: Clock, days: number): Promise<Simulation> {
  const { store, rng } = ctx
  const start = await store.snapshot()
  const expected: Expected = { reads: 0, quantity: initialQuantity(start) }
  const actions: typeof ACTIONS = start.assets.length ? [...ACTIONS, [4, trade]] : ACTIONS
  let done = 0
  for (let i = 0; i < days; i++) {
    clock.advance("1d")
    expected.reads = 0
    for (let n = rng.int(0, 12); n > 0; n--) {
      await choose(rng, actions)(ctx, await store.snapshot(), expected)
      done++
    }
    const now = clock.now()
    const broken = check(await store.snapshot(), now, expected)
    if (broken.length)
      return { actions: done, violations: broken.map((v) => ({ day: dayKey(now), ...v })) }
  }
  return { actions: done, violations: [] }
}
