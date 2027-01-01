import { dayKey } from "@/core/lib/day-key"
import { EMPTY_SNAPSHOT } from "@/core/store/types"
import { installClock, type Clock } from "@/testing/clock"
import { seeded } from "@/testing/random"
import { SCENARIOS, type ScenarioName } from "@/testing/scenarios"
import { cleanUrl, DEFAULTS, parseOptions, sessionLink, startSession } from "@/testing/session"
import { check } from "@/testing/simulate"

const options = (link: string) => parseOptions(new URL(link, "http://x").searchParams)

describe("reloj", () => {
  let clock: Clock
  beforeEach(() => {
    clock = installClock(new Date(2026, 2, 2, 9).getTime())
  })
  afterEach(() => clock.uninstall())

  test("está detenido hasta que se lo mueve", async () => {
    const before = Date.now()
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(Date.now()).toBe(before)
    clock.advance("25m")
    expect(Date.now() - before).toBe(25 * 60_000)
    expect(dayKey(new Date())).toBe("2026-03-02")
    clock.advance("1d")
    expect(dayKey(new Date())).toBe("2026-03-03")
    expect(new Date()).toBeInstanceOf(Date)
    expect(new Date(0).getTime()).toBe(0)
  })

  test("avanzar dispara una vez, en orden, los timers que vencen", () => {
    const calls: string[] = []
    setTimeout(() => calls.push("2h"), 7_200_000)
    setTimeout(() => calls.push("1h"), 3_600_000)
    setTimeout(() => calls.push("4h"), 14_400_000)
    const cancelled = setTimeout(() => calls.push("cancelado"), 60_000)
    clearTimeout(cancelled)
    const every = setInterval(() => calls.push("cada minuto"), 60_000)
    clock.advance("3h")
    expect(calls).toEqual(["cada minuto", "1h", "2h"])
    clock.advance("59s")
    expect(calls).toHaveLength(3)
    clock.advance("1s")
    expect(calls.at(-1)).toBe("cada minuto")
    clearInterval(every)
    clock.advance("1h")
    expect(calls.at(-1)).toBe("4h")
  })

  test("rechaza duraciones y fechas mal escritas", () => {
    expect(() => clock.advance("mañana")).toThrow("Duración inválida")
    expect(() => clock.set("ayer")).toThrow("Fecha inválida")
  })
})

test("la misma semilla da la misma secuencia, también retomada a mitad", () => {
  const a = seeded(7)
  const first = [a.next(), a.next()]
  const resumed = seeded(a.state())
  const b = seeded(7)
  expect([b.next(), b.next()]).toEqual(first)
  expect(resumed.next()).toBe(b.next())
  expect(seeded(8).next()).not.toBe(first[0])
})

describe("sesión", () => {
  test("el enlace y la corrida sin pantalla llegan al mismo estado", async () => {
    const wanted = { ...DEFAULTS, seed: 7, days: 10 }
    const headless = await startSession(wanted)
    headless.stop()
    const linked = await startSession(options(sessionLink(wanted))!)
    linked.stop()
    expect(linked.save()).toEqual(headless.save())
    const other = await startSession({ ...wanted, seed: 8 })
    other.stop()
    expect(other.save().storage).not.toEqual(headless.save().storage)
  })

  test("retomar una sesión guardada conserva hora, azar y datos", async () => {
    const session = await startSession(DEFAULTS)
    session.clock.advance("3h")
    await session.store.save("notebooks", { name: "Nuevo" })
    const saved = session.save()
    const nextId = crypto.randomUUID()
    session.stop()

    const resumed = await startSession(DEFAULTS, saved)
    const { notebooks } = await resumed.store.snapshot()
    const hour = resumed.clock.now().getHours()
    const resumedId = crypto.randomUUID()
    resumed.stop()
    expect(notebooks.map((n) => n.name)).toContain("Nuevo")
    expect(hour).toBe(12)
    expect(resumedId).toBe(nextId)
  })

  test("no toca los datos reales del navegador y al parar devuelve todo", async () => {
    const real = { Date, random: Math.random, setTimeout }
    localStorage.setItem("bita-local:notes", "lo mío")
    const session = await startSession(DEFAULTS)
    expect(localStorage.getItem("bita-local:notes")).not.toBe("lo mío")
    session.stop()
    expect(localStorage.getItem("bita-local:notes")).toBe("lo mío")
    expect({ Date, random: Math.random, setTimeout }).toEqual(real)
    localStorage.clear()
  })

  test("un enlace mal escrito dice qué está mal", () => {
    expect(options("/note/x")).toBeNull()
    expect(options("/?test")).toEqual(DEFAULTS)
    expect(() => options("/?test=nada")).toThrow('No existe el escenario "nada"')
    expect(() => options("/?test=demo&seed=x")).toThrow("seed inválido")
    expect(() => options("/?test=demo&now=ayer")).toThrow("Fecha inválida")
    expect(cleanUrl("http://x/note/1?test=demo&seed=2&focus=1#a")).toBe("/note/1?focus=1#a")
  })
})

test.each(Object.keys(SCENARIOS) as ScenarioName[])(
  "%s aguanta 15 días de uso sin romper ninguna regla",
  async (scenario) => {
    const session = await startSession({ ...DEFAULTS, scenario, days: 15 })
    session.stop()
    expect(session.simulation!.violations).toEqual([])
    expect(session.simulation!.actions).toBeGreaterThan(20)
  },
)

test("las reglas detectan un estado roto", () => {
  const now = new Date(2026, 2, 2, 9)
  const row = { deleted_at: null, created_at: now.toISOString(), updated_at: now.toISOString() }
  const note = { ...row, title: "", notebook_id: "nb", position: 0, kind: "note" as const }
  const broken = {
    ...EMPTY_SNAPSHOT,
    notes: [
      { ...note, id: "a" },
      { ...note, id: "b" },
    ],
    reads: [{ note_id: "a", read_at: now.toISOString(), grade: null }],
  }
  const rules = check(broken, now, { reads: 0, quantity: new Map() }).map((v) => v.rule)
  expect(rules).toEqual([
    "los repasos de hoy son los que se hicieron",
    "dos notas de un notebook no comparten posición",
  ])
})
