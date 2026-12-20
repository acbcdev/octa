import { deriveHabit, habitHistory, periodKey } from "@/core/store/derive"
import type { HabitLogRow } from "@/core/store/types"
import { cellColor, dotColor } from "@/habits/habits"
import { dayKey } from "@/core/lib/day"
import type { Habit } from "@/core/types/database"

// Jueves 20 de agosto de 2026, mediodía. La semana en curso va del lun 17 al dom 23; la anterior,
// del lun 10 al dom 16. Todo el archivo se apoya en esas fechas: `now` es fijo, nada de Date.now().
const NOW = new Date(2026, 7, 20, 12)

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: "h1",
    user_id: "u1",
    name: "Gym",
    icon: null,
    kind: "good",
    metric: "count",
    target: 1,
    period: "day",
    days: null,
    tracks: null,
    deleted_at: null,
    created_at: "2026-01-01T12:00:00Z",
    ...over,
  }
}

const row = (day: string, amount: number, target: number): HabitLogRow => ({
  habit_id: "h1",
  day,
  amount,
  target,
})

test("periodKey: día tal cual, semana = lunes, mes = YYYY-MM", () => {
  expect(periodKey(NOW, "day")).toBe("2026-08-20")
  expect(periodKey(NOW, "week")).toBe("2026-08-17")
  expect(periodKey(NOW, "month")).toBe("2026-08")
  // Domingo cae en la semana que arranca el lunes anterior, no en la siguiente.
  expect(periodKey(new Date(2026, 7, 23, 23), "week")).toBe("2026-08-17")
})

test("good 3/semana a mitad de semana: todavía no cumple, pero no corta la racha", () => {
  const h = habit({ target: 3, period: "week" })
  const rows = [
    row("2026-08-17", 1, 3), // esta semana: 2 de 3
    row("2026-08-18", 1, 3),
    row("2026-08-10", 1, 3), // semana pasada: 3 de 3
    row("2026-08-11", 1, 3),
    row("2026-08-12", 1, 3),
    row("2026-08-03", 3, 3), // la anterior: una sola fila de 3
  ]

  const s = deriveHabit(h, rows, NOW)
  expect(s.total).toBe(2)
  expect(s.met).toBe(false)
  // El período actual sin cumplir no corta (misma regla que readStats).
  expect(s.streak).toBe(2)
})

test("good que llega al target cumple y el período actual entra en la racha", () => {
  const h = habit({ target: 3, period: "week" })
  const rows = [
    row("2026-08-17", 1, 3),
    row("2026-08-18", 1, 3),
    row("2026-08-19", 1, 3),
    row("2026-08-10", 3, 3),
  ]

  const s = deriveHabit(h, rows, NOW)
  expect(s.total).toBe(3)
  expect(s.met).toBe(true)
  expect(s.streak).toBe(2)
})

test("bad con techo 0 y sin filas cumple: un período sin registros es un período limpio", () => {
  const h = habit({ kind: "bad", target: 0, created_at: "2026-08-16T12:00:00Z" })

  const s = deriveHabit(h, [], NOW)
  expect(s.total).toBe(0)
  expect(s.met).toBe(true)
  // 16, 17, 18, 19 y 20 — la racha no puede empezar antes de que el hábito exista.
  expect(s.streak).toBe(5)
})

test("bad con una recaída hoy corta la racha", () => {
  const h = habit({ kind: "bad", target: 0, created_at: "2026-08-16T12:00:00Z" })

  const s = deriveHabit(h, [row("2026-08-20", 1, 0)], NOW)
  expect(s.total).toBe(1)
  expect(s.met).toBe(false)
  expect(s.streak).toBe(0)
})

test("una recaída del período anterior no borra los períodos limpios previos", () => {
  const h = habit({ kind: "bad", target: 0, created_at: "2026-08-15T12:00:00Z" })
  const rows = [row("2026-08-19", 2, 0)]

  // Hoy está limpio, pero la racha arranca de cero: el 19 la cortó.
  expect(deriveHabit(h, rows, NOW).streak).toBe(1)
  // Y los días previos al 19 siguen contando como limpios — 15, 16, 17 y 18.
  expect(deriveHabit(h, rows, new Date(2026, 7, 18, 12)).streak).toBe(4)
})

test("time suma los segundos de cada día, no cuenta filas", () => {
  const h = habit({ metric: "time", target: 150 * 60, period: "week" })
  const rows = [row("2026-08-17", 30 * 60, 150 * 60), row("2026-08-18", 45 * 60, 150 * 60)]

  expect(deriveHabit(h, rows, NOW).total).toBe(75 * 60)
})

test("subir la meta no reescribe las rachas viejas: cada fila lleva su target (ADR 0009)", () => {
  // 16 días seguidos de exactamente 10 minutos (5 al 20 de agosto), todos con target 10 congelado.
  const rows = Array.from({ length: 16 }, (_, i) =>
    row(`2026-08-${String(5 + i).padStart(2, "0")}`, 10 * 60, 10 * 60),
  )
  const base = {
    metric: "time" as const,
    period: "day" as const,
    created_at: "2026-08-01T12:00:00Z",
  }

  const antes = deriveHabit(habit({ ...base, target: 10 * 60 }), rows, NOW)
  expect(antes.met).toBe(true)
  expect(antes.streak).toBe(16)

  // Meta a 20: el período ACTUAL se re-puntúa contra la meta viva (10 < 20 → no cumple)...
  const despues = deriveHabit(habit({ ...base, target: 20 * 60 }), rows, NOW)
  expect(despues.met).toBe(false)
  // ...pero los 15 días cerrados siguen cumplidos contra el target de sus filas.
  expect(despues.streak).toBe(15)
})

test("habits.days es recordatorio: el mismo log da idéntico resultado con y sin días", () => {
  const rows = [row("2026-08-17", 1, 3), row("2026-08-18", 1, 3), row("2026-08-10", 3, 3)]
  const base = { target: 3, period: "week" as const }

  const sin = deriveHabit(habit({ ...base, days: null }), rows, NOW)
  const con = deriveHabit(habit({ ...base, days: [1, 3, 5] }), rows, NOW)
  expect(con).toEqual(sin)
})

test("la serie diaria son 7 celdas, de hace 6 días a hoy, con amount y target de cada fila", () => {
  const h = habit({ metric: "time", target: 25 * 60 })
  const rows = [
    row("2026-08-20", 10 * 60, 25 * 60),
    row("2026-08-14", 40 * 60, 15 * 60),
    row("2026-07-30", 99 * 60, 25 * 60),
  ]

  const { days, today } = deriveHabit(h, rows, NOW)
  expect(days).toHaveLength(7)
  expect(days[6]).toEqual({ amount: 10 * 60, target: 25 * 60 })
  expect(days[0]).toEqual({ amount: 40 * 60, target: 15 * 60 }) // el target viejo, no el vivo
  // Un día sin fila no tiene target congelado: cae en el actual del hábito.
  expect(days[1]).toEqual({ amount: 0, target: 25 * 60 })
  // `today` es el amount del DÍA, no el total del período: el toggle y el cronómetro escriben hoy.
  expect(today).toBe(10 * 60)
})

test("la serie semanal son 5 celdas con el total y target congelado de cada semana (ADR 0013)", () => {
  const h = habit({ target: 3, period: "week", created_at: "2026-06-01T12:00:00Z" })
  const rows = [
    row("2026-08-17", 1, 3), // semana actual: 1 de 3
    row("2026-08-10", 2, 3), // semana pasada: 2, target viejo 5 (congelado en la fila)
    row("2026-08-12", 1, 5),
  ]

  const { days } = deriveHabit(h, rows, NOW)
  expect(days).toHaveLength(5)
  expect(days[4]).toEqual({ amount: 1, target: 3 }) // actual, contra la meta viva
  expect(days[3]).toEqual({ amount: 3, target: 5 }) // cerrada, contra el congelado
  expect(days[0]).toEqual({ amount: 0, target: 3 }) // sin filas: 0 con el target vivo
})

test("la serie mensual son 4 celdas", () => {
  const h = habit({ target: 3, period: "month", created_at: "2025-01-01T12:00:00Z" })
  expect(deriveHabit(h, [], NOW).days).toHaveLength(4)
})

test("las filas de otros hábitos no entran en el cálculo", () => {
  const rows = [row("2026-08-20", 1, 1), { ...row("2026-08-20", 5, 1), habit_id: "otro" }]

  expect(deriveHabit(habit(), rows, NOW).total).toBe(1)
})

// ── Cross-midnight (Día de atribución, spec habit-timer-attribution) ────────────
// El Cronómetro acredita TODO el elapsed a startedDay (habit-timer.ts): la derivación sólo
// tiene que responder bien a "la fila cayó en el día de inicio, no en el de la pausa".

test("timer 23:59→00:19: la fila del día de inicio llena ayer y deja hoy en 0", () => {
  const h = habit({ metric: "time", target: 20 * 60 })
  // Arrancó el 19 a las 23:59, pausó el 20 a las 00:19: los 20 min son del 19.
  const rows = [row("2026-08-19", 20 * 60, 20 * 60)]
  const now = new Date(2026, 7, 20, 0, 19)

  const s = deriveHabit(h, rows, now)
  expect(s.today).toBe(0)
  expect(s.total).toBe(0)
  // El 19 quedó cumplido: la racha de ayer sigue viva (el 20 aún en curso no corta).
  expect(s.streak).toBe(1)
  expect(s.days[5]).toEqual({ amount: 20 * 60, target: 20 * 60 }) // ayer = 19
})

test("timer domingo→lunes: todo queda en la semana del domingo, nada se filtra a la nueva", () => {
  // OJO: acá la semana arranca el LUNES (derive.monday), así que dom 23:59 → lun 00:19 cruza
  // de semana. La regla del Día de atribución manda igual: todo el elapsed va a la fila del
  // domingo — la semana del domingo lo suma completo, la del lunes no ve nada del timer.
  const h = habit({ metric: "time", target: 150 * 60, period: "week" })
  const rows = [row("2026-08-23", 20 * 60, 150 * 60)] // domingo 23, semana del lun 17
  const now = new Date(2026, 7, 24, 0, 19) // lunes 00:19

  const s = deriveHabit(h, rows, now)
  // La semana NUEVA (lunes) empieza en 0: el timer no la toca…
  expect(s.total).toBe(0)
  expect(s.days[4]).toEqual({ amount: 0, target: 150 * 60 })
  // …y la semana CERRADA del domingo se lleva los 20 min completos (sin partir a medianoche).
  expect(s.days[3]).toEqual({ amount: 20 * 60, target: 150 * 60 })
})

test("timer dentro de la misma semana: el total semanal incluye el día de inicio y el de hoy", () => {
  // Caso dom→lun con semanas lunes-primero es un split; el caso same-week real es p.ej.
  // mié 23:59 → jue 00:19: ambos días en la misma semana, el total no se parte.
  const h = habit({ metric: "time", target: 150 * 60, period: "week" })
  const rows = [row("2026-08-19", 20 * 60, 150 * 60), row("2026-08-20", 30 * 60, 150 * 60)]
  const now = new Date(2026, 7, 20, 0, 19)

  expect(deriveHabit(h, rows, now).total).toBe(50 * 60)
})

// Dot monocromo proporcional (ADR 0023): foreground a pct sobre --track; bad invierte; cero = track.
describe("dotColor", () => {
  test("good a mitad = 50% foreground sobre track", () => {
    expect(dotColor("good", 50)).toBe("color-mix(in oklab, var(--foreground) 50%, var(--track))")
  })
  test("good en cero = --track pelado", () => {
    expect(dotColor("good", 0)).toBe("var(--track)")
  })
  test("bad invierte: limpio = foreground pleno, techo = track", () => {
    expect(dotColor("bad", 0)).toBe("color-mix(in oklab, var(--foreground) 100%, var(--track))")
    expect(dotColor("bad", 25)).toBe("color-mix(in oklab, var(--foreground) 75%, var(--track))")
    expect(dotColor("bad", 100)).toBe("var(--track)")
  })
})

describe("cellColor", () => {
  const cell = (amount: number, target = 2) =>
    ({ amount, target }) as Parameters<typeof cellColor>[1]
  test("hoy sin registro = --track aunque un bad en 0 sea limpio", () => {
    expect(cellColor("bad", cell(0), true)).toBe("var(--track)")
  })
  test("día pasado de un bad en 0 = limpio, tinta plena", () => {
    expect(cellColor("bad", cell(0), false)).toBe(
      "color-mix(in oklab, var(--foreground) 100%, var(--track))",
    )
  })
  test("hoy con registro sigue la mezcla proporcional", () => {
    expect(cellColor("good", cell(1), true)).toBe(
      "color-mix(in oklab, var(--foreground) 50%, var(--track))",
    )
  })
})

// Historia de hábito (spec habits-dialog-github): 53 semanas que terminan hoy, en el período del
// hábito. NOW = jue 20 ago → la semana en curso arranca el lun 17; 52 semanas antes, lun 18 ago 2025.
describe("habitHistory", () => {
  const key = (d: Date) => dayKey(d)

  test("diario: un día por celda desde el lunes de hace 52 semanas hasta hoy", () => {
    const cells = habitHistory(habit(), [], NOW)
    expect(cells).toHaveLength(52 * 7 + 4)
    expect(key(cells[0].start)).toBe("2025-08-18")
    expect(key(cells.at(-1)!.start)).toBe("2026-08-20")
  })

  test("semanal: 53 semanas, empezando en lunes", () => {
    const cells = habitHistory(habit({ period: "week" }), [], NOW)
    expect(cells).toHaveLength(53)
    expect(key(cells[0].start)).toBe("2025-08-18")
    expect(key(cells.at(-1)!.start)).toBe("2026-08-17")
  })

  test("mensual: los meses que toca el rango, incluido el parcial del borde", () => {
    const cells = habitHistory(habit({ period: "month" }), [], NOW)
    expect(cells.map((c) => key(c.start))).toEqual([
      "2025-08-01",
      "2025-09-01",
      "2025-10-01",
      "2025-11-01",
      "2025-12-01",
      "2026-01-01",
      "2026-02-01",
      "2026-03-01",
      "2026-04-01",
      "2026-05-01",
      "2026-06-01",
      "2026-07-01",
      "2026-08-01",
    ])
  })

  test("celda cerrada contra el target congelado, la actual contra la meta viva (ADR 0009)", () => {
    const h = habit({ period: "week", target: 5 })
    const rows = [row("2026-08-11", 2, 3), row("2026-08-12", 1, 3), row("2026-08-18", 4, 3)]
    const cells = habitHistory(h, rows, NOW)
    expect(cells.at(-2)).toMatchObject({ amount: 3, target: 3 })
    expect(cells.at(-1)).toMatchObject({ amount: 4, target: 5 })
  })

  test("los períodos anteriores a created_at se marcan como before", () => {
    const h = habit({ period: "week", created_at: "2026-08-12T12:00:00" })
    const cells = habitHistory(h, [], NOW)
    expect(cells.at(-3)!.before).toBe(true)
    expect(cells.at(-2)!.before).toBe(false)
    expect(cells.at(-1)!.before).toBe(false)
  })
})
