import { expect, test } from "vitest"
import { agentTools } from "@/agent/tools"
import type { AgentTool, AgentView, Op, WriteTool } from "@/core/agent/tool"
import { docToMarkdown, markdownToDoc } from "@/core/lib/tiptap-markdown"
import { EMPTY_SNAPSHOT, type NoteInput } from "@/core/store/types"
import { note } from "@/test/harness"

const rows = [
  note({ id: "n1", title: "Nota", content: markdownToDoc("cuerpo") }),
  note({
    id: "f1",
    title: "¿Capital de Perú?",
    kind: "flashcard",
    notebook_id: null,
    content: markdownToDoc("Lima"),
  }),
]
const view: AgentView = {
  snapshot: async () => ({ ...EMPTY_SNAPSHOT, notes: rows }),
  note: async (id) => rows.find((r) => r.id === id)!,
  pending: () => new Set(),
}
const ctx = { view, now: new Date("2026-06-01T12:00:00Z") }
const tool = (name: string) => agentTools.find((t) => t.name === name) as AgentTool
const plan = (name: string, args: Record<string, unknown>): Promise<Op> =>
  (tool(name) as WriteTool).plan({ entity: "flashcard", ...args }, ctx)

test("find_flashcards trae pregunta y respuesta, sin las notas", async () => {
  const find = tool("find_flashcards")
  if (find.risk !== "read") throw new Error("debe ser de lectura")
  const all = await find.run({}, ctx)
  expect(all).toContain("Flashcards: 1")
  expect(all).toContain("¿Capital de Perú?")
  expect(all).toContain("Lima")
  expect(all).not.toContain("cuerpo")
  expect(await find.run({ query: "chile" }, ctx)).toContain("Flashcards: 0")
})

test("create y update escriben una fila de notes con kind flashcard", async () => {
  const created = await plan("create", { question: " ¿2 + 2? ", answer: "**4**" })
  const after = created.after as NoteInput
  expect(created).toMatchObject({ entity: "notes", before: null })
  expect(after).toMatchObject({ kind: "flashcard", title: "¿2 + 2?" })
  expect(docToMarkdown(after.content!).trim()).toBe("**4**")

  const edited = await plan("update", { id: "f1", answer: "Lima, desde 1535" })
  expect(edited.before).toMatchObject({ id: "f1", content: rows[1].content })
  expect(edited.after).not.toHaveProperty("title")
})

test("rechaza campos vacíos, y flashcard y nota no se confunden", async () => {
  await expect(plan("create", { question: "¿?", answer: " " })).rejects.toThrow(/answer/)
  await expect(plan("update", { id: "n1", answer: "x" })).rejects.toThrow(/No existe/)
  await expect(plan("delete", { id: "n1" })).rejects.toThrow(/No existe/)
  await expect(plan("delete", { entity: "note", id: "f1" })).rejects.toThrow(/No existe/)
  expect(await plan("delete", { id: "f1" })).toMatchObject({ entity: "notes" })
})
