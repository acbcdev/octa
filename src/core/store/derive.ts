import { dayKey } from "@/core/lib/day-key"
import type {
  Notebook,
  NotebookRow,
  NotebookStatus,
  Habit,
  HabitKind,
  HabitPeriod,
} from "@/core/types/database"
import type { HabitLogRow, NoteRef, ReadRow, Snapshot } from "@/core/store/types"

// Todo lo derivado vive acá: funciones puras `Snapshot → hecho del dominio`. Sin React, sin
// adapter, sin red.
//
// Antes esto estaba repartido en tres estrategias incompatibles (la RPC `notebooks_page` en SQL,
// `useReadStats` en JS, `useRetention` con un join + JS). Ahora hay un solo hogar y lo usan los
// dos adapters — que es lo que hace que "modo local" y "modo Supabase" signifiquen lo mismo en
// vez de parecerse.
//
// El snapshot ya trae sólo filas vivas (el adapter filtró `deleted_at`), así que acá NO se vuelve
// a chequear: la regla vive en un lado solo.

export type NotebooksQuery = {
  q: string
  status: NotebookStatus | "todos"
  sort: "recientes" | "nombre" | "rondas"
  // Invierte la dirección natural del sort (recientes → viejos primero, nombre → Z-A, rondas → menos).
  reverse?: boolean
  page: number
  pageSize: number
}

const STATUS_ORDER: Record<NotebookStatus, number> = { active: 0, paused: 1, done: 2 }

// Orden estable de la app: active → paused → done, después más nuevo primero. Lo usan el sidebar,
// la command palette y el form de notebook.
export function liveNotebooks(snap: Snapshot): Notebook[] {
  return snap.notebooks.toSorted(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.created_at.localeCompare(a.created_at),
  )
}

// Las notas de un notebook, en orden de `position`. Las Flashcards (`kind =
// 'flashcard'`) no entran.
export function notebookNotes(snap: Snapshot, notebookId: string): NoteRef[] {
  return snap.notes
    .filter((n) => n.notebook_id === notebookId && n.kind === "note")
    .toSorted((a, b) => a.position - b.position)
}

// Position de una nota nueva al final del notebook: max+1, no `length` (borrar deja huecos y
// `length` repetiría el position de la última). Colisión = orden ambiguo, no error.
export function nextNotePosition(snap: Snapshot | undefined, notebookId: string): number {
  const notes = snap ? notebookNotes(snap, notebookId) : []
  return Math.max(-1, ...notes.map((n) => n.position)) + 1
}

// Índice de todas las notas para la command palette y el "últ. repaso" por notebook.
// kind = 'note' y no notebook_id: las flashcards SÍ tienen notebook y no se listan (ADR 0010).
export function noteRefs(snap: Snapshot): NoteRef[] {
  return snap.notes.filter((n) => n.kind === "note").toSorted((a, b) => a.position - b.position)
}

// La nota en la que se entra a un notebook: la última editada (máx updated_at). Es un HECHO
// derivado, no ordena nada: el índice queda por position.
// `?? created_at`: filas viejas de localStorage anteriores a 0013 no traen la columna.
export function lastEditedNote(notes: NoteRef[]): NoteRef | undefined {
  return notes.reduce<NoteRef | undefined>(
    (best, n) =>
      !best || (n.updated_at ?? n.created_at) > (best.updated_at ?? best.created_at) ? n : best,
    undefined,
  )
}

// Cuántas veces se leyó cada nota y cuándo fue la última.
function readsByNote(reads: ReadRow[]) {
  const map = new Map<string, { count: number; last: string | null }>()
  for (const r of reads) {
    const prev = map.get(r.note_id)
    map.set(r.note_id, {
      count: (prev?.count ?? 0) + 1,
      last: !prev?.last || r.read_at > prev.last ? r.read_at : prev.last,
    })
  }
  return map
}

const SORTS: Record<NotebooksQuery["sort"], (a: NotebookRow, b: NotebookRow) => number> = {
  nombre: (a, b) => a.name.localeCompare(b.name),
  rondas: (a, b) => b.rounds - a.rounds,
  // created_at desc: la card muestra la fecha de creación, así que el orden coincide con lo visible.
  recientes: (a, b) => b.created_at.localeCompare(a.created_at),
}

// La página de la pantalla Notebooks. Reemplaza a la RPC `notebooks_page` (migraciones 0006-0009), que
// queda en la DB sin que nadie la llame.
//
// `rounds` es el MÍNIMO de repasos entre las notas del notebook — "cuántas vueltas completas le
// diste", no el total. Un notebook con una nota sin leer tiene 0 rondas por más que las otras 24
// estén leídas 5 veces. Sale así de la RPC (`min(coalesce(rd.cnt, 0))`) y se mantiene.
export function notebooksPage(
  snap: Snapshot,
  query: NotebooksQuery,
): { rows: NotebookRow[]; total: number } {
  const perNote = readsByNote(snap.reads)

  // Sólo notas `kind = 'note'` con notebook: las flashcards no cuentan para el progreso del notebook
  // (ADR 0010) y una nota huérfana no tiene a quién sumarle.
  const stats = new Map<string, { notes: number; rounds: number; last_read: string | null }>()
  for (const n of snap.notes) {
    if (n.kind !== "note" || !n.notebook_id) continue
    const r = perNote.get(n.id)
    const s = stats.get(n.notebook_id)
    if (!s) {
      stats.set(n.notebook_id, { notes: 1, rounds: r?.count ?? 0, last_read: r?.last ?? null })
      continue
    }
    s.notes++
    s.rounds = Math.min(s.rounds, r?.count ?? 0)
    if (r?.last && (!s.last_read || r.last > s.last_read)) s.last_read = r.last
  }

  const q = query.q.toLowerCase()
  // flatMap: un solo pasaje en vez de .filter().map() (dos vueltas a la lista).
  const rows: NotebookRow[] = snap.notebooks
    .flatMap((c) => {
      if (query.status !== "todos" && c.status !== query.status) return []
      if (q !== "" && !c.name.toLowerCase().includes(q)) return []
      const s = stats.get(c.id)
      return [
        {
          ...c,
          notes: s?.notes ?? 0,
          rounds: s?.rounds ?? 0,
          last_read: s?.last_read ?? null,
          total_count: 0, // se completa abajo con el total real
        },
      ]
    })
    // `created_at desc` es el desempate final, igual que en la RPC.
    // reverse invierte todo, incluido nulls-last: "más viejos primero" pone los sin leer arriba,
    // que es lo que querés ver si buscás lo abandonado.
    .toSorted(
      (a, b) =>
        (query.reverse ? -1 : 1) *
        (SORTS[query.sort](a, b) || b.created_at.localeCompare(a.created_at)),
    )

  const total = rows.length
  const from = (query.page - 1) * query.pageSize
  return {
    // `total_count` viajaba repetido en cada fila de la RPC; se respeta la forma para no tocar la
    // pantalla. A diferencia de la RPC, una página fuera de rango sigue informando el total real.
    rows: rows.slice(from, from + query.pageSize).map((r) => ({ ...r, total_count: total })),
    total,
  }
}

// La cola de repaso. Reemplaza a la RPC `review_queue()` (migración 0003).
//
// Devuelve refs, no notas completas: el `content` de la nota servida lo pide Repaso aparte con
// `store.note(id)`, y sólo de la que está mirando.
//
// El `join notebooks` de la RPC dejaba afuera las notas sin notebook (`notebook_id` null, notebook borrado
// con FK set null — ADR 0002). Se replica. El `status` del notebook NO filtra: active, paused y done
// entran igual (CONTEXT.md).
//
// Diferencia consciente con la RPC: ante empate de fecha, acá desempata `created_at` y después
// `id`. La RPC no desempataba, así que el orden lo elegía Postgres. Determinista es mejor que
// fiel a un no-determinismo.
export function reviewQueue(snap: Snapshot): NoteRef[] {
  const perNote = readsByNote(snap.reads)
  const live = new Set(snap.notebooks.map((c) => c.id))

  return snap.notes
    .filter((n) => n.kind === "note" && n.notebook_id && live.has(n.notebook_id))
    .toSorted((a, b) => {
      const la = perNote.get(a.id)?.last ?? null
      const lb = perNote.get(b.id)?.last ?? null
      if (la !== lb) {
        // nulls first: una nota que nunca se leyó gana siempre.
        if (!la) return -1
        if (!lb) return 1
        return la.localeCompare(lb)
      }
      return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)
    })
}

// Ventana de las barras del header de Hoy: más atrás es un calendario, otra UI.
export const HISTORY_DAYS = 14

export type NoteReads = { count: number; last: string | null }
export type ReadStats = {
  today: number
  byNote: Map<string, NoteReads>
  byDay: Map<string, number>
}

export const EMPTY_READ_STATS: ReadStats = {
  today: 0,
  byNote: new Map(),
  byDay: new Map(),
}

// La racha de lectura ya no vive acá: es la del hábito `tracks = 'reads'` (readGoal).
export function readStats(snap: Snapshot, now = new Date()): ReadStats {
  const byDay = new Map<string, number>()
  for (const r of snap.reads) {
    // Sólo una Flashcard lleva `grade`: responderla no es leer una nota ni suma a la Meta de lectura.
    if (r.grade) continue
    const day = dayKey(new Date(r.read_at))
    byDay.set(day, (byDay.get(day) ?? 0) + 1)
  }
  const byNote = readsByNote(snap.reads) as Map<string, NoteReads>
  return { today: byDay.get(dayKey(now)) ?? 0, byNote, byDay }
}

// El `target` que le corresponde a un día del log: si la fila YA existe vale el suyo —congelado—,
// y si no, la meta viva del hábito (ADR 0009).
//
// Vive acá y no en los adapters a propósito. Cuando cada adapter lo resolvía por su cuenta no
// coincidían: el local respetaba el target guardado y el de Supabase lo pisaba con el del upsert.
// Ahora el llamador arma la fila completa y el adapter sólo la escribe.
export function frozenTarget(
  log: HabitLogRow[],
  habitId: string,
  day: string,
  liveTarget: number,
): number {
  return log.find((r) => r.habit_id === habitId && r.day === day)?.target ?? liveTarget
}

// ── Hábitos ──────────────────────────────────────────────────────────────

export type DayCell = { amount: number; target: number }
export type HabitState = {
  total: number
  today: number
  met: boolean
  streak: number
  days: DayCell[]
}

// Ventana de la serie por período (dots del tile + panel): celdas del período del hábito
// (ADR 0013). Más atrás es un calendario, que es otra UI (spec: Out of Scope).
export const SERIES: Record<HabitPeriod, number> = { day: 7, week: 5, month: 4 }

// good = piso (llegar al target), bad = techo (no pasarlo). Mismo cálculo, signo distinto.
export const meets = (kind: HabitKind, total: number, target: number) =>
  kind === "good" ? total >= target : total <= target

// La fecha del índice `i` de la serie DIARIA (13 = hoy). Sólo la usa el panel de hábitos
// diarios — la corrección de días pasados no existe para semana/mes (ADR 0013).
export function dayAt(i: number, now = new Date()) {
  const d = new Date(now)
  d.setDate(d.getDate() - (SERIES.day - 1 - i))
  return d
}

// La fecha de ARRANQUE del período índice `i` de la serie (SERIES[period]-1 = el período en
// curso): lunes para semana, día 1 para mes, el día tal cual para `day`. La usa el panel para
// etiquetar la celda y para saber qué fila escribe la corrección del período.
export function periodStartAt(i: number, period: HabitPeriod, now = new Date()) {
  const back = SERIES[period] - 1 - i
  const d = new Date(now)
  if (period === "week") return monday(new Date(d.setDate(d.getDate() - back * 7)))
  if (period === "month") {
    d.setDate(1)
    d.setMonth(d.getMonth() - back)
    return d
  }
  return dayAt(i, now)
}

// habit_log.day ya es fecha local (ADR 0009): se parsea con las partes explícitas y NO con
// new Date(day), que lo leería como UTC y a la noche devolvería el día anterior.
// Exportado: el Cronómetro necesita la fecha del startedDay para derivar su período.
export function parseDay(day: string) {
  const [y, m, d] = day.split("-").map(Number)
  return new Date(y, m - 1, d)
}

// El lunes de esa semana. getDay() es 0=dom, así que el corrimiento es (día + 6) % 7.
function monday(d: Date) {
  const x = new Date(d)
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}

const KEY: Record<HabitPeriod, (d: Date) => string> = {
  day: dayKey,
  week: (d) => dayKey(monday(d)),
  month: (d) => dayKey(d).slice(0, 7),
}

// Clave del período que contiene `d`. Las tres ordenan lexicográficamente igual que
// cronológicamente, que es lo que hace comparable "¿este período es anterior al de created_at?".
export function periodKey(d: Date, period: HabitPeriod) {
  return KEY[period](d)
}

// Muta el cursor un período hacia atrás. En `month` primero va al día 1: sin eso, restarle un mes
// al 31 de marzo cae en marzo otra vez (31 de febrero no existe).
const stepBack: Record<HabitPeriod, (d: Date) => void> = {
  day: (d) => d.setDate(d.getDate() - 1),
  week: (d) => d.setDate(d.getDate() - 7),
  month: (d) => {
    d.setDate(1)
    d.setMonth(d.getMonth() - 1)
  },
}

// `total` es la SUMA de amount del período (en `time`, minutos), no un count: las tres métricas
// comparten esta función y no hay una sola rama por métrica.
// `habit.days` (el schedule lun/mié/vie) no se lee acá a propósito — es recordatorio, no regla
// (ADR 0009). Si alguna vez aparece en este archivo, está mal.
// Un período = { suma de amount, target congelado }. Con varias filas y targets distintos en el
// mismo período gana el de la fila más nueva. Lo comparten la racha/serie y la Historia.
function periodTotals(habit: Habit, rows: HabitLogRow[]) {
  const periods = new Map<string, { total: number; target: number; day: string }>()
  for (const r of rows) {
    if (r.habit_id !== habit.id) continue
    const key = periodKey(parseDay(r.day), habit.period)
    const prev = periods.get(key)
    if (!prev) {
      periods.set(key, { total: r.amount, target: r.target, day: r.day })
    } else {
      prev.total += r.amount
      if (r.day > prev.day) {
        prev.target = r.target
        prev.day = r.day
      }
    }
  }
  return periods
}

export function deriveHabit(habit: Habit, rows: HabitLogRow[], now = new Date()): HabitState {
  const periods = periodTotals(habit, rows)

  const currentKey = periodKey(now, habit.period)
  const metAt = (key: string) => {
    const p = periods.get(key)
    // El período actual se puntúa contra la meta VIVA (subirla hoy re-puntúa hoy); los cerrados,
    // contra el target congelado de sus filas — eso es lo que sostiene las rachas viejas (ADR 0009).
    const target = key === currentKey ? habit.target : (p?.target ?? habit.target)
    return meets(habit.kind, p?.total ?? 0, target)
  }

  const met = metAt(currentKey)

  // Racha = períodos cumplidos consecutivos hacia atrás. El piso es el período en que se creó el
  // hábito: antes de existir no hay nada que cumplir (y sin ese piso un `bad` sin filas contaría
  // hacia atrás para siempre).
  const floor = periodKey(new Date(habit.created_at), habit.period)
  const cursor = new Date(now)
  // En un `good`, el período actual todavía sin cumplir no corta la racha (misma regla que
  // readStats). En un `bad` sí: pasarse del techo es el fracaso, no una tarea pendiente.
  if (!met && habit.kind === "good") stepBack[habit.period](cursor)
  let streak = 0
  while (periodKey(cursor, habit.period) >= floor && metAt(periodKey(cursor, habit.period))) {
    streak++
    stepBack[habit.period](cursor)
  }

  // Serie en el período del hábito (ADR 0013): N celdas caminando períodos hacia atrás con las
  // mismas primitivas de la racha. Celda cerrada contra el target congelado de sus filas, la
  // actual contra la meta viva. Un período sin filas es 0 con el target vivo — el pct manda.
  const days: DayCell[] = []
  const serieCursor = new Date(now)
  for (let i = 0; i < SERIES[habit.period]; i++) {
    const key = periodKey(serieCursor, habit.period)
    const p = periods.get(key)
    days.unshift({
      amount: p?.total ?? 0,
      target: key === currentKey ? habit.target : (p?.target ?? habit.target),
    })
    stepBack[habit.period](serieCursor)
  }

  return {
    total: periods.get(currentKey)?.total ?? 0,
    // amount de HOY (día), no del período: el toggle del tile y el cronómetro escriben la fila
    // de hoy — sumarle el total de la semana le pisaría los días anteriores.
    today: rows.find((r) => r.habit_id === habit.id && r.day === dayKey(now))?.amount ?? 0,
    met,
    streak,
    days,
  }
}

// Historia de hábito (CONTEXT.md): las 53 semanas que terminan hoy (siempre cubren desde el 1 de enero del año en
// curso, que es lo que dibuja el graph por año), en el período del hábito — días desde el lunes de
// hace 52 semanas, 53 semanas, o los meses que toca ese rango. No es la
// Serie (SERIES, 7/5/4): esa alimenta tile y panel; esta, el graph del HabitsDialog.
export const HISTORY_WEEKS = 53
export type HistoryCell = DayCell & { start: Date; before: boolean }

const stepForward: Record<HabitPeriod, (d: Date) => void> = {
  day: (d) => d.setDate(d.getDate() + 1),
  week: (d) => d.setDate(d.getDate() + 7),
  month: (d) => {
    d.setDate(1)
    d.setMonth(d.getMonth() + 1)
  },
}

export function habitHistory(habit: Habit, rows: HabitLogRow[], now = new Date()): HistoryCell[] {
  const periods = periodTotals(habit, rows)
  const currentKey = periodKey(now, habit.period)
  const floor = periodKey(new Date(habit.created_at), habit.period)
  const cursor = monday(now)
  cursor.setDate(cursor.getDate() - (HISTORY_WEEKS - 1) * 7)
  if (habit.period === "month") cursor.setDate(1)

  const cells: HistoryCell[] = []
  for (let key = periodKey(cursor, habit.period); key <= currentKey;) {
    const p = periods.get(key)
    cells.push({
      start: new Date(cursor),
      amount: p?.total ?? 0,
      // Misma regla que la serie (ADR 0009): cerrada = congelado, actual = meta viva.
      target: key === currentKey ? habit.target : (p?.target ?? habit.target),
      before: key < floor,
    })
    stepForward[habit.period](cursor)
    key = periodKey(cursor, habit.period)
  }
  return cells
}

// Leer notas es un hábito (`tracks = 'reads'`, migración 0014) cuyo log no se escribe: sus filas
// salen de read_log, un día = cuántas notas se leyeron. Así racha y Cumplimiento diario lo tratan
// igual que a cualquier `good count/day`, sin doble escritura.
// ponytail: target vivo en todas las filas — cambiar la meta re-puntúa días viejos. Si molesta,
// congelar escribiendo la fila en habit_log al marcar leído.
export const readsHabit = (snap: Snapshot) => snap.habits.find((h) => h.tracks === "reads")

export function habitLog(snap: Snapshot): HabitLogRow[] {
  const h = readsHabit(snap)
  if (!h) return snap.habitLog
  const rows = [...readStats(snap).byDay].map(([day, amount]) => ({
    habit_id: h.id,
    day,
    amount,
    target: h.target,
  }))
  return [...snap.habitLog, ...rows]
}

// Snapshot → HabitState. Un habit, un lugar: la firma es Snapshot como el resto de derive.
export function habitState(snap: Snapshot, habitId: string, now = new Date()): HabitState | null {
  const habit = snap.habits.find((h) => h.id === habitId)
  if (!habit) return null
  return deriveHabit(habit, habitLog(snap), now)
}

// La meta de lectura de Hoy. `null` = todavía no la configuró (onboarding).
export function readGoal(snap: Snapshot, now = new Date()) {
  const h = readsHabit(snap)
  return h
    ? { habit: h, target: h.target, streak: deriveHabit(h, habitLog(snap), now).streak }
    : null
}

// Cumplimiento diario (CONTEXT.md): las barras del header de Hoy. Por día, los hábitos vivos ese
// día (creados ese día o antes). `met/total` cuenta SOLO los `day` (el verde); `progress` es la
// altura y suma a todos (ADR 0026).
export type ComplianceDay = { met: number; total: number; progress: number }

// Semana y mes pesan menos: un día es una fracción chica de su período.
const WEIGHT: Record<HabitPeriod, number> = { day: 1, week: 0.5, month: 0.25 }

// Qué fracción del período ya pasó al cerrar `d` (incluido): lun = 1/7, día 10 de un mes de 30 = 10/30.
const elapsed: Record<HabitPeriod, (d: Date) => number> = {
  day: () => 1,
  week: (d) => (((d.getDay() + 6) % 7) + 1) / 7,
  month: (d) => d.getDate() / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(),
}

export function dailyCompliance(snap: Snapshot, now = new Date()): ComplianceDay[] {
  const log = habitLog(snap)
  return Array.from({ length: HISTORY_DAYS }, (_, i) => {
    const d = new Date(now)
    d.setDate(d.getDate() - (HISTORY_DAYS - 1 - i))
    const day = dayKey(d)
    let met = 0
    let total = 0
    let sum = 0
    let weight = 0
    for (const h of snap.habits) {
      if (dayKey(new Date(h.created_at)) > day) continue
      // Lo acumulado del período HASTA ese día (en `day`, la fila del día), contra el target de la
      // fila más nueva — sin filas, la meta viva (misma regla que frozenTarget).
      const key = periodKey(d, h.period)
      const rows = log.filter(
        (r) => r.habit_id === h.id && r.day <= day && periodKey(parseDay(r.day), h.period) === key,
      )
      const amount = rows.reduce((s, r) => s + r.amount, 0)
      const last = rows.reduce<HabitLogRow | undefined>(
        (a, r) => (a && a.day > r.day ? a : r),
        undefined,
      )
      const target = last?.target ?? h.target
      const ok = meets(h.kind, amount, target)
      if (h.period === "day") {
        total++
        if (ok) met++
      }
      // good: ritmo contra lo esperado a esa altura del período (en `day` = la meta entera).
      // bad: binario — "medio recaí" no existe.
      const expected = target * elapsed[h.period](d)
      const p = h.kind === "bad" ? Number(ok) : expected > 0 ? Math.min(amount / expected, 1) : 1
      sum += WEIGHT[h.period] * p
      weight += WEIGHT[h.period]
    }
    return { met, total, progress: weight ? sum / weight : 0 }
  })
}
