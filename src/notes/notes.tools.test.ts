import { agentTools } from "@/agent/tools"
import type { AgentView, ReadTool, WriteTool } from "@/core/agent/tool"
import { markdownToDoc } from "@/core/lib/tiptap-markdown"
import { EMPTY_SNAPSHOT, type Snapshot } from "@/core/store/types"
import type { Note } from "@/core/types/database"

function makeNote(
  id: string,
  title: string,
  body: string,
  notebookId: string | null,
  position: number,
): Note {
  return {
    id,
    user_id: "u1",
    notebook_id: notebookId,
    title,
    content: markdownToDoc(body),
    position,
    kind: "note",
    imported: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    deleted_at: null,
  }
}

function makeView(notes: Note[], pendingIds: string[] = []) {
  const snap: Snapshot = {
    ...EMPTY_SNAPSHOT,
    notes: notes.map(({ content: _c, user_id: _u, deleted_at: _d, imported: _i, ...ref }) => ref),
  }
  const byId = new Map(notes.map((n) => [n.id, n]))
  const pendingSet = new Set(pendingIds)
  const readNote = vi.fn(async (id: string) => {
    const hit = byId.get(id)
    if (!hit) throw new Error(`missing note ${id}`)
    return hit
  })
  const view: AgentView = {
    snapshot: async () => snap,
    note: readNote,
    pending: () => pendingSet,
  }
  return { view, readNote }
}

function findNotesTool(): ReadTool {
  const tool = agentTools.find((t) => t.name === "find_notes")
  if (!tool || tool.risk !== "read") throw new Error("find_notes read tool missing")
  return tool
}

test("agentTools expone exactamente las 8 tools esperadas", () => {
  const names = agentTools.map((t) => t.name)
  expect(names).toHaveLength(8)
  expect(new Set(names)).toEqual(
    new Set([
      "get_overview",
      "find_notes",
      "read_note",
      "get_habits",
      "create",
      "update",
      "delete",
      "log_habit_day",
    ]),
  )
})

test("find_notes sin query y con query de solo espacios lista notas paginadas sin leer cuerpos", async () => {
  const notes = [
    makeNote("n2", "Segunda", "cuerpo 2", "nb1", 1),
    makeNote("n1", "Primera", "cuerpo 1", "nb1", 0),
    makeNote("n3", "Tercera", "cuerpo 3", "nb1", 2),
    makeNote("n4", "Otro notebook", "cuerpo 4", "nb2", 0),
  ]
  const { view, readNote } = makeView(notes)
  const ctx = { view, now: new Date("2026-01-10T12:00:00Z") }
  const tool = findNotesTool()

  const first = await tool.run({ notebook_id: "nb1", limit: 2 }, ctx)
  expect(first).toBe(
    [
      "Notas: 3",
      '<nota id="n1" titulo="Primera" notebook_id="nb1" />',
      '<nota id="n2" titulo="Segunda" notebook_id="nb1" />',
      "(+1 más: offset=2)",
    ].join("\n"),
  )

  const blank = await tool.run({ query: "   ", notebook_id: "nb1", offset: 2 }, ctx)
  expect(blank).toBe(["Notas: 3", '<nota id="n3" titulo="Tercera" notebook_id="nb1" />'].join("\n"))

  expect(readNote).not.toHaveBeenCalled()
})

test("find_notes con query busca en título y cuerpo, incluye fragmento y respeta notebook_id, limit y offset", async () => {
  const notes = [
    makeNote("t1", "Autovalor guía", "resumen general", "nb1", 0),
    makeNote("b1", "Álgebra", "el autovalor importa mucho acá", "nb1", 1),
    makeNote("x1", "Otra", "nada relevante", "nb1", 2),
    makeNote("b2", "Repaso", "otro autovalor más", "nb1", 3),
    makeNote("other", "Autovalor externo", "fuera del notebook", "nb2", 0),
  ]
  const { view, readNote } = makeView(notes)
  const ctx = { view, now: new Date("2026-01-10T12:00:00Z") }
  const tool = findNotesTool()

  const page1 = await tool.run({ query: "  AUTOVALOR  ", notebook_id: "nb1", limit: 2 }, ctx)
  expect(page1).toBe(
    [
      "Coincidencias: 3",
      '<nota id="t1" titulo="Autovalor guía" notebook_id="nb1" />',
      '<nota id="b1" titulo="Álgebra" notebook_id="nb1">\nel autovalor importa mucho acá\n</nota>',
      "(+1 más: offset=2)",
    ].join("\n"),
  )

  const page2 = await tool.run({ query: "autovalor", notebook_id: "nb1", offset: 2 }, ctx)
  expect(page2).toBe(
    [
      "Coincidencias: 3",
      '<nota id="b2" titulo="Repaso" notebook_id="nb1">\notro autovalor más\n</nota>',
    ].join("\n"),
  )

  // Título que matchea no se lee el cuerpo; en nb1 se escanean 3 cuerpos (b1, x1, b2) por llamada
  expect(readNote).toHaveBeenCalledTimes(6)
  expect(readNote).not.toHaveBeenCalledWith("t1")
  expect(readNote).not.toHaveBeenCalledWith("other")
})

test("find_notes respeta el tope BODY_SCAN (300) y avisa que acote con notebook_id", async () => {
  const notes = Array.from({ length: 302 }, (_, i) =>
    makeNote(`n${i}`, `Nota ${i}`, i === 301 ? "needle" : "texto", "nb1", i),
  )
  const { view, readNote } = makeView(notes)
  const ctx = { view, now: new Date("2026-01-10T12:00:00Z") }
  const tool = findNotesTool()

  const out = await tool.run({ query: "needle" }, ctx)
  expect(readNote).toHaveBeenCalledTimes(300)
  expect(out).toBe(
    [
      "Coincidencias: 0",
      "(cuerpo escaneado en 300 de 302 notas: pasá notebook_id para acotar)",
    ].join("\n"),
  )
})

test('find_notes marca pendiente="si" cuando el id está en view.pending()', async () => {
  const notes = [
    makeNote("n1", "Borrador", "hola mundo", "nb1", 0),
    makeNote("n2", "Guardada", "hola mundo", "nb1", 1),
  ]
  const { view } = makeView(notes, ["n1"])
  const ctx = { view, now: new Date("2026-01-10T12:00:00Z") }
  const tool = findNotesTool()

  const listed = await tool.run({ notebook_id: "nb1" }, ctx)
  expect(listed).toContain('<nota id="n1" titulo="Borrador" notebook_id="nb1" pendiente="si" />')
  expect(listed).toContain('<nota id="n2" titulo="Guardada" notebook_id="nb1" />')

  const searched = await tool.run({ query: "hola", notebook_id: "nb1" }, ctx)
  expect(searched).toContain(
    '<nota id="n1" titulo="Borrador" notebook_id="nb1" pendiente="si">\nhola mundo\n</nota>',
  )
  expect(searched).toContain(
    '<nota id="n2" titulo="Guardada" notebook_id="nb1">\nhola mundo\n</nota>',
  )
})

test("find_notes y read_note dan el nombre del notebook", async () => {
  const { view } = makeView([makeNote("n1", "Primera", "cuerpo", "nb1", 0)])
  const snap = await view.snapshot()
  view.snapshot = async () => ({
    ...snap,
    notebooks: [{ id: "nb1", name: "Curso" } as Snapshot["notebooks"][number]],
  })
  const ctx = { view, now: new Date("2026-01-10T12:00:00Z") }
  const read = agentTools.find((t) => t.name === "read_note") as ReadTool

  expect(await findNotesTool().run({}, ctx)).toContain('notebook_id="nb1" notebook="Curso"')
  expect(await read.run({ id: "n1" }, ctx)).toContain('notebook_id="nb1" notebook="Curso"')
})

test("update rechaza content si la nota perdería formato, pero deja cambiar el título", async () => {
  const note = makeNote("n1", "Primera", "", "nb1", 0)
  note.content = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "hola", marks: [{ type: "underline" }] }],
      },
    ],
  }
  const { view } = makeView([note])
  const ctx = { view, now: new Date("2026-01-10T12:00:00Z") }
  const update = agentTools.find((t) => t.name === "update") as WriteTool

  await expect(update.plan({ entity: "note", id: "n1", content: "hola" }, ctx)).rejects.toThrow(
    "Markdown no conserva",
  )
  await expect(
    update.plan({ entity: "note", id: "n1", title: "Otro" }, ctx),
  ).resolves.toMatchObject({ after: { id: "n1", title: "Otro" } })
})
