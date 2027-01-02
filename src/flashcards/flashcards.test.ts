import { expect, test } from "vitest"
import { EMPTY_SNAPSHOT, type Snapshot } from "@/core/store/types"
import { readStats, reviewQueue } from "@/core/store/derive"
import { flashcards } from "@/flashcards/flashcards"
import { note, notebook, readRow } from "@/test/harness"

const NOW = new Date(2027, 0, 20, 9)
const ago = (days: number, hour = 9) => new Date(2027, 0, 20 - days, hour).toISOString()
const card = (id: string, created = 100) =>
  note({ id, kind: "flashcard", notebook_id: null, created_at: ago(created) })
const read = (note_id: string, days: number, known = true, hour = 9) =>
  readRow({ note_id, read_at: ago(days, hour), grade: known ? "correcto" : "incorrecto" })
const due = (reads: Snapshot["reads"], ids = ["a"]) =>
  flashcards({ ...EMPTY_SNAPSHOT, notes: ids.map((id) => card(id)), reads }, NOW).due.map(
    (c) => c.id,
  )

test("cada acierto seguido la aleja más, y vuelve el día que toca aunque sea más temprano", () => {
  expect(due([read("a", 0)])).toEqual([])
  expect(due([read("a", 1, true, 23)])).toEqual(["a"])
  expect(due([read("a", 3), read("a", 2)])).toEqual([])
  expect(due([read("a", 4), read("a", 3)])).toEqual(["a"])
  const many = Array.from({ length: 9 }, (_, i) => read("a", 60 + i))
  expect(due(many)).toEqual(["a"])
  expect(due([...many, read("a", 59)])).toEqual([])
})

test("fallarla la trae hoy y vuelve a empezar, sin importar el orden de las filas", () => {
  expect(due([read("a", 0, false)])).toEqual(["a"])
  expect(due([read("a", 1), read("a", 2, false), read("a", 30)])).toEqual(["a"])
  expect(due([read("a", 0), read("a", 2, false), read("a", 30)])).toEqual([])
})

test("nunca vistas primero; la recién fallada, última", () => {
  expect(due([read("a", 0, false), read("b", 5)], ["a", "b", "c"])).toEqual(["c", "b", "a"])
})

test("responder no cuenta como leer una nota ni entra en la cola de Repaso", () => {
  const snap = {
    ...EMPTY_SNAPSHOT,
    notebooks: [notebook({ id: "c1" })],
    notes: [card("a"), note({ id: "n" })],
    reads: [read("a", 0), readRow({ note_id: "n", read_at: ago(0) })],
  }
  expect(readStats(snap, NOW).today).toBe(1)
  expect(reviewQueue(snap).map((n) => n.id)).toEqual(["n"])
})
