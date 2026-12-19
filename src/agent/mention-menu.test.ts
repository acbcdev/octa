import { ALL_HABITS, addPicked, findMention, takenKeys } from "@/core/agent/attachments"

test("@ al inicio o tras espacio abre el menú con la búsqueda hasta el caret", () => {
  expect(findMention("@", 1)).toEqual({ query: "", start: 0 })
  expect(findMention("resumí @tes", 11)).toEqual({ query: "tes", start: 7 })
})

test("un @ pegado a una palabra (mail) no es mención", () => {
  expect(findMention("a@b.com", 7)).toBeNull()
})

test("pasado un espacio la mención ya terminó", () => {
  expect(findMention("@nota hola", 10)).toBeNull()
})

test("addPicked no duplica el mismo adjunto", () => {
  const p = {
    label: "Todos los hábitos",
    attachment: { kind: "text" as const, tag: "habitos", attrs: {}, body: "x" },
  }
  expect(addPicked(addPicked([], p), { ...p })).toHaveLength(1)
})

test("takenKeys: lo adjuntado se identifica igual que las opciones del picker", () => {
  const att = { kind: "text" as const, tag: "archivo", attrs: { nombre: "a.md" }, body: "" }
  expect(
    takenKeys([
      { label: "nota", attachment: att, ref: { kind: "nota", id: "n1" } },
      { label: "habitos", attachment: att, ref: ALL_HABITS },
      { label: "a.md", attachment: att },
    ]),
  ).toEqual(["nota:n1", "habito:*"])
})
