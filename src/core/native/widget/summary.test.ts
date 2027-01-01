import { describe, expect, it } from "vitest"
import { dailyCompliance } from "@/core/store/derive"
import type { Habit, Notebook } from "@/core/types/database"
import type { NoteRef, Snapshot } from "@/core/store/types"
import { buildWidgetSummary } from "./summary"

const NOW = new Date(2026, 11, 22, 10, 0, 0) // 2026-12-22 local

function makeHabit(overrides: Partial<Habit> & { id: string; name: string }): Habit {
  return {
    user_id: "u1",
    icon: null,
    kind: "good",
    metric: "count",
    target: 1,
    period: "day",
    days: null,
    tracks: null,
    deleted_at: null,
    created_at: "2026-12-01T00:00:00.000Z",
    ...overrides,
  }
}

function makeNotebook(overrides: Partial<Notebook> & { id: string; name: string }): Notebook {
  return {
    user_id: "u1",
    icon: null,
    status: "active",
    started_at: null,
    finished_at: null,
    source: null,
    area: null,
    imported: false,
    deleted_at: null,
    created_at: "2026-12-01T00:00:00.000Z",
    ...overrides,
  }
}

function makeNote(overrides: Partial<NoteRef> & { id: string; notebook_id: string }): NoteRef {
  return {
    title: overrides.id,
    position: 0,
    kind: "note",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    ...overrides,
  }
}

const emptySnap = (overrides: Partial<Snapshot> = {}): Snapshot => ({
  notebooks: [],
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
  ...overrides,
})

describe("buildWidgetSummary", () => {
  it("devuelve estado vacío cuando no hay hábitos", () => {
    const summary = buildWidgetSummary(emptySnap(), NOW)
    expect(summary).toEqual({
      day: "2026-12-22",
      updatedAt: NOW.toISOString(),
      habits: {
        met: 0,
        total: 0,
        items: [],
      },
      stats: {
        days: Array.from({ length: 14 }, () => ({
          met: 0,
          total: 0,
          progress: 0,
          full: false,
        })),
        fullDays: 0,
        totalDays: 14,
        avgPct: 0,
        todayPct: 0,
        todayMet: 0,
        todayTotal: 0,
      },
      review: {
        today: 0,
        goal: null,
        streak: 0,
        met: false,
        pct: 0,
      },
      notebooks: [],
    })
  })

  it("arma el resumen normal con pendientes primero y valores cortos", () => {
    const snap = emptySnap({
      habits: [
        makeHabit({
          id: "h1",
          name: "Meditar",
          metric: "check",
          target: 1,
          created_at: "2026-12-01T01:00:00.000Z",
        }),
        makeHabit({
          id: "h2",
          name: "Agua",
          icon: "lucide:GlassWater",
          metric: "count",
          target: 8,
          created_at: "2026-12-01T02:00:00.000Z",
        }),
        makeHabit({
          id: "h3",
          name: "Leer",
          metric: "time",
          target: 1800, // 30 min
          created_at: "2026-12-01T03:00:00.000Z",
        }),
        makeHabit({
          id: "h4",
          name: "Sin azúcar",
          kind: "bad",
          metric: "count",
          target: 0,
          created_at: "2026-12-01T04:00:00.000Z",
        }),
        makeHabit({
          id: "h5",
          name: "Redes",
          kind: "bad",
          metric: "count",
          target: 1,
          created_at: "2026-12-01T05:00:00.000Z",
        }),
        makeHabit({
          id: "h6",
          name: "Caminar",
          metric: "check",
          target: 1,
          created_at: "2026-12-01T06:00:00.000Z",
        }),
      ],
      habitLog: [
        { habit_id: "h1", day: "2026-12-22", amount: 1, target: 1 },
        { habit_id: "h2", day: "2026-12-22", amount: 5, target: 8 },
        { habit_id: "h3", day: "2026-12-22", amount: 900, target: 1800 }, // 15 min
        { habit_id: "h5", day: "2026-12-22", amount: 3, target: 1 },
      ],
    })

    const summary = buildWidgetSummary(snap, NOW)
    const today = dailyCompliance(snap, NOW).at(-1)!

    expect(summary.day).toBe("2026-12-22")
    expect(summary.habits.met).toBe(today.met)
    expect(summary.habits.total).toBe(today.total)
    expect(summary.habits.met).toBe(2) // Meditar + Sin azúcar
    expect(summary.habits.total).toBe(6)

    // Pendientes (y pasados) primero, luego cumplidos/limpios, preservando created_at.
    expect(summary.habits.items.map((i) => i.id)).toEqual(["h2", "h3", "h5", "h6", "h1", "h4"])

    const byId = Object.fromEntries(summary.habits.items.map((i) => [i.id, i]))
    expect(byId.h2).toMatchObject({
      total: 5,
      target: 8,
      pct: 63,
      status: "pending",
      valueText: "5/8",
      compactValueText: "5/8",
    })
    expect(byId.h3).toMatchObject({
      total: 15,
      target: 30,
      pct: 50,
      status: "pending",
      valueText: "15/30 min",
      compactValueText: "15/30",
    })
    expect(byId.h5).toMatchObject({
      total: 3,
      target: 1,
      pct: 0,
      status: "over",
      valueText: "+2",
      compactValueText: "+2",
    })
    expect(byId.h6).toMatchObject({
      total: 0,
      target: 1,
      pct: 0,
      status: "pending",
      valueText: "hoy",
      compactValueText: "hoy",
    })
    expect(byId.h1).toMatchObject({
      total: 1,
      target: 1,
      pct: 100,
      status: "done",
      valueText: "",
      compactValueText: "",
    })
    expect(byId.h4).toMatchObject({
      total: 0,
      target: 0,
      pct: 100,
      status: "clean",
      valueText: "limpio",
      compactValueText: "limpio",
    })
  })

  it("maneja hábitos sin filas en habitLog y valores compactos mayores a 7 caracteres", () => {
    const snap = emptySnap({
      habits: [
        makeHabit({
          id: "h1",
          name: "Pasos",
          metric: "count",
          target: 10000,
        }),
      ],
    })

    const summary = buildWidgetSummary(snap, NOW)
    expect(summary.habits.met).toBe(0)
    expect(summary.habits.total).toBe(1)
    expect(summary.habits.items[0]).toMatchObject({
      total: 0,
      target: 10000,
      pct: 0,
      status: "pending",
      valueText: "0/10000",
      compactValueText: "0/10000", // 7 chars exactos
    })

    const snapLong = emptySnap({
      habits: [
        makeHabit({
          id: "h1",
          name: "Pasos",
          metric: "count",
          target: 10000,
        }),
      ],
      habitLog: [{ habit_id: "h1", day: "2026-12-22", amount: 5000, target: 10000 }],
    })
    const longSummary = buildWidgetSummary(snapLong, NOW)
    expect(longSummary.habits.items[0]).toMatchObject({
      pct: 50,
      compactValueText: "50%", // "5000/10000" tiene 10 chars > 7
    })
  })

  it("incluye semanales y mensuales en items pero NO los cuenta en met/total", () => {
    const snap = emptySnap({
      habits: [
        makeHabit({
          id: "d1",
          name: "Agua",
          period: "day",
          target: 1,
          created_at: "2026-12-01T01:00:00.000Z",
        }),
        makeHabit({
          id: "w1",
          name: "Gimnasio",
          period: "week",
          target: 3,
          created_at: "2026-12-01T02:00:00.000Z",
        }),
        makeHabit({
          id: "m1",
          name: "Llamar a mamá",
          period: "month",
          target: 2,
          created_at: "2026-12-01T03:00:00.000Z",
        }),
      ],
      habitLog: [
        { habit_id: "d1", day: "2026-12-22", amount: 1, target: 1 },
        { habit_id: "w1", day: "2026-12-22", amount: 1, target: 3 },
        { habit_id: "m1", day: "2026-12-10", amount: 1, target: 2 },
      ],
    })

    const summary = buildWidgetSummary(snap, NOW)
    const today = dailyCompliance(snap, NOW).at(-1)!

    expect(summary.habits.met).toBe(today.met)
    expect(summary.habits.total).toBe(today.total)
    expect(summary.habits.met).toBe(1)
    expect(summary.habits.total).toBe(1)
    expect(summary.habits.items.map((i) => i.id)).toEqual(["w1", "m1", "d1"])
    expect(summary.habits.items[0].valueText).toBe("1/3 sem")
    expect(summary.habits.items[1].valueText).toBe("1/2 mes")
    expect(summary.habits.items[0].compactValueText).toBe("1/3")
    expect(summary.habits.items[1].compactValueText).toBe("1/2")
  })

  it("actualiza day, met/total e items al cambiar de día", () => {
    const snap = emptySnap({
      habits: [makeHabit({ id: "h1", name: "Meditar", metric: "check", target: 1 })],
      habitLog: [{ habit_id: "h1", day: "2026-12-22", amount: 1, target: 1 }],
    })

    const todaySummary = buildWidgetSummary(snap, NOW)
    expect(todaySummary.day).toBe("2026-12-22")
    expect(todaySummary.habits.met).toBe(1)
    expect(todaySummary.habits.items[0].status).toBe("done")

    const tomorrow = new Date(2026, 11, 23, 0, 5, 0)
    const tomorrowSummary = buildWidgetSummary(snap, tomorrow)
    expect(tomorrowSummary.day).toBe("2026-12-23")
    expect(tomorrowSummary.habits.met).toBe(0)
    expect(tomorrowSummary.habits.total).toBe(1)
    expect(tomorrowSummary.habits.items[0].status).toBe("pending")
    expect(tomorrowSummary.habits.items[0].valueText).toBe("hoy")
  })

  it("incluye el hábito tracks = 'reads' y coincide con dailyCompliance", () => {
    const snap = emptySnap({
      habits: [
        makeHabit({ id: "r1", name: "Leer notas", tracks: "reads", metric: "count", target: 3 }),
      ],
      reads: [
        { note_id: "n1", read_at: new Date(2026, 11, 22, 8, 0).toISOString(), grade: null },
        { note_id: "n2", read_at: new Date(2026, 11, 22, 9, 0).toISOString(), grade: null },
      ],
    })

    const summary = buildWidgetSummary(snap, NOW)
    const today = dailyCompliance(snap, NOW).at(-1)!
    expect(summary.habits.met).toBe(today.met)
    expect(summary.habits.total).toBe(today.total)
    expect(summary.habits.items[0]).toMatchObject({
      id: "r1",
      total: 2,
      target: 3,
      valueText: "2/3",
    })
  })

  it("arma stats de 14 días coherente con dailyCompliance y el header de Hoy", () => {
    const snap = emptySnap({
      habits: [
        makeHabit({
          id: "h1",
          name: "Meditar",
          metric: "check",
          target: 1,
          created_at: "2026-12-01T01:00:00.000Z",
        }),
        makeHabit({
          id: "h2",
          name: "Agua",
          metric: "count",
          target: 4,
          created_at: "2026-12-01T02:00:00.000Z",
        }),
      ],
      habitLog: [
        // 2026-12-20: completo (2/2)
        { habit_id: "h1", day: "2026-12-20", amount: 1, target: 1 },
        { habit_id: "h2", day: "2026-12-20", amount: 4, target: 4 },
        // 2026-12-21: completo (2/2)
        { habit_id: "h1", day: "2026-12-21", amount: 1, target: 1 },
        { habit_id: "h2", day: "2026-12-21", amount: 4, target: 4 },
        // 2026-12-22 (hoy): parcial (1/2)
        { habit_id: "h1", day: "2026-12-22", amount: 1, target: 1 },
        { habit_id: "h2", day: "2026-12-22", amount: 2, target: 4 },
      ],
    })

    const summary = buildWidgetSummary(snap, NOW)
    const compliance = dailyCompliance(snap, NOW)
    const today = compliance.at(-1)!
    const expectedFullDays = compliance.filter((d) => d.total > 0 && d.met === d.total).length
    const expectedAvgPct = Math.round(
      (compliance.reduce((a, x) => a + x.progress, 0) / compliance.length) * 100,
    )

    expect(summary.stats.days).toHaveLength(14)
    expect(summary.stats.days).toEqual(
      compliance.map((d) => ({
        met: d.met,
        total: d.total,
        progress: d.progress,
        full: d.total > 0 && d.met === d.total,
      })),
    )
    expect(summary.stats.fullDays).toBe(expectedFullDays)
    expect(summary.stats.fullDays).toBe(2)
    expect(summary.stats.totalDays).toBe(14)
    expect(summary.stats.avgPct).toBe(expectedAvgPct)
    expect(summary.stats.todayPct).toBe(Math.round(today.progress * 100))
    expect(summary.stats.todayMet).toBe(today.met)
    expect(summary.stats.todayTotal).toBe(today.total)
    expect(summary.stats.todayMet).toBe(1)
    expect(summary.stats.todayTotal).toBe(2)
    expect(summary.stats.days.at(-1)?.full).toBe(false)
    expect(summary.stats.days.at(-2)?.full).toBe(true)
  })

  describe("review", () => {
    it("calcula repaso pendiente con meta de lectura", () => {
      const snap = emptySnap({
        habits: [
          makeHabit({
            id: "r1",
            name: "Leer notas",
            tracks: "reads",
            metric: "count",
            target: 3,
            created_at: "2026-12-20T00:00:00.000Z",
          }),
        ],
        reads: [
          { note_id: "n1", read_at: new Date(2026, 11, 20, 9, 0).toISOString(), grade: null },
          { note_id: "n2", read_at: new Date(2026, 11, 20, 10, 0).toISOString(), grade: null },
          { note_id: "n3", read_at: new Date(2026, 11, 20, 11, 0).toISOString(), grade: null },
          { note_id: "n1", read_at: new Date(2026, 11, 21, 9, 0).toISOString(), grade: null },
          { note_id: "n2", read_at: new Date(2026, 11, 21, 10, 0).toISOString(), grade: null },
          { note_id: "n3", read_at: new Date(2026, 11, 21, 11, 0).toISOString(), grade: null },
          { note_id: "n1", read_at: new Date(2026, 11, 22, 8, 0).toISOString(), grade: null },
          { note_id: "n2", read_at: new Date(2026, 11, 22, 9, 0).toISOString(), grade: null },
        ],
      })

      const summary = buildWidgetSummary(snap, NOW)
      expect(summary.review).toEqual({
        today: 2,
        goal: 3,
        streak: 2,
        met: false,
        pct: 67,
      })
    })

    it("marca meta cumplida y topa pct en 100%", () => {
      const snap = emptySnap({
        habits: [
          makeHabit({
            id: "r1",
            name: "Leer notas",
            tracks: "reads",
            metric: "count",
            target: 2,
            created_at: "2026-12-21T00:00:00.000Z",
          }),
        ],
        reads: [
          { note_id: "n1", read_at: new Date(2026, 11, 21, 9, 0).toISOString(), grade: null },
          { note_id: "n2", read_at: new Date(2026, 11, 21, 10, 0).toISOString(), grade: null },
          { note_id: "n1", read_at: new Date(2026, 11, 22, 8, 0).toISOString(), grade: null },
          { note_id: "n2", read_at: new Date(2026, 11, 22, 9, 0).toISOString(), grade: null },
          { note_id: "n3", read_at: new Date(2026, 11, 22, 10, 0).toISOString(), grade: null },
        ],
      })

      const summary = buildWidgetSummary(snap, NOW)
      expect(summary.review).toEqual({
        today: 3,
        goal: 2,
        streak: 2,
        met: true,
        pct: 100,
      })
    })

    it("sin meta de lectura informa today y deja goal en null, streak en 0, met en false y pct en 0", () => {
      const snap = emptySnap({
        reads: [
          { note_id: "n1", read_at: new Date(2026, 11, 22, 8, 0).toISOString(), grade: null },
          { note_id: "n2", read_at: new Date(2026, 11, 22, 9, 0).toISOString(), grade: null },
          { note_id: "n3", read_at: new Date(2026, 11, 21, 9, 0).toISOString(), grade: null },
        ],
      })

      const summary = buildWidgetSummary(snap, NOW)
      expect(summary.review).toEqual({
        today: 2,
        goal: null,
        streak: 0,
        met: false,
        pct: 0,
      })
    })
  })

  it("lista solo notebooks active ordenados por last_read desc con sin leer al final", () => {
    const snap = emptySnap({
      notebooks: [
        makeNotebook({
          id: "n-paused",
          name: "Pausado",
          status: "paused",
          created_at: "2026-12-10T00:00:00.000Z",
        }),
        makeNotebook({
          id: "n-done",
          name: "Terminado",
          status: "done",
          created_at: "2026-12-11T00:00:00.000Z",
        }),
        makeNotebook({
          id: "n-unread-old",
          name: "Sin leer viejo",
          created_at: "2026-12-01T00:00:00.000Z",
        }),
        makeNotebook({
          id: "n-unread-new",
          name: "Sin leer nuevo",
          created_at: "2026-12-05T00:00:00.000Z",
        }),
        makeNotebook({
          id: "n-old-read",
          name: "Leído antes",
          icon: "lucide:Database",
          created_at: "2026-12-02T00:00:00.000Z",
        }),
        makeNotebook({
          id: "n-recent-read",
          name: "Leído recién",
          icon: "lucide:Sigma",
          created_at: "2026-12-03T00:00:00.000Z",
        }),
      ],
      notes: [
        makeNote({ id: "a1", notebook_id: "n-recent-read" }),
        makeNote({ id: "a2", notebook_id: "n-recent-read", position: 1 }),
        makeNote({ id: "b1", notebook_id: "n-old-read" }),
        makeNote({ id: "p1", notebook_id: "n-paused" }),
        makeNote({ id: "d1", notebook_id: "n-done" }),
      ],
      reads: [
        // n-recent-read: a1 leída 2 veces, a2 leída 1 vez → rounds = min(2, 1) = 1
        { note_id: "a1", read_at: "2026-12-20T10:00:00.000Z", grade: null },
        { note_id: "a1", read_at: "2026-12-22T09:00:00.000Z", grade: null },
        { note_id: "a2", read_at: "2026-12-21T10:00:00.000Z", grade: null },
        // n-old-read: b1 leída 3 veces → rounds = 3
        { note_id: "b1", read_at: "2026-12-10T10:00:00.000Z", grade: null },
        { note_id: "b1", read_at: "2026-12-11T10:00:00.000Z", grade: null },
        { note_id: "b1", read_at: "2026-12-12T10:00:00.000Z", grade: null },
        // paused/done no deben entrar aunque tengan lecturas más recientes
        { note_id: "p1", read_at: "2026-12-22T12:00:00.000Z", grade: null },
        { note_id: "d1", read_at: "2026-12-22T13:00:00.000Z", grade: null },
      ],
    })

    const summary = buildWidgetSummary(snap, NOW)
    expect(summary.notebooks).toEqual([
      { id: "n-recent-read", name: "Leído recién", icon: "lucide:Sigma", rounds: 1 },
      { id: "n-old-read", name: "Leído antes", icon: "lucide:Database", rounds: 3 },
      { id: "n-unread-new", name: "Sin leer nuevo", icon: null, rounds: 0 },
      { id: "n-unread-old", name: "Sin leer viejo", icon: null, rounds: 0 },
    ])
    for (const nb of summary.notebooks) {
      expect(nb).not.toHaveProperty("last_read")
    }
  })

  it("limita notebooks a 6 items", () => {
    const snap = emptySnap({
      notebooks: Array.from({ length: 8 }, (_, i) =>
        makeNotebook({
          id: `nb-${i}`,
          name: `Notebook ${i}`,
          created_at: `2026-12-0${i + 1}T00:00:00.000Z`,
        }),
      ),
    })

    const summary = buildWidgetSummary(snap, NOW)
    expect(summary.notebooks).toHaveLength(6)
    expect(summary.notebooks.map((nb) => nb.id)).toEqual([
      "nb-7",
      "nb-6",
      "nb-5",
      "nb-4",
      "nb-3",
      "nb-2",
    ])
  })
})
