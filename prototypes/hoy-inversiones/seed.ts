// MUST be the first import of main.tsx: the store picks its adapter when its module loads.
// Storage is swapped for memory, so the real session and notes on this origin are never touched.
const memory = new Map<string, string>()
const storage: Storage = {
  get length() {
    return memory.size
  },
  key: (i) => [...memory.keys()][i] ?? null,
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, String(v)),
  removeItem: (k) => void memory.delete(k),
  clear: () => memory.clear(),
}
Object.defineProperty(window, "localStorage", { configurable: true, value: storage })

const light = new URLSearchParams(location.search).get("t") === "light"
document.documentElement.classList.toggle("dark", !light)

const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d
}
const key = (d: Date) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-")
const row = (id: string, age: number) => ({
  id,
  user_id: "local",
  deleted_at: null,
  created_at: daysAgo(age).toISOString(),
})

const notebooks = [
  ["El inversor inteligente", "lucide:BookOpen", "Libro", "Finanzas"],
  ["Sistemas distribuidos", "lucide:Network", "MIT", "Ingeniería"],
  ["Inglés", "lucide:Languages", "Platzi", "Idiomas"],
  ["Postgres a fondo", "lucide:Database", "Libro", "Ingeniería"],
].map(([name, icon, source, area], i) => ({
  ...row(`nb-${i}`, 60 - i),
  name,
  icon,
  source,
  area,
  status: i === 3 ? "paused" : "active",
  started_at: null,
  finished_at: null,
  imported: false,
}))

const notes = [
  [
    "El margen de seguridad",
    "Comprar muy por debajo del valor deja lugar para equivocarse. No hace falta saber el valor exacto de una empresa, alcanza con que la diferencia sea grande.",
  ],
  ["Consenso con Raft", "Un líder por término. Los seguidores votan una sola vez por término."],
  ["Phrasal verbs con get", "Get over, get by, get along. El sentido cambia con la partícula."],
  ["Índices parciales", "Un índice con WHERE pesa menos y sirve si la consulta repite el filtro."],
  ["Mr. Market", "El precio de cada día es una oferta, no una opinión que haya que seguir."],
].map(([title, text], i) => ({
  ...row(`note-${i}`, 40 - i),
  notebook_id: `nb-${i % 4}`,
  title,
  content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
  kind: "note",
  position: i,
  imported: false,
  updated_at: daysAgo(10 - i).toISOString(),
}))

const habit = (id: string, name: string, icon: string, extra: object = {}) => ({
  ...row(id, 50),
  name,
  icon,
  kind: "good",
  metric: "check",
  target: 1,
  period: "day",
  days: null,
  tracks: null,
  ...extra,
})
const habits = [
  habit("h-read", "Leer notas", "lucide:BookOpen", { metric: "count", target: 3, tracks: "reads" }),
  habit("h-gym", "Entrenar", "lucide:Dumbbell"),
  habit("h-water", "Agua", "lucide:GlassWater", { metric: "count", target: 8 }),
]

const reads = Array.from({ length: 14 }, (_, d) =>
  Array.from({ length: d === 0 ? 1 : 3 }, (_, i) => ({
    id: `read-${d}-${i}`,
    user_id: "local",
    note_id: `note-${(d + i) % 5}`,
    read_at: daysAgo(d).toISOString(),
    grade: null,
  })),
).flat()
const log = Array.from({ length: 14 }, (_, d) => [
  { habit_id: "h-gym", amount: d % 3 === 0 ? 0 : 1, target: 1 },
  { habit_id: "h-water", amount: d === 0 ? 5 : 8 - (d % 4), target: 8 },
])
  .flatMap((rows, d) => rows.map((r) => ({ ...r, day: key(daysAgo(d)) })))
  .map((r, i) => ({ ...r, id: `log-${i}`, user_id: "local" }))

storage.setItem("bita-storage", "local")
storage.setItem("bita-migrated-0011", "1")
storage.setItem("bita-migrated-0012", "1")
storage.setItem("bita-theme", light ? "light" : "dark")
const tables = { notebooks, notes, habits, read_log: reads, habit_log: log, skills: [] }
for (const [name, rows] of Object.entries(tables))
  storage.setItem(`bita-local:${name}`, JSON.stringify(rows))
