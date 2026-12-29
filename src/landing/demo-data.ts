import type { ComplianceDay, DayCell, HabitState } from "@/core/store/derive"
import { meets } from "@/core/store/derive"
import type { Habit, Note, NotebookRow, TiptapDoc } from "@/core/types/database"

const DEMO_USER = "demo"

function daysAgoIso(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return d.toISOString()
}

function docFromParagraphs(paragraphs: string[]): TiptapDoc {
  return {
    type: "doc",
    content: paragraphs.map((text) => ({
      type: "paragraph",
      content: [{ type: "text", text }],
    })),
  }
}

export const DEMO_NOTEBOOKS: NotebookRow[] = [
  {
    id: "nb1",
    user_id: DEMO_USER,
    name: "Designing Data-Intensive Applications",
    status: "active",
    started_at: daysAgoIso(45),
    finished_at: null,
    icon: "lucide:Database",
    source: "Libro",
    area: "Sistemas",
    imported: false,
    deleted_at: null,
    created_at: daysAgoIso(45),
    notes: 14,
    rounds: 2,
    last_read: daysAgoIso(1),
    total_count: 4,
  },
  {
    id: "nb2",
    user_id: DEMO_USER,
    name: "A Philosophy of Software Design",
    status: "done",
    started_at: daysAgoIso(90),
    finished_at: daysAgoIso(20),
    icon: "lucide:Layers",
    source: "Libro",
    area: "Arquitectura",
    imported: false,
    deleted_at: null,
    created_at: daysAgoIso(90),
    notes: 9,
    rounds: 4,
    last_read: daysAgoIso(3),
    total_count: 4,
  },
  {
    id: "nb3",
    user_id: DEMO_USER,
    name: "Sistemas distribuidos · MIT 6.824",
    status: "paused",
    started_at: daysAgoIso(60),
    finished_at: null,
    icon: "lucide:Network",
    source: "Curso",
    area: "Sistemas",
    imported: false,
    deleted_at: null,
    created_at: daysAgoIso(60),
    notes: 11,
    rounds: 1,
    last_read: daysAgoIso(8),
    total_count: 4,
  },
  {
    id: "nb4",
    user_id: DEMO_USER,
    name: "Finanzas personales · notas",
    status: "active",
    started_at: daysAgoIso(18),
    finished_at: null,
    icon: "lucide:TrendingUp",
    source: "Notas",
    area: "Finanzas",
    imported: false,
    deleted_at: null,
    created_at: daysAgoIso(18),
    notes: 7,
    rounds: 2,
    last_read: daysAgoIso(2),
    total_count: 4,
  },
]

export type DemoNoteItem = {
  note: Note
  excerpt: string
  body: string
  callout: string
}

const RAW_NOTES: {
  id: string
  notebookId: string
  title: string
  excerpt: string
  body: string
  callout: string
  position: number
}[] = [
  {
    id: "n1",
    notebookId: "nb1",
    title: "Por qué el log es la fuente de verdad",
    excerpt:
      "Todo índice secundario, caché o vista materializada es una proyección derivada de un registro append-only. Si podés reconstruir el estado desde el log, el esquema deja de ser una jaula.",
    body: "Cuando tratás el estado mutable como un caché derivado y el log como verdad primaria, las migraciones dejan de ser cirugía a corazón abierto: reprocesás el log y listo.",
    callout: "Atajos / para bloques, tablas, código y LaTeX.",
    position: 0,
  },
  {
    id: "n2",
    notebookId: "nb2",
    title: "Módulos profundos vs. capas finas",
    excerpt:
      "Una buena abstracción esconde complejidad detrás de una interfaz chica. Cuando dividir una clase hace que el costo de entenderla suba, la frontera está en el lugar equivocado.",
    body: "Si borrar una capa intermedia hace que la complejidad desaparezca en vez de repartirse entre los callers, esa abstracción era un pasamanos innecesario.",
    callout: "Interfaz chica = superficie de test chica.",
    position: 1,
  },
  {
    id: "n3",
    notebookId: "nb3",
    title: "Raft: consenso separado en subproblemas",
    excerpt:
      "Raft no es más rápido que Paxos; es entendible. Separa elección de líder, replicación del log y seguridad para que cada invariante se pueda razonar por separado.",
    body: "Un líder único simplifica el flujo de datos: las entradas siempre viajan en una sola dirección, del líder hacia los seguidores.",
    callout: "Desplegables con ⌘⇧Enter para ocultar demostraciones largas.",
    position: 2,
  },
  {
    id: "n4",
    notebookId: "nb4",
    title: "Margen de seguridad en valuación",
    excerpt:
      "No alcanza con estimar un valor razonable: el margen existe para absorber errores de cálculo y años malos sin perder capital permanente.",
    body: "Cuanto más incierta es la proyección de flujos futuros, más ancho tiene que ser el descuento respecto al valor intrínseco estimado.",
    callout: "Cada lectura suma al progreso del notebook automáticamente.",
    position: 3,
  },
]

export const DEMO_NOTES: DemoNoteItem[] = RAW_NOTES.map((n) => ({
  note: {
    id: n.id,
    user_id: DEMO_USER,
    notebook_id: n.notebookId,
    title: n.title,
    content: docFromParagraphs([n.excerpt, n.body]),
    kind: "note",
    position: n.position,
    imported: false,
    deleted_at: null,
    created_at: daysAgoIso(12 - n.position),
    updated_at: daysAgoIso(n.position + 1),
  },
  excerpt: n.excerpt,
  body: n.body,
  callout: n.callout,
}))

export type DemoHabitItem = {
  habit: Habit
  total: number
  running: boolean
  streak: number
  pastDays: DayCell[] // últimos 6 días antes de hoy; el 7.º sale del total en vivo
}

export const INITIAL_HABITS: DemoHabitItem[] = [
  {
    habit: {
      id: "h1",
      user_id: DEMO_USER,
      name: "Leer",
      icon: "lucide:BookOpen",
      kind: "good",
      metric: "time",
      target: 30 * 60,
      period: "day",
      days: null,
      tracks: null,
      deleted_at: null,
      created_at: daysAgoIso(30),
    },
    total: 25 * 60,
    running: true,
    streak: 9,
    pastDays: [
      { amount: 30 * 60, target: 30 * 60 },
      { amount: 30 * 60, target: 30 * 60 },
      { amount: 20 * 60, target: 30 * 60 },
      { amount: 30 * 60, target: 30 * 60 },
      { amount: 35 * 60, target: 30 * 60 },
      { amount: 30 * 60, target: 30 * 60 },
    ],
  },
  {
    habit: {
      id: "h2",
      user_id: DEMO_USER,
      name: "Entrenar",
      icon: "lucide:Dumbbell",
      kind: "good",
      metric: "check",
      target: 1,
      period: "day",
      days: null,
      tracks: null,
      deleted_at: null,
      created_at: daysAgoIso(30),
    },
    total: 1,
    running: false,
    streak: 5,
    pastDays: [
      { amount: 1, target: 1 },
      { amount: 0, target: 1 },
      { amount: 1, target: 1 },
      { amount: 1, target: 1 },
      { amount: 1, target: 1 },
      { amount: 1, target: 1 },
    ],
  },
  {
    habit: {
      id: "h3",
      user_id: DEMO_USER,
      name: "Agua",
      icon: "lucide:Droplets",
      kind: "good",
      metric: "count",
      target: 8,
      period: "day",
      days: null,
      tracks: null,
      deleted_at: null,
      created_at: daysAgoIso(30),
    },
    total: 5,
    running: false,
    streak: 4,
    pastDays: [
      { amount: 6, target: 8 },
      { amount: 8, target: 8 },
      { amount: 8, target: 8 },
      { amount: 7, target: 8 },
      { amount: 8, target: 8 },
      { amount: 8, target: 8 },
    ],
  },
  {
    habit: {
      id: "h4",
      user_id: DEMO_USER,
      name: "Scroll nocturno",
      icon: "lucide:Smartphone",
      kind: "bad",
      metric: "time",
      target: 15 * 60,
      period: "day",
      days: null,
      tracks: null,
      deleted_at: null,
      created_at: daysAgoIso(30),
    },
    total: 0,
    running: false,
    streak: 6,
    pastDays: [
      { amount: 0, target: 15 * 60 },
      { amount: 10 * 60, target: 15 * 60 },
      { amount: 0, target: 15 * 60 },
      { amount: 0, target: 15 * 60 },
      { amount: 5 * 60, target: 15 * 60 },
      { amount: 0, target: 15 * 60 },
    ],
  },
]

export function toHabitState(item: DemoHabitItem): HabitState {
  const met = meets(item.habit.kind, item.total, item.habit.target)
  return {
    total: item.total,
    today: item.total,
    met,
    streak: met ? item.streak : Math.max(0, item.streak - 1),
    days: [...item.pastDays, { amount: item.total, target: item.habit.target }],
  }
}

const PAST_13_DAYS: ComplianceDay[] = [
  { met: 3, total: 4, progress: 0.72 },
  { met: 4, total: 4, progress: 1 },
  { met: 4, total: 4, progress: 1 },
  { met: 2, total: 4, progress: 0.45 },
  { met: 4, total: 4, progress: 1 },
  { met: 3, total: 4, progress: 0.85 },
  { met: 4, total: 4, progress: 1 },
  { met: 4, total: 4, progress: 1 },
  { met: 4, total: 4, progress: 1 },
  { met: 2, total: 4, progress: 0.6 },
  { met: 4, total: 4, progress: 1 },
  { met: 4, total: 4, progress: 1 },
  { met: 4, total: 4, progress: 1 },
]

export function demoComplianceDays(habits: DemoHabitItem[]): ComplianceDay[] {
  let met = 0
  let sum = 0
  for (const item of habits) {
    const isMet = meets(item.habit.kind, item.total, item.habit.target)
    if (isMet) met++
    if (item.habit.kind === "bad") {
      sum += isMet ? 1 : 0
    } else {
      sum += Math.min(1, item.total / Math.max(item.habit.target, 1))
    }
  }
  const today: ComplianceDay = {
    met,
    total: habits.length,
    progress: habits.length > 0 ? sum / habits.length : 0,
  }
  return [...PAST_13_DAYS, today]
}

export const SHORTCUTS = [
  { keys: ["Enter"], label: "Abrir nota en repaso" },
  { keys: ["←", "→"], label: "Recorrer la cola" },
  { keys: ["⌘", "K"], label: "Ir a cualquier notebook" },
  { keys: ["h", "1"], label: "Marcar hábito" },
] as const
