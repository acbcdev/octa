import { getSchema } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { TaskList } from "@tiptap/extension-task-list"
import TaskItem from "@tiptap/extension-task-item"
import { EditorState } from "@tiptap/pm/state"
import { EDIT_SKILLS } from "@/core/agent/edit-skill"
import { markdownToDoc } from "@/core/lib/tiptap-markdown"
import {
  applyAiEdit,
  blockSpans,
  diffBlocks,
  parseMarkdownFragment,
  prepareAiEditTarget,
} from "@/core/components/ai-edit-engine"

const schema = getSchema([StarterKit, TaskList, TaskItem.configure({ nested: true })])

function stateFromMd(md: string): EditorState {
  const doc = schema.nodeFromJSON(markdownToDoc(md))
  return EditorState.create({ schema, doc })
}

function topBlockPositions(state: EditorState): number[] {
  const positions: number[] = []
  state.doc.forEach((_node, offset) => positions.push(offset))
  return positions
}

function topBlockTexts(state: EditorState): string[] {
  const texts: string[] = []
  state.doc.forEach((node) => texts.push(node.textContent))
  return texts
}

const IMPROVE = EDIT_SKILLS.findIndex((s) => s.id === "improve")
const EXPLAIN = EDIT_SKILLS.findIndex((s) => s.id === "explain")

describe("prepareAiEditTarget", () => {
  test("ordena posiciones fuera de orden y descarta hijos cuando el contenedor está seleccionado", () => {
    const state = stateFromMd("- uno\n- dos\n\ntres")
    const listPos = 0
    const firstItemPos = 1 // hijo dentro de bulletList
    const paraPos = state.doc.child(0).nodeSize

    const target = prepareAiEditTarget(state, [paraPos, firstItemPos, listPos], IMPROVE)
    expect(target).not.toBeNull()
    expect(target!.blocks).toEqual([listPos, paraPos])
  })

  test("devuelve null si no hay posiciones válidas", () => {
    const state = stateFromMd("hola")
    expect(prepareAiEditTarget(state, [], IMPROVE)).toBeNull()
  })
})

describe("diffBlocks", () => {
  test("marca bloques iguales como eq y modificados como del seguido de ins", () => {
    const state = stateFromMd("Uno\n\nDos\n\nTres")
    const positions = topBlockPositions(state)
    const spans = blockSpans(state.doc, positions)!
    const parsed = parseMarkdownFragment(schema, "Uno\n\nDos!\n\nTres")

    const ops = diffBlocks(state.doc, spans, parsed)
    expect(ops.map((o) => [o.t, o.node.textContent])).toEqual([
      ["eq", "Uno"],
      ["del", "Dos"],
      ["ins", "Dos!"],
      ["eq", "Tres"],
    ])
  })

  test("compara listas ítem a ítem y adjunta el contenedor list en inserciones", () => {
    const state = stateFromMd("- alfa\n- beta\n- gamma")
    const spans = blockSpans(state.doc, [0])!
    const parsed = parseMarkdownFragment(schema, "- alfa\n- BETA\n- gamma\n- delta")

    const ops = diffBlocks(state.doc, spans, parsed)
    expect(
      ops.map((o) => [o.t, o.node.textContent, o.t === "ins" ? o.list?.type.name : null]),
    ).toEqual([
      ["eq", "alfa", null],
      ["del", "beta", null],
      ["ins", "BETA", "bulletList"],
      ["eq", "gamma", null],
      ["ins", "delta", "bulletList"],
    ])
  })

  // Como applyAiEdit: el resultado va entero al primer tramo; los posteriores se borran
  // (aunque el texto coincida, Aceptar lo MUEVE — el preview no puede pintarlo como igual).
  test("en spans no contiguos difea contra el primer tramo y borra los posteriores", () => {
    const state = stateFromMd("Uno\n\nDos\n\nTres\n\nCuatro")
    const [p0, , , p3] = topBlockPositions(state)
    const spans = blockSpans(state.doc, [p0, p3])!
    expect(spans).toHaveLength(2)

    const parsed = parseMarkdownFragment(schema, "Uno X\n\nCuatro")
    const ops = diffBlocks(state.doc, spans, parsed)
    expect(ops.map((o) => [o.t, o.node.textContent])).toEqual([
      ["del", "Uno"],
      ["ins", "Uno X"],
      ["ins", "Cuatro"],
      ["del", "Cuatro"],
    ])
  })
})

describe("applyAiEdit", () => {
  test("reemplazo inline modifica solo el subrango y conserva el resto del párrafo", () => {
    const state = stateFromMd("hola mundo cruel")
    // Posiciones en doc: <p> abre en 0, "hola " = 1..6, "mundo" = 6..11
    const proposal = prepareAiEditTarget(state, [0], IMPROVE, { from: 6, to: 11 })!
    const res = applyAiEdit(state, proposal, "planeta")

    expect(res.ok).toBe(true)
    if (!res.ok) return
    const next = state.apply(res.tr)
    expect(topBlockTexts(next)).toEqual(["hola planeta cruel"])
  })

  test("reemplazo de spans contiguos puede fusionar párrafos en una lista", () => {
    const state = stateFromMd("Uno\n\nDos\n\nTres")
    const [p0, p1] = topBlockPositions(state)
    const proposal = prepareAiEditTarget(state, [p0, p1], IMPROVE)!
    const res = applyAiEdit(state, proposal, "- Uno\n- Dos")

    expect(res.ok).toBe(true)
    if (!res.ok) return
    const next = state.apply(res.tr)
    expect(next.doc.child(0).type.name).toBe("bulletList")
    expect(next.doc.child(0).childCount).toBe(2)
    expect(next.doc.child(1).textContent).toBe("Tres")
  })

  test("reemplazo de spans NO contiguos reemplaza el primero, borra los posteriores y deja intacto el medio", () => {
    const state = stateFromMd("Uno\n\nDos\n\nTres\n\nCuatro")
    const [p0, , , p3] = topBlockPositions(state)
    const proposal = prepareAiEditTarget(state, [p3, p0], IMPROVE)!
    expect(proposal.md).toBe("Uno\n\nCuatro")

    const res = applyAiEdit(state, proposal, "Uno X\n\nCuatro X")
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const next = state.apply(res.tr)
    expect(topBlockTexts(next)).toEqual(["Uno X", "Cuatro X", "Dos", "Tres"])
  })

  test("reemplazo de un ítem individual de lista se funde dentro de la misma lista", () => {
    const state = stateFromMd("- primero\n- segundo\n- tercero")
    const list = state.doc.child(0)
    const item2Pos = 1 + list.child(0).nodeSize
    const proposal = prepareAiEditTarget(state, [item2Pos], IMPROVE)!

    const res = applyAiEdit(state, proposal, "- SEGUNDO")
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const next = state.apply(res.tr)
    expect(next.doc.childCount).toBe(1)
    expect(next.doc.child(0).type.name).toBe("bulletList")
    const items: string[] = []
    next.doc.child(0).forEach((it) => items.push(it.textContent))
    expect(items).toEqual(["primero", "SEGUNDO", "tercero"])
  })

  test("modo explain inserta un blockquote debajo del bloque sin alterar el original", () => {
    const state = stateFromMd("Fotosíntesis es el proceso.\n\nSiguiente párrafo.")
    const proposal = prepareAiEditTarget(state, [0], EXPLAIN, { from: 1, to: 13 })!

    const res = applyAiEdit(state, proposal, "Convierte luz solar en energía química.")
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const next = state.apply(res.tr)
    expect(next.doc.child(0).type.name).toBe("paragraph")
    expect(next.doc.child(0).textContent).toBe("Fotosíntesis es el proceso.")
    expect(next.doc.child(1).type.name).toBe("blockquote")
    expect(next.doc.child(1).textContent).toBe("Convierte luz solar en energía química.")
    expect(next.doc.child(2).textContent).toBe("Siguiente párrafo.")
  })

  test("rechaza aplicar propuesta stale si el documento cambió mientras la IA trabajaba (bloque)", () => {
    const state = stateFromMd("Texto original\n\nOtro")
    const proposal = prepareAiEditTarget(state, [0], IMPROVE)!

    // Edición concurrente antes de aceptar
    const modified = state.apply(state.tr.insertText(" editado", 15))
    const res = applyAiEdit(modified, proposal, "Texto nuevo")

    expect(res).toEqual({
      ok: false,
      error: "El texto cambió mientras la IA trabajaba",
    })
  })

  test("rechaza aplicar propuesta stale si el documento se acortó por debajo del rango inline", () => {
    const state = stateFromMd("hola mundo cruel")
    const proposal = prepareAiEditTarget(state, [0], IMPROVE, { from: 6, to: 11 })!

    const shortened = state.apply(state.tr.delete(1, 16))
    const res = applyAiEdit(shortened, proposal, "planeta")

    expect(res).toEqual({
      ok: false,
      error: "El texto cambió mientras la IA trabajaba",
    })
  })
})
