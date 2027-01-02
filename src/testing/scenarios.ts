import { CHATS_KEY } from "@/core/agent/chats"
import { PROVIDER_KEY, type AgentSettings } from "@/core/agent/provider"
import { dayKey } from "@/core/lib/day-key"
import { markdownToDoc } from "@/core/lib/tiptap-markdown"
import { LOCAL_STORE_PREFIX } from "@/core/store/local-store"
import type {
  Habit,
  HabitLog,
  Movement,
  Note,
  Notebook,
  ReadLog,
  SavedItem,
} from "@/core/types/database"
import { account, movement } from "@/test/expenses"
import { asset, buy, company, deposit, dividend, sell } from "@/test/investments"
import type { Rng } from "@/testing/random"
import { USER_KEY } from "@/testing/test-store"

// Las bases de datos de prueba. Cada escenario deja la app en un estado con nombre, con ids fijos
// para poder enlazar a una pantalla (`/notebook/nb-sistemas/nota-1`).

type Seed = { now: Date; rng: Rng }
export type Scenario = {
  description: string
  // Dónde abrirlo para ver lo que tiene de particular.
  path: string
  // false = sin cuenta, el modo local de la app.
  account?: false
  build(seed: Seed): void
}

const USER_ID = "00000000-0000-0000-0000-000000000000"
const put = (table: string, rows: unknown[]) =>
  localStorage.setItem(LOCAL_STORE_PREFIX + table, JSON.stringify(rows))

const daysAgo = (now: Date, days: number) => {
  const d = new Date(now)
  d.setDate(d.getDate() - days)
  return d
}
const iso = (now: Date, days: number) => daysAgo(now, days).toISOString()
const day = (now: Date, days: number) => dayKey(daysAgo(now, days))

const notebook = (
  id: string,
  name: string,
  at: string,
  over: Partial<Notebook> = {},
): Notebook => ({
  id,
  user_id: USER_ID,
  name,
  status: "active",
  started_at: null,
  finished_at: null,
  icon: null,
  source: null,
  area: null,
  imported: false,
  deleted_at: null,
  created_at: at,
  ...over,
})

const note = (
  id: string,
  notebook_id: string | null,
  position: number,
  title: string,
  markdown: string,
  at: string,
): Note => ({
  id,
  user_id: USER_ID,
  notebook_id,
  title,
  content: markdownToDoc(markdown),
  kind: "note",
  position,
  imported: false,
  deleted_at: null,
  created_at: at,
  updated_at: at,
})

const habit = (id: string, name: string, at: string, over: Partial<Habit> = {}): Habit => ({
  id,
  user_id: USER_ID,
  name,
  icon: null,
  kind: "good",
  metric: "check",
  target: 1,
  period: "day",
  days: null,
  tracks: null,
  deleted_at: null,
  created_at: at,
  ...over,
})

const RICH = `## Un título

Texto con **negrita**, *cursiva* y \`código\`.

- Una lista
- Con dos puntos

1. Primero
2. Segundo

> Una cita

\`\`\`ts
const respuesta = 42
\`\`\`

| Columna | Valor |
| --- | --- |
| Uno | 1 |
| Dos | 2 |
`

const HABITS = (at: string) => [
  habit("h-leer", "Leer notas", at, { metric: "count", target: 3, tracks: "reads" }),
  habit("h-agua", "Agua", at, { metric: "count", target: 8 }),
  habit("h-enfoque", "Enfoque", at, { metric: "time", target: 25 * 60 }),
  habit("h-correr", "Correr", at, { target: 3, period: "week", metric: "count" }),
  habit("h-azucar", "Sin azúcar", at, { kind: "bad", metric: "count", target: 0 }),
]

const DAYS = 60

function history({ now, rng }: Seed, notes: Note[]) {
  const habits = HABITS(iso(now, DAYS))
  const log: HabitLog[] = []
  const reads: ReadLog[] = []
  // Hasta ayer: hoy queda por hacer.
  for (let ago = DAYS; ago > 0; ago--) {
    for (const h of habits) {
      if (h.tracks) continue
      const amount =
        h.kind === "bad"
          ? Number(rng.chance(0.1))
          : h.period === "week"
            ? Number(rng.chance(0.5))
            : rng.chance(0.8)
              ? h.target
              : Math.floor(h.target / 2)
      log.push({
        id: `log-${h.id}-${ago}`,
        user_id: USER_ID,
        habit_id: h.id,
        day: day(now, ago),
        amount,
        target: h.target,
      })
    }
    for (let i = rng.int(1, 4); i > 0; i--) {
      reads.push({
        id: `read-${ago}-${i}`,
        user_id: USER_ID,
        note_id: rng.pick(notes).id,
        read_at: iso(now, ago),
        grade: null,
      })
    }
  }
  put("habits", habits)
  put("habit_log", log)
  put("read_log", reads)
}

function library(seed: Seed) {
  const at = iso(seed.now, DAYS)
  const notebooks = [
    notebook("nb-sistemas", "Sistemas distribuidos", at, { area: "Sistemas", source: "Libro" }),
    notebook("nb-diseno", "Diseño de software", at, { status: "paused", area: "Arquitectura" }),
    notebook("nb-ingles", "Inglés", at, { status: "done", finished_at: iso(seed.now, 10) }),
  ]
  const notes = notebooks.flatMap((nb, i) =>
    Array.from({ length: 4 }, (_, j) => {
      const n = i * 4 + j + 1
      return note(
        `nota-${n}`,
        nb.id,
        j,
        `Nota ${n} de ${nb.name}`,
        n === 1 ? RICH : `Idea ${n}.`,
        at,
      )
    }),
  )
  put("notebooks", notebooks)
  put("notes", [...notes, note("nota-suelta", null, 0, "Nota suelta", "Sin notebook.", at)])
  history(seed, notes)
}

// Una por ver, una que se falló ayer, una que ya se sabe y no toca hoy. Van después de `library`.
function flashcards({ now }: Seed) {
  const rows = <T>(table: string): T[] =>
    JSON.parse(localStorage.getItem(LOCAL_STORE_PREFIX + table) ?? "[]")
  const card = (id: string, title: string, answer: string, ago: number): Note => ({
    ...note(id, null, 0, title, answer, iso(now, ago)),
    kind: "flashcard",
  })
  put("notes", [
    ...rows<Note>("notes"),
    card(
      "f-cap",
      "¿Qué dice el teorema CAP?",
      "Con una partición de red hay que elegir: consistencia o disponibilidad.",
      5,
    ),
    card(
      "f-quorum",
      "¿Cuándo se cruzan un quórum de lectura y uno de escritura?",
      "Cuando R + W > N.",
      9,
    ),
    card(
      "f-idempotente",
      "¿Qué es una operación idempotente?",
      "La que da el mismo resultado si se repite.",
      12,
    ),
  ])
  const read = (note_id: string, ago: number, grade: ReadLog["grade"]): ReadLog => ({
    id: `read-${note_id}-${ago}`,
    user_id: USER_ID,
    note_id,
    read_at: iso(now, ago),
    grade,
  })
  put("read_log", [
    ...rows<ReadLog>("read_log"),
    read("f-quorum", 1, "incorrecto"),
    read("f-idempotente", 3, "correcto"),
    read("f-idempotente", 1, "correcto"),
  ])
}

function investments({ now }: Seed) {
  const at = iso(now, 400)
  const on = (ago: number, id: string) => ({ id, day: day(now, ago) })
  const eps = Array.from({ length: 10 }, (_, i) => 3 + i * 0.4)
  put("assets", [
    asset({ id: "a-aapl", created_at: at, company: company(eps) }),
    asset({ id: "a-ko", symbol: "KO", name: "Coca-Cola", created_at: at, company: company(eps) }),
    asset({ id: "a-btc", symbol: "BTC", name: "Bitcoin", kind: "crypto", created_at: at }),
    asset({ id: "a-msft", symbol: "MSFT", name: "Microsoft", created_at: at }),
  ])
  put("operations", [
    deposit(5000, on(400, "op-1")),
    buy("a-aapl", 10, 150, on(390, "op-2")),
    buy("a-ko", 20, 50, on(300, "op-3")),
    buy("a-btc", 0.02, 35_000, on(200, "op-4")),
    dividend("a-ko", 9.2, on(120, "op-5")),
    sell("a-aapl", 4, 190, on(60, "op-6")),
  ])
}

// Un mes cerrado y los primeros días de éste. `m-7` llegó de Google Wallet sin una cuenta con esa tarjeta.
function expenses({ now }: Seed) {
  const at = iso(now, DAYS)
  const on = (ago: number, id: string) => ({ id, day: day(now, ago), created_at: iso(now, ago) })
  put("accounts", [
    account({ id: "c-banco", name: "Banco", initial: 1_500_000, cards: ["1234"], created_at: at }),
    account({ id: "c-efectivo", name: "Efectivo", initial: 80_000, created_at: at }),
    account({ id: "c-dolares", name: "Dólares", currency: "USD", initial: 200, created_at: at }),
  ])
  put(
    "movements",
    [
      { ...on(30, "m-1"), type: "income", amount: 4_200_000, description: "Sueldo" },
      { ...on(28, "m-2"), amount: 1_450_000, category: "Casa", description: "Arriendo" },
      { ...on(20, "m-3"), type: "transfer", amount: 200_000, to_account_id: "c-efectivo" },
      { ...on(9, "m-4"), amount: 21_900, category: "Transporte", account_id: "c-efectivo" },
      {
        ...on(1, "m-5"),
        amount: 126_400,
        category: "Mercado",
        description: "Éxito",
        card: "1234",
        capture_key: "wallet-1",
      },
      {
        ...on(0, "m-6"),
        amount: 12.99,
        currency: "USD",
        account_id: "c-dolares",
        category: "Ocio",
      },
      {
        ...on(0, "m-7"),
        amount: 38_500,
        account_id: null,
        description: "Juan Valdez",
        card: "9876",
        capture_key: "wallet-2",
      },
    ].map((m) => movement({ account_id: "c-banco", ...(m as Partial<Movement>) })),
  )
}

// Un Guardado de cada forma: link, texto largo, imagen y uno ya visto.
const PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="#888"/><circle cx="320" cy="200" r="120" fill="#ddd"/></svg>',
)}`

function savedItems({ now }: Seed) {
  const saved = (id: string, ago: number, over: Partial<SavedItem>): SavedItem => ({
    id,
    user_id: USER_ID,
    text: "",
    image: null,
    seen_at: null,
    deleted_at: null,
    created_at: iso(now, ago),
    ...over,
  })
  put("saved_items", [
    saved("g-link", 1, { text: "Charla sobre interfaces https://ejemplo.com/charla" }),
    saved("g-imagen", 3, { text: "Captura para releer", image: PICTURE }),
    saved("g-texto", 9, {
      text: "Ideas para el viaje:\n- reservar el hotel\n- comparar vuelos\n- cambiar plata\n- seguro\n- valija",
    }),
    saved("g-visto", 20, { text: "https://ejemplo.com/articulo", seen_at: iso(now, 2) }),
  ])
}

// El Agente con un chat guardado. Su Proveedor apunta al puerto de Ollama: sólo contesta si hay uno.
function agent({ now }: Seed) {
  const at = now.getTime() - 3_600_000
  const settings: AgentSettings = {
    providers: [
      {
        id: "prueba",
        kind: "openai-compatible",
        name: "Prueba",
        apiKey: "",
        baseUrl: "http://localhost:11434/v1",
        models: [{ id: "modelo-prueba", visible: true }],
      },
    ],
    active: { providerId: "prueba", modelId: "modelo-prueba" },
  }
  localStorage.setItem(PROVIDER_KEY, JSON.stringify(settings))
  localStorage.setItem(
    CHATS_KEY,
    JSON.stringify([
      {
        id: "chat-1",
        createdAt: at,
        updatedAt: at,
        messages: [
          { role: "user", content: "¿Qué me falta repasar?" },
          { role: "assistant", content: "Te faltan dos notas de **Sistemas distribuidos**." },
        ],
      },
    ]),
  )
}

function large({ now, rng }: Seed) {
  const notebooks = Array.from({ length: 60 }, (_, i) =>
    notebook(`nb-${i}`, `Notebook ${i}`, iso(now, 400 - i), {
      status: rng.pick(["active", "paused", "done"] as const),
    }),
  )
  const notes = Array.from({ length: 1500 }, (_, i) =>
    note(
      `nota-${i}`,
      `nb-${i % 60}`,
      Math.floor(i / 60),
      `Nota ${i}`,
      `Texto de la nota ${i}.`,
      iso(now, rng.int(1, 300)),
    ),
  )
  put("notebooks", notebooks)
  put("notes", notes)
  history({ now, rng }, notes)
}

export const SCENARIOS = {
  vacio: {
    description: "Cuenta nueva, sin ningún dato.",
    path: "/",
    build() {},
  },
  demo: {
    description:
      "Notebooks, notas, 60 días de hábitos y repasos, Flashcards, Ver luego, Inversiones, Gastos y un chat.",
    path: "/",
    build(seed) {
      library(seed)
      flashcards(seed)
      savedItems(seed)
      investments(seed)
      expenses(seed)
      agent(seed)
    },
  },
  cronometro: {
    description: "Como demo, con el cronómetro de Enfoque a un minuto de terminar.",
    path: "/",
    build(seed) {
      SCENARIOS.demo.build(seed)
      const startedAt = seed.now.getTime() - 24 * 60_000
      localStorage.setItem(
        "bita-timer:v1",
        JSON.stringify({
          habitId: "h-enfoque",
          startedAt,
          startedDay: dayKey(new Date(startedAt)),
        }),
      )
    },
  },
  grande: {
    description: "60 notebooks y 1.500 notas, para rendimiento y listas largas.",
    path: "/",
    build: large,
  },
  local: {
    description: "Modo local sin cuenta, con notas y hábitos. Inversiones pide cuenta.",
    path: "/",
    account: false,
    build: library,
  },
  "sin-sesion": {
    description: "Con cuenta pero sin sesión: landing y login. Cualquier código entra.",
    path: "/login",
    build(seed) {
      SCENARIOS.demo.build(seed)
      localStorage.setItem(USER_KEY, "out")
    },
  },
} satisfies Record<string, Scenario>

export type ScenarioName = keyof typeof SCENARIOS

export const isScenario = (name: string): name is ScenarioName => Object.hasOwn(SCENARIOS, name)
