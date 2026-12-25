import { Slice } from "@tiptap/pm/model"
import type { Fragment, Node, Schema } from "@tiptap/pm/model"
import type { EditorState, Transaction } from "@tiptap/pm/state"
import { EDIT_SKILLS } from "@/core/agent/edit-skill"
import { docToMarkdown, markdownToDoc } from "@/core/lib/tiptap-markdown"

export type Span = { from: number; to: number }

export type BlockOp =
  | { t: "eq" | "del"; node: Node; pos: number }
  | { t: "ins"; node: Node; list?: Node }

export type AiEditTarget = {
  // Rango que se reemplaza entero con el markdown devuelto, en coords del doc.
  from: number
  to: number
  blocks: number[] // bloques seleccionados (orden de doc), para teñir y Reintentar
  skill: number
  md: string // lo que se envió a la IA, para validar al aceptar
  inline?: boolean // selección dentro del bloque (burbuja): resalte en línea, no bloque teñido
}

export type ApplyAiEditResult = { ok: true; tr: Transaction } | { ok: false; error: string }

export const STALE_DOC_ERROR = "El texto cambió mientras la IA trabajaba"

export const isList = (n: Node) => n.type.name.endsWith("List")

export const parseMarkdownFragment = (schema: Schema, md: string): Fragment =>
  schema.nodeFromJSON(markdownToDoc(md)).content

// El slice de un rango trae sus envoltorios (un ítem sale como `- ítem`): el modelo ve lo mismo que el chat.
export const sliceMd = (state: EditorState, from: number, to: number): string =>
  docToMarkdown({ type: "doc", content: state.doc.slice(from, to, true).content.toJSON() })

// Fin del bloque de nivel superior que contiene `to`: ahí va el preview y la cita de Explica.
export const afterTop = (state: EditorState, to: number): number => {
  const $to = state.doc.resolve(to)
  return $to.depth ? $to.after(1) : to
}

export function blockSpans(doc: Node, blocks: number[]): Span[] | null {
  const spans: Span[] = []
  for (const pos of blocks) {
    const node = doc.nodeAt(pos)
    if (!node) return null
    const to = pos + node.nodeSize
    if (to > doc.content.size) return null
    const last = spans.at(-1)
    if (last && last.to === pos) last.to = to
    else spans.push({ from: pos, to })
  }
  return spans
}

export function spansMd(state: EditorState, spans: Span[]): string {
  if (spans.length === 1) return sliceMd(state, spans[0].from, spans[0].to)
  return spans.map(({ from, to }) => sliceMd(state, from, to).trim()).join("\n\n")
}

// Sin `range` prepara los bloques enteros (descartando hijos si el contenedor ya está);
// con `range` (burbuja) prepara solo esa selección inline.
export function prepareAiEditTarget(
  state: EditorState,
  positions: number[],
  skill: number,
  range?: { from: number; to: number },
): AiEditTarget | null {
  const { doc } = state
  // Contenedor e hijo a la vez: queda el más externo (el hijo ya viaja dentro del contenedor).
  let end = -1
  const blocks = positions
    .toSorted((a, b) => a - b)
    .filter((pos) => {
      if (pos < end || !doc.nodeAt(pos)) return false
      end = pos + doc.nodeAt(pos)!.nodeSize
      return true
    })
  if (!blocks.length) return null
  const from = range?.from ?? blocks[0]
  const to = range?.to ?? end
  const spans = range ? null : blockSpans(doc, blocks)
  if (!range && !spans) return null
  const md = range ? sliceMd(state, from, to) : spansMd(state, spans!)
  return { from, to, blocks, md, inline: !!range, skill }
}

// Diff por bloque para el preview: bloques seleccionados vs. bloques del resultado, LCS por `eq`.
// Las listas se comparan ítem a ítem (las del rango se recorren por dentro, las devueltas se parten).
// Misma colocación que `applyAiEdit`: el resultado entero reemplaza el PRIMER tramo y los
// posteriores solo se borran. Diffear contra todos los tramos pintaba los insertos tras el
// último (preview ≠ Aceptar en selecciones no contiguas). Lo guarda el test "el preview muestra
// el mismo orden que deja Aceptar" en block-controls.test.tsx.
export function diffBlocks(doc: Node, spans: Span[], parsed: Fragment): BlockOp[] {
  const [a, ...rest] = spans.map((s) => blocksIn(doc, s))
  const b: Array<{ node: Node; list?: Node }> = []
  parsed.forEach((n) =>
    isList(n) ? n.forEach((it) => b.push({ node: it, list: n })) : b.push({ node: n }),
  )
  const L = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      L[i][j] = a[i].node.eq(b[j].node) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const ops: BlockOp[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i].node.eq(b[j].node)) {
      ops.push({ t: "eq", ...a[i++] })
      j++
    } else if (i < a.length && (j === b.length || L[i + 1][j] >= L[i][j + 1]))
      ops.push({ t: "del", ...a[i++] }) // el viejo primero: queda arriba de su reemplazo
    else ops.push({ t: "ins", ...b[j++] })
  }
  for (const x of rest.flat()) ops.push({ t: "del", ...x })
  return ops
}

// Bloques de un tramo; las listas se recorren por dentro (ítem a ítem).
function blocksIn(doc: Node, { from, to }: Span): Array<{ node: Node; pos: number }> {
  const out: Array<{ node: Node; pos: number }> = []
  for (let pos = from; pos < to;) {
    const $p = doc.resolve(pos)
    // Fin de un contenedor (lista, o la lista de un ítem seleccionado): seguir tras él.
    if ($p.depth && pos === $p.end()) {
      pos = $p.after()
      continue
    }
    const node = doc.nodeAt(pos)!
    if (isList(node) && pos + node.nodeSize <= to) pos += 1
    else {
      out.push({ node, pos })
      pos += node.nodeSize
    }
  }
  return out
}

// Construye la transacción que aplica el resultado sobre el doc vivo, validando antes que el
// fragmento original no haya cambiado mientras la IA trabajaba.
export function applyAiEdit(
  state: EditorState,
  target: AiEditTarget,
  result: string,
): ApplyAiEditResult {
  const { tr, schema } = state
  const spans = target.inline ? null : blockSpans(state.doc, target.blocks)
  const currentMd = target.inline
    ? target.to <= state.doc.content.size
      ? sliceMd(state, target.from, target.to)
      : null
    : spans
      ? spansMd(state, spans)
      : null
  if (currentMd !== target.md) return { ok: false, error: STALE_DOC_ERROR }

  const parsed = parseMarkdownFragment(schema, result)
  if (EDIT_SKILLS[target.skill].mode === "explain") {
    tr.insert(afterTop(state, target.to), schema.nodes.blockquote.create(null, parsed))
  } else if (target.inline || !spans || spans.length === 1) {
    // Semántica de pegar: slice abierto, así un párrafo devuelto se funde en el bloque de una
    // selección en línea y una lista devuelta sobre un ítem entra en la misma lista.
    tr.replaceRange(target.from, target.to, Slice.maxOpen(parsed))
  } else {
    // Bloques no contiguos: se borran los tramos posteriores en orden inverso y se reemplaza
    // el primer tramo, dejando intactos los bloques no seleccionados del medio.
    for (let i = spans.length - 1; i >= 1; i--) tr.delete(spans[i].from, spans[i].to)
    tr.replaceRange(spans[0].from, spans[0].to, Slice.maxOpen(parsed))
  }
  return { ok: true, tr }
}
