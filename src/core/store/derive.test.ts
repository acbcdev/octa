import {
  dailyCompliance,
  notebookNotes,
  notebooksPage,
  frozenTarget,
  lastEditedNote,
  liveNotebooks,
  noteRefs,
  readGoal,
  readStats,
  reviewQueue,
  type NotebooksQuery,
} from "@/core/store/derive"
import type { Habit, Notebook } from "@/core/types/database"
import type { NoteRef, ReadRow, Snapshot } from "@/core/store/types"

// `derive.ts` es donde vive TODA la derivación del dominio, y la comparten los dos adapters. Es
// además la versión en JS de lo que hacían las RPC `notebooks_page` (0006-0009) y `review_queue`
// (0003), que quedaron sin llamador. Sin estos tests, "modo local" y "modo Supabase" sólo se
// parecen.
//
// Nota: el snapshot ya viene filtrado por el adapter (sólo filas vivas), así que acá no hay casos
// de `deleted_at` — esa regla se testea del lado del adapter (local-store.test.ts).

const notebook = (over: Partial<Notebook> = {}): Notebook => ({
  id: "c1",
  user_id: "u1",
  name: "Notebook",
  status: "active",
  started_at: null,
  finished_at: null,
  icon: null,
  source: null,
  area: null,
  imported: false,
  deleted_at: null,
  created_at: "2026-01-01T00:00:00Z",
  ...over,
})

const note = (over: Partial<NoteRef> = {}): NoteRef => ({
  id: "n1",
  title: "Nota",
  notebook_id: "c1",
  position: 0,
  kind: "note",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  ...over,
})

const read = (note_id: string, read_at: string, grade: ReadRow["grade"] = null): ReadRow => ({
  note_id,
  read_at,
  grade,
})

const snapshot = (over: Partial<Snapshot> = {}): Snapshot => ({
  notebooks: [notebook()],
  notes: [],
  reads: [],
  habits: [],
  habitLog: [],
  assets: [],
  operations: [],
  saved: [],
  due: [],
  goals: [],
  goalLog: [],
  accounts: [],
  movements: [],
  ...over,
})

const query = (over: Partial<NotebooksQuery> = {}): NotebooksQuery => ({
  q: "",
  status: "todos",
  sort: "recientes",
  page: 1,
  pageSize: 24,
  ...over,
})

describe("liveNotebooks", () => {
  test("ordena active → paused → done, y dentro de cada grupo el más nuevo primero", () => {
    const snap = snapshot({
      notebooks: [
        notebook({ id: "done", status: "done" }),
        notebook({ id: "viejo", created_at: "2026-01-01T00:00:00Z" }),
        notebook({ id: "paused", status: "paused" }),
        notebook({ id: "nuevo", created_at: "2026-05-01T00:00:00Z" }),
      ],
    })
    expect(liveNotebooks(snap).map((c) => c.id)).toEqual(["nuevo", "viejo", "paused", "done"])
  })
})

describe("notebookNotes / noteRefs", () => {
  test("las del notebook, por position, y sin flashcards (no se listan en el notebook)", () => {
    const snap = snapshot({
      notes: [
        note({ id: "b", position: 1 }),
        note({ id: "a", position: 0 }),
        note({ id: "f", kind: "flashcard", position: 2 }),
        note({ id: "otra", notebook_id: "c2" }),
      ],
    })
    expect(notebookNotes(snap, "c1").map((n) => n.id)).toEqual(["a", "b"])
    expect(noteRefs(snap).map((n) => n.id)).toEqual(["a", "otra", "b"])
  })

  // Selección inicial del notebook: máx updated_at, sin
  // tocar el orden de la lista. Filas viejas de localStorage pueden no traer updated_at.
  test("lastEditedNote: máx updated_at, con fallback a created_at", () => {
    const notes = [
      note({ id: "a", updated_at: "2026-01-01" }),
      note({ id: "b", updated_at: "2026-06-01" }),
      note({ id: "c", updated_at: "2026-03-01" }),
    ]
    expect(lastEditedNote(notes)?.id).toBe("b")
    expect(lastEditedNote([])).toBeUndefined()
    expect(lastEditedNote([note({ id: "vieja", updated_at: undefined })])?.id).toBe("vieja")
  })
})

describe("notebooksPage", () => {
  test("cuenta notas y `rondas` es el MÍNIMO de repasos entre ellas", () => {
    // Dos notas: una leída dos veces, otra ninguna. La vuelta completa que diste es 0.
    const snap = snapshot({
      notes: [note({ id: "n1" }), note({ id: "n2" })],
      reads: [read("n1", "2026-02-01T10:00:00Z"), read("n1", "2026-02-02T10:00:00Z")],
    })
    const { rows } = notebooksPage(snap, query())
    expect(rows[0].notes).toBe(2)
    expect(rows[0].rounds).toBe(0)
    expect(rows[0].last_read).toBe("2026-02-02T10:00:00Z")
  })

  test("las flashcards no cuentan para el progreso del notebook", () => {
    const snap = snapshot({ notes: [note({ id: "n1" }), note({ id: "f1", kind: "flashcard" })] })
    expect(notebooksPage(snap, query()).rows[0].notes).toBe(1)
  })

  test("filtra por nombre sin distinguir mayúsculas y por estado", () => {
    const snap = snapshot({
      notebooks: [
        notebook({ id: "c1", name: "React Avanzado" }),
        notebook({ id: "c2", name: "Postgres", status: "done" }),
      ],
    })
    expect(notebooksPage(snap, query({ q: "react" })).rows).toHaveLength(1)
    expect(notebooksPage(snap, query({ q: "REACT" })).rows[0].id).toBe("c1")
    expect(notebooksPage(snap, query({ status: "done" })).rows[0].id).toBe("c2")
  })

  test("`recientes` ordena por created_at desc, ignorando lecturas", () => {
    const snap = snapshot({
      notebooks: [
        notebook({ id: "viejo", created_at: "2026-01-01T00:00:00Z" }),
        notebook({ id: "nuevo", created_at: "2026-09-01T00:00:00Z" }),
      ],
      notes: [note({ id: "n1", notebook_id: "viejo" })],
      reads: [read("n1", "2026-10-01T10:00:00Z")],
    })
    expect(notebooksPage(snap, query()).rows.map((r) => r.id)).toEqual(["nuevo", "viejo"])
  })

  test("`rondas` ordena de más a menos vueltas completas", () => {
    const snap = snapshot({
      notebooks: [notebook({ id: "c1" }), notebook({ id: "c2" })],
      notes: [note({ id: "n1", notebook_id: "c1" }), note({ id: "n2", notebook_id: "c2" })],
      reads: [read("n2", "2026-02-01T10:00:00Z")],
    })
    expect(notebooksPage(snap, query({ sort: "rondas" })).rows.map((r) => r.id)).toEqual([
      "c2",
      "c1",
    ])
  })

  test("`reverse` invierte la dirección natural del sort", () => {
    const snap = snapshot({
      notebooks: [notebook({ id: "b", name: "Beta" }), notebook({ id: "a", name: "Alfa" })],
    })
    const ids = (reverse: boolean) =>
      notebooksPage(snap, query({ sort: "nombre", reverse })).rows.map((r) => r.id)
    expect(ids(false)).toEqual(["a", "b"])
    expect(ids(true)).toEqual(["b", "a"])
  })

  test("pagina y el total es el de TODO el filtro, repetido en cada fila", () => {
    const snap = snapshot({
      notebooks: Array.from({ length: 5 }, (_, i) =>
        notebook({ id: `c${i}`, created_at: `2026-01-0${i + 1}T00:00:00Z` }),
      ),
    })
    const page2 = notebooksPage(snap, query({ page: 2, pageSize: 2 }))
    expect(page2.total).toBe(5)
    expect(page2.rows.map((r) => r.id)).toEqual(["c2", "c1"]) // created_at desc: c4,c3 | c2,c1 | c0
    expect(page2.rows.every((r) => r.total_count === 5)).toBe(true)
  })

  test("una página fuera de rango sigue informando el total real", () => {
    // La RPC devolvía `total_count` leyéndolo de la primera fila, así que sin filas informaba 0.
    const snap = snapshot({ notebooks: [notebook()] })
    expect(notebooksPage(snap, query({ page: 9 }))).toEqual({ rows: [], total: 1 })
  })
})

describe("reviewQueue", () => {
  test("las nunca-leídas van primero, después la más vieja", () => {
    const snap = snapshot({
      notes: [note({ id: "leida-hoy" }), note({ id: "nunca" }), note({ id: "leida-vieja" })],
      reads: [
        read("leida-hoy", "2026-06-01T10:00:00Z"),
        read("leida-vieja", "2026-01-01T10:00:00Z"),
      ],
    })
    expect(reviewQueue(snap).map((n) => n.id)).toEqual(["nunca", "leida-vieja", "leida-hoy"])
  })

  test("de una nota leída varias veces manda la ÚLTIMA lectura, no la primera", () => {
    const snap = snapshot({
      notes: [note({ id: "a" }), note({ id: "b" })],
      reads: [
        read("a", "2026-01-01T10:00:00Z"),
        read("a", "2026-06-01T10:00:00Z"), // `a` se leyó recién → va última
        read("b", "2026-03-01T10:00:00Z"),
      ],
    })
    expect(reviewQueue(snap).map((n) => n.id)).toEqual(["b", "a"])
  })

  test("deja afuera las notas sin notebook y las de un notebook que ya no está", () => {
    const snap = snapshot({
      notebooks: [notebook({ id: "vivo" })],
      notes: [
        note({ id: "ok", notebook_id: "vivo" }),
        note({ id: "huerfana", notebook_id: null }),
        note({ id: "de-notebook-muerto", notebook_id: "otro" }),
      ],
    })
    expect(reviewQueue(snap).map((n) => n.id)).toEqual(["ok"])
  })

  test("el status del notebook NO filtra: paused y done entran igual", () => {
    const snap = snapshot({
      notebooks: [notebook({ id: "a", status: "paused" }), notebook({ id: "b", status: "done" })],
      notes: [note({ id: "n1", notebook_id: "a" }), note({ id: "n2", notebook_id: "b" })],
    })
    expect(reviewQueue(snap)).toHaveLength(2)
  })

  test("las filas viejas kind=flashcard no entran a la cola", () => {
    const snap = snapshot({
      notes: [note({ id: "n" }), note({ id: "f", kind: "flashcard" })],
    })
    expect(reviewQueue(snap).map((n) => n.id)).toEqual(["n"])
  })

  test("sin límite: devuelve la cola completa", () => {
    const snap = snapshot({ notes: Array.from({ length: 10 }, (_, i) => note({ id: `n${i}` })) })
    expect(reviewQueue(snap)).toHaveLength(10)
  })
})

describe("frozenTarget", () => {
  // La regla de ADR 0009, en un solo lugar. Antes vivía duplicada en los dos adapters y NO
  // coincidían: el local respetaba el target guardado y el de Supabase lo pisaba con el del upsert.
  test("un día ya registrado conserva SU target aunque la meta viva haya cambiado", () => {
    const log = [{ habit_id: "h1", day: "2026-08-25", amount: 1, target: 3 }]
    expect(frozenTarget(log, "h1", "2026-08-25", 10)).toBe(3)
  })

  test("un día sin fila se congela con la meta viva", () => {
    expect(frozenTarget([], "h1", "2026-08-25", 10)).toBe(10)
  })
})

describe("readStats", () => {
  const now = new Date("2026-07-24T20:00:00")
  const at = (day: string, h = "10:00:00") => `2026-07-${day}T${h}`

  test("today cuenta las lecturas de hoy", () => {
    const s = readStats(snapshot({ reads: [read("n1", at("23")), read("n2", at("24"))] }), now)
    expect(s.today).toBe(1)
  })

  test("byNote acumula repasos y guarda el último", () => {
    const s = readStats(
      snapshot({
        reads: [read("n1", at("22")), read("n1", at("24", "09:00:00")), read("n1", at("23"))],
      }),
      now,
    )
    expect(s.byNote.get("n1")).toEqual({ count: 3, last: at("24", "09:00:00") })
  })
})

describe("dailyCompliance", () => {
  // Hoy = 13 oct 2026 al mediodía local; la ventana termina hoy (índice 13).
  const now = new Date(2026, 9, 13, 12)
  const createdAt = (d: number) => new Date(2026, 9, d, 9).toISOString()
  const habit = (over: Partial<Habit> = {}): Habit => ({
    id: "h",
    user_id: "u1",
    name: "Hábito",
    icon: null,
    kind: "good",
    metric: "count",
    target: 3,
    period: "day",
    days: null,
    tracks: null,
    deleted_at: null,
    created_at: createdAt(1),
    ...over,
  })
  const row = (habit_id: string, day: string, amount: number, target = 3) => ({
    habit_id,
    day,
    amount,
    target,
  })

  test("día mixto: good cumplido + bad sin log cumplen, good parcial suma su fracción", () => {
    const snap = snapshot({
      habits: [
        habit({ id: "ok" }),
        habit({ id: "partial" }),
        habit({ id: "bad", kind: "bad", target: 0 }),
      ],
      habitLog: [row("ok", "2026-10-12", 3), row("partial", "2026-10-12", 1)],
    })
    const d = dailyCompliance(snap, now)[12]
    expect(d).toMatchObject({ met: 2, total: 3 })
    expect(d.progress).toBeCloseTo((1 + 1 / 3 + 1) / 3)
  })

  test("bad pasado del techo aporta 0, no fracción", () => {
    const snap = snapshot({
      habits: [habit({ id: "b", kind: "bad", target: 2 })],
      habitLog: [row("b", "2026-10-12", 3, 2)],
    })
    expect(dailyCompliance(snap, now)[12]).toEqual({ met: 0, total: 1, progress: 0 })
  })

  test("se puntúa contra el target congelado de la fila, no la meta viva", () => {
    const snap = snapshot({
      habits: [habit({ id: "h", target: 5 })],
      habitLog: [row("h", "2026-10-12", 3, 3)],
    })
    expect(dailyCompliance(snap, now)[12]).toEqual({ met: 1, total: 1, progress: 1 })
  })

  test("un hábito creado después del día no cuenta ese día", () => {
    const snap = snapshot({ habits: [habit({ id: "h", kind: "bad", created_at: createdAt(12) })] })
    const days = dailyCompliance(snap, now)
    expect(days[11]).toEqual({ met: 0, total: 0, progress: 0 }) // 11 oct
    expect(days[12]).toEqual({ met: 1, total: 1, progress: 1 }) // 12 oct, día de creación
  })

  // 13 oct 2026 es martes: van 2/7 de la semana. 3/semana → se esperan 6/7 a esta altura.
  test("semanal: suma por ritmo del período con medio peso, fuera de met/total", () => {
    const snap = snapshot({
      habits: [habit({ id: "d" }), habit({ id: "w", period: "week" })],
      habitLog: [row("d", "2026-10-13", 3), row("w", "2026-10-12", 3 / 7)],
    })
    const d = dailyCompliance(snap, now)[13]
    expect(d).toMatchObject({ met: 1, total: 1 })
    expect(d.progress).toBeCloseTo((1 + 0.5 * 0.5) / 1.5)
  })

  test("semanal: adelantado topa en 1; lo de la semana anterior (dom 11) no suma", () => {
    const snap = snapshot({
      habits: [habit({ id: "w", period: "week" })],
      habitLog: [row("w", "2026-10-11", 3), row("w", "2026-10-12", 3 / 7)],
    })
    const days = dailyCompliance(snap, now)
    expect(days[11].progress).toBe(1) // dom 11: 3 de 3 esperados
    expect(days[13].progress).toBeCloseTo(0.5)
  })

  test("mensual pesa un cuarto", () => {
    const snap = snapshot({
      habits: [habit({ id: "d" }), habit({ id: "m", period: "month" })],
      habitLog: [row("d", "2026-10-13", 3)],
    })
    expect(dailyCompliance(snap, now)[13].progress).toBeCloseTo(1 / 1.25)
  })

  test("sin hábitos diarios: 14 días en cero", () => {
    expect(dailyCompliance(snapshot(), now)).toEqual(
      Array.from({ length: 14 }, () => ({ met: 0, total: 0, progress: 0 })),
    )
  })

  test("leer notas es un hábito: sus filas salen de read_log, entra en la barra y la racha exige la meta", () => {
    const at = (d: number) => new Date(2026, 9, d, 10).toISOString()
    const snap = snapshot({
      habits: [habit({ id: "r", tracks: "reads", target: 2 })],
      // 11: 2 (cumple) · 12: 2 (cumple) · 13 (hoy): 1 (parcial, no corta)
      reads: [at(11), at(11), at(12), at(12), at(13)].map((t, i) => read(`n${i}`, t)),
    })
    expect(
      dailyCompliance(snap, now)
        .slice(-3)
        .map((d) => d.progress),
    ).toEqual([1, 1, 0.5])
    expect(readGoal(snap, now)).toMatchObject({ target: 2, streak: 2 })
  })

  test("sin hábito de lectura, readGoal es null (onboarding)", () => {
    expect(readGoal(snapshot(), now)).toBeNull()
  })
})
