import {
  ALL_HABITS,
  addPicked,
  contextRefKey,
  findMention,
  inspectUserMessage,
  isTextFile,
  readFile,
  resolveRef,
  takenKeys,
  userMessage,
} from "@/core/agent/attachments"
import { localStore } from "@/core/store/local-store"
import { markdownToDoc } from "@/core/lib/tiptap-markdown"

test("inspectUserMessage: texto plano sin adjuntos ni skill", () => {
  const msg = userMessage("hola mundo")
  expect(inspectUserMessage(msg)).toEqual({
    text: "hola mundo",
    skillName: null,
    skillInstruction: null,
    attachmentCount: 0,
    textChars: 10,
    skillChars: 0,
    attachmentChars: 0,
  })
})

test("inspectUserMessage: adjuntos de texto cuentan uno cada uno y suman sus chars", () => {
  const msg = userMessage("resumí", [
    { kind: "text", tag: "nota", attrs: { id: "n1", titulo: "A" }, body: "cuerpo 1" },
    { kind: "text", tag: "archivo", attrs: { nombre: "a.txt" }, body: "cuerpo 2" },
  ])
  const info = inspectUserMessage(msg)
  expect(info.text).toBe("resumí")
  expect(info.skillName).toBeNull()
  expect(info.skillInstruction).toBeNull()
  expect(info.attachmentCount).toBe(2)
  expect(info.textChars).toBe("resumí".length)
  expect(info.skillChars).toBe(0)
  expect(info.attachmentChars).toBeGreaterThan(0)
})

test("inspectUserMessage: una imagen cuenta como 1 adjunto y dos imágenes como 2", () => {
  const img1 = { kind: "image" as const, name: "a.png", mediaType: "image/png", data: "AAAA" }
  const img2 = { kind: "image" as const, name: "b.jpg", mediaType: "image/jpeg", data: "BBBB" }

  const one = inspectUserMessage(userMessage("mirá esto", [img1]))
  expect(one.text).toBe("mirá esto")
  expect(one.attachmentCount).toBe(1)
  expect(one.attachmentChars).toBeGreaterThan(6_400)

  const two = inspectUserMessage(userMessage("compará", [img1, img2]))
  expect(two.attachmentCount).toBe(2)
  expect(two.attachmentChars).toBeGreaterThan(12_800)
})

test("inspectUserMessage: skill solo y skill con adjuntos mixtos", () => {
  const onlySkill = inspectUserMessage(
    userMessage("/resumir algo", [], { name: "resumir", prompt: "Resumí breve", args: "algo" }),
  )
  expect(onlySkill.text).toBe("/resumir algo")
  expect(onlySkill.skillName).toBe("resumir")
  expect(onlySkill.skillInstruction).toContain("Resumí breve")
  expect(onlySkill.skillInstruction).toContain("Argumentos: algo")
  expect(onlySkill.attachmentCount).toBe(0)
  expect(onlySkill.textChars).toBe("/resumir algo".length)
  expect(onlySkill.skillChars).toBe(onlySkill.skillInstruction!.length)
  expect(onlySkill.attachmentChars).toBe(0)

  const mixed = inspectUserMessage(
    userMessage(
      "/resumir",
      [
        { kind: "text", tag: "nota", attrs: { id: "n1" }, body: "texto" },
        { kind: "image", name: "foto.png", mediaType: "image/png", data: "AAAA" },
      ],
      { name: "resumir", prompt: "Resumí", args: "" },
    ),
  )
  expect(mixed.skillName).toBe("resumir")
  expect(mixed.attachmentCount).toBe(2)
  expect(mixed.skillChars).toBeGreaterThan(0)
  expect(mixed.attachmentChars).toBeGreaterThan(6_400)
})

test("contextRefKey y ALL_HABITS producen claves canónicas kind:id", () => {
  expect(contextRefKey({ kind: "nota", id: "n1" })).toBe("nota:n1")
  expect(contextRefKey({ kind: "notebook", id: "b1" })).toBe("notebook:b1")
  expect(contextRefKey({ kind: "habito", id: "h1" })).toBe("habito:h1")
  expect(ALL_HABITS).toEqual({ kind: "habito", id: "*" })
  expect(contextRefKey(ALL_HABITS)).toBe("habito:*")
})

test("takenKeys lee Picked.ref directamente e ignora adjuntos sin ref", () => {
  const att = { kind: "text" as const, tag: "archivo", attrs: { nombre: "a.md" }, body: "" }
  expect(
    takenKeys([
      { label: "Nota 1", attachment: att, ref: { kind: "nota", id: "n1" } },
      { label: "Todos los hábitos", attachment: att, ref: ALL_HABITS },
      { label: "a.md", attachment: att },
    ]),
  ).toEqual(["nota:n1", "habito:*"])
})

test("addPicked no duplica referencias ni adjuntos idénticos", () => {
  const att = { kind: "text" as const, tag: "nota", attrs: { id: "n1" }, body: "x" }
  const withRef = { label: "N1", attachment: att, ref: { kind: "nota" as const, id: "n1" } }
  expect(addPicked(addPicked([], withRef), { ...withRef })).toHaveLength(1)

  const file = { label: "a.md", attachment: att }
  expect(addPicked(addPicked([], file), { ...file })).toHaveLength(1)
})

test("resolveRef resuelve nota, notebook, hábito y ALL_HABITS", async () => {
  const store = localStore()
  await store.save("notebooks", { name: "Mate" })
  const [nb] = (await store.snapshot()).notebooks
  const nota = await store.save("notes", {
    notebook_id: nb.id,
    position: 0,
    title: "Álgebra",
    content: markdownToDoc("vectores"),
  })
  await store.save("habits", { name: "Leer", metric: "count", target: 5 })
  const [habit] = (await store.snapshot()).habits

  const noteAtt = await resolveRef(store, { kind: "nota", id: nota.id })
  expect(noteAtt).toMatchObject({
    kind: "text",
    tag: "nota",
    attrs: { id: nota.id, titulo: "Álgebra" },
  })

  const nbAtt = await resolveRef(store, { kind: "notebook", id: nb.id })
  expect(nbAtt).toMatchObject({
    kind: "text",
    tag: "notebook",
    attrs: { id: nb.id, nombre: "Mate" },
  })

  const oneHabit = await resolveRef(store, { kind: "habito", id: habit.id })
  expect(oneHabit).toMatchObject({
    kind: "text",
    tag: "habito",
    attrs: { id: habit.id, nombre: "Leer" },
  })

  const allHabits = await resolveRef(store, ALL_HABITS)
  expect(allHabits).toMatchObject({ kind: "text", tag: "habitos", attrs: { total: 1 } })
})

test("findMention, isTextFile y readFile viven en core/agent/attachments", async () => {
  expect(findMention("ver @not", 8)).toEqual({ query: "not", start: 4 })
  expect(isTextFile(new File(["a"], "a.md", { type: "" }))).toBe(true)
  expect(isTextFile(new File(["a"], "a.pdf", { type: "application/pdf" }))).toBe(false)
  const txt = await readFile(new File(["hola"], "a.txt", { type: "text/plain" }))
  expect(txt).toEqual({ kind: "text", tag: "archivo", attrs: { nombre: "a.txt" }, body: "hola" })
})
