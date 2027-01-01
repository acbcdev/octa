import { localStore } from "@/core/store/local-store"
import { EMPTY_SNAPSHOT } from "@/core/store/types"
import type { Asset, Operation, TiptapDoc } from "@/core/types/database"
import { exportBackup, inspectStorage } from "@/settings/data-backup"

const sampleDoc: TiptapDoc = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "Contenido JSON completo", marks: [{ type: "bold" }] }],
    },
  ],
}

beforeEach(() => {
  localStorage.clear()
})

describe("exportBackup", () => {
  it("exporta snapshot completo con notas hidratadas, progreso y esquema exacto", async () => {
    const s = localStore()
    await s.save("notebooks", { name: "Sistemas" })
    const snapBefore = await s.snapshot()
    const nbId = snapBefore.notebooks[0].id

    const note1 = await s.save("notes", {
      notebook_id: nbId,
      title: "Nota 1",
      content: sampleDoc,
    })
    const note2 = await s.save("notes", {
      notebook_id: nbId,
      title: "Nota 2",
      content: { type: "doc", content: [] },
    })
    await s.save("read_log", { note_id: note1.id, grade: "correcto" })
    await s.save("habits", {
      name: "Leer",
      kind: "good",
      metric: "check",
      target: 1,
      period: "day",
    })
    const habitId = (await s.snapshot()).habits[0].id
    await s.save("habit_log", { habit_id: habitId, day: "2026-08-25", amount: 1, target: 1 })

    const progress: [number, number][] = []
    const backup = await exportBackup(s, {
      onProgress: (done, total) => progress.push([done, total]),
    })

    expect(Object.keys(backup).toSorted()).toEqual([
      "accounts",
      "assets",
      "due",
      "exportedAt",
      "goalLog",
      "goals",
      "habitLog",
      "habits",
      "movements",
      "notebooks",
      "notes",
      "operations",
      "reads",
      "saved",
    ])
    expect(Number.isNaN(Date.parse(backup.exportedAt))).toBe(false)
    expect(backup.notebooks).toHaveLength(1)
    expect(backup.reads).toHaveLength(1)
    expect(backup.habits).toHaveLength(1)
    expect(backup.habitLog).toHaveLength(1)
    expect(backup.notes).toHaveLength(2)

    const exported1 = backup.notes.find((n) => n.id === note1.id)
    const exported2 = backup.notes.find((n) => n.id === note2.id)
    expect(exported1?.title).toBe("Nota 1")
    expect(exported1?.content).toEqual(sampleDoc)
    expect(exported2?.title).toBe("Nota 2")
    expect(exported2?.content).toEqual({ type: "doc", content: [] })

    expect(progress[0]).toEqual([0, 2])
    expect(progress[progress.length - 1]).toEqual([2, 2])
  })

  it("incluye Activos y Operaciones", async () => {
    const assets = [{ id: "a", symbol: "AAPL" } as Asset]
    const operations = [{ id: "o", asset_id: "a", type: "buy" } as Operation]
    const backup = await exportBackup({
      snapshot: async () => ({ ...EMPTY_SNAPSHOT, assets, operations }),
      note: () => Promise.reject(new Error("no debería llamarse")),
    })
    expect(backup).toMatchObject({ assets, operations })
  })

  it("aborta y rechaza si falla store.snapshot()", async () => {
    const failingStore = {
      snapshot: () => Promise.reject(new Error("Sin conexión")),
      note: () => Promise.reject(new Error("no debería llamarse")),
    }
    const progress: [number, number][] = []

    await expect(
      exportBackup(failingStore, {
        onProgress: (done, total) => progress.push([done, total]),
      }),
    ).rejects.toThrow("Sin conexión")
    expect(progress).toEqual([])
  })

  it("aborta sin devolver respaldo parcial si falla una nota durante la hidratación", async () => {
    const s = localStore()
    await s.save("notebooks", { name: "N" })
    const nbId = (await s.snapshot()).notebooks[0].id
    const n1 = await s.save("notes", { notebook_id: nbId, title: "OK 1" })
    const n2 = await s.save("notes", { notebook_id: nbId, title: "Falla" })
    const n3 = await s.save("notes", { notebook_id: nbId, title: "OK 3" })

    const partialFailStore = {
      snapshot: () => s.snapshot(),
      note: async (id: string) => {
        if (id === n2.id) throw new Error("Fallo al leer nota")
        return s.note(id)
      },
    }

    const progress: [number, number][] = []
    await expect(
      exportBackup(partialFailStore, {
        concurrency: 1,
        onProgress: (done, total) => progress.push([done, total]),
      }),
    ).rejects.toThrow("Fallo al leer nota")

    // Avanzó con n1 pero se detuvo en n2 (no completó 3/3 ni devolvió backup truncado).
    expect(progress).toEqual([
      [0, 3],
      [1, 3],
    ])
    expect([n1.id, n2.id, n3.id]).toHaveLength(3)
  })
})

describe("inspectStorage", () => {
  it("clasifica claves por categoría y calcula bytes UTF-16 exactos y total", () => {
    const entries: Record<string, string> = {
      "agent.chats": "[]", // 11 + 2 = 13 -> 26 B
      "bita-agent-provider": "{}", // 19 + 2 = 21 -> 42 B
      "bita-agent-approval": "ask", // 19 + 3 = 22 -> 44 B (total Proveedores = 86 B)
      "bita-local:notes": "[1,2]", // 16 + 5 = 21 -> 42 B
      "bita-pinned-notebooks:v1": "[]", // 24 + 2 = 26 -> 52 B
      "bita-nb-index": "0", // 13 + 1 = 14 -> 28 B
      "bita-timer:v1": "{}", // 13 + 2 = 15 -> 30 B (total Pins/índice/timer = 110 B)
      "bita-theme": "dark", // 10 + 4 = 14 -> 28 B
    }
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v)

    const result = inspectStorage(localStorage)
    expect(result.rows).toEqual([
      { label: "Chats del Agente", bytes: 26 },
      { label: "Proveedores y keys", bytes: 86 },
      { label: "Datos locales (notas)", bytes: 42 },
      { label: "Pins, índice y timer", bytes: 110 },
      { label: "Preferencias y otros", bytes: 28 },
    ])
    expect(result.total).toBe(26 + 86 + 42 + 110 + 28)
  })

  it("ignora entradas donde storage.key(i) devuelve null sin lanzar error", () => {
    const flakyStorage: Storage = {
      length: 3,
      clear() {},
      removeItem() {},
      setItem() {},
      key(i: number) {
        if (i === 0) return "agent.chats"
        if (i === 1) return null
        return "bita-theme"
      },
      getItem(k: string) {
        if (k === "agent.chats") return "[]"
        if (k === "bita-theme") return "dark"
        return null
      },
    }

    const result = inspectStorage(flakyStorage)
    expect(result.rows).toEqual([
      { label: "Chats del Agente", bytes: 26 },
      { label: "Proveedores y keys", bytes: 0 },
      { label: "Datos locales (notas)", bytes: 0 },
      { label: "Pins, índice y timer", bytes: 0 },
      { label: "Preferencias y otros", bytes: 28 },
    ])
    expect(result.total).toBe(54)
  })
})
