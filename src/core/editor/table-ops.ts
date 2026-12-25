import { Node } from "@tiptap/pm/model"
import { moveTableColumn, moveTableRow } from "@tiptap/pm/tables"
import type { EditorView } from "@tiptap/pm/view"
import type { Editor } from "@tiptap/react"

// ── Localizar la celda en el doc ───────────────────────────────────────────────

export function locate(view: EditorView, cell: HTMLElement) {
  const $pos = view.state.doc.resolve(view.posAtDOM(cell, 0))
  let cellDepth = 0
  let rowDepth = 0
  let tableDepth = 0
  // Primer match = el más profundo: el del inner table (paste de Notion con tabla anidada).
  for (let d = $pos.depth; d > 0; d--) {
    const role = $pos.node(d).type.spec.tableRole
    if (!cellDepth && (role === "cell" || role === "header_cell")) cellDepth = d
    if (!rowDepth && role === "row") rowDepth = d
    if (!tableDepth && role === "table") tableDepth = d
  }
  return { $pos, cellDepth, rowDepth, tableDepth }
}

// Duplicar fila: clone del nodo vía JSON + insert después (comando propio de la spec).
export function duplicateRow(view: EditorView, cell: HTMLElement) {
  const { $pos, rowDepth } = locate(view, cell)
  const clone = Node.fromJSON(view.state.schema, $pos.node(rowDepth).toJSON())
  view.dispatch(view.state.tr.insert($pos.after(rowDepth), clone))
}

// Duplicar columna: rearma la tabla con la celda copiada en cada fila. La copia pierde el
// header (sale como celda común) — decisión de la spec. Si alguna fila no llega a ese
// índice (colspan/rowspan de un paste), no duplica — fuera de alcance (ver computeHover).
export function duplicateColumn(view: EditorView, cell: HTMLElement) {
  const { $pos, rowDepth, tableDepth } = locate(view, cell)
  // index(rowDepth) = índice de la celda dentro de la fila (el hijo del nodo en rowDepth).
  const colIndex = $pos.index(rowDepth)
  const rows: Array<{ content?: Array<Record<string, unknown>> }> = []
  let even = true
  $pos.node(tableDepth).forEach((rowNode) => {
    const rowJSON = rowNode.toJSON() as { content?: Array<Record<string, unknown>> }
    if (!rowJSON.content?.[colIndex]) even = false
    rows.push(rowJSON)
  })
  if (!even) return
  for (const rowJSON of rows) {
    const cells = rowJSON.content!
    cells.splice(colIndex + 1, 0, { ...cells[colIndex], type: "tableCell" })
  }
  const clone = Node.fromJSON(view.state.schema, { type: "table", content: rows })
  view.dispatch(view.state.tr.replaceWith($pos.before(tableDepth), $pos.after(tableDepth), clone))
}

// Swap de contenido entre dos celdas (cada una conserva tipo y attrs: header y colwidth se
// quedan en su lugar). Una transacción → un solo undo. Se reemplaza primero la de más
// adelante: así la posición de la otra no se mueve.
export function swapCells(view: EditorView, a: HTMLElement, b: HTMLElement) {
  const at = (el: HTMLElement) => {
    const { $pos, cellDepth } = locate(view, el)
    return { pos: $pos.before(cellDepth), node: $pos.node(cellDepth) }
  }
  const [first, second] = [at(a), at(b)].toSorted((x, y) => x.pos - y.pos)
  if (first.pos === second.pos) return
  const inner = (x: typeof first) => [x.pos + 1, x.pos + x.node.nodeSize - 1] as const
  const tr = view.state.tr
  tr.replaceWith(...inner(second), first.node.content)
  tr.replaceWith(...inner(first), second.node.content)
  view.dispatch(tr)
}

// Mover la fila/columna `from` al borde `boundary` (0..n, el borde ANTES del índice).
export function moveAt(
  editor: Editor,
  cell: HTMLElement,
  kind: "row" | "col",
  from: number,
  boundary: number,
) {
  if (boundary === from || boundary === from + 1) return
  const view = editor.view
  const move = kind === "col" ? moveTableColumn : moveTableRow
  // prosemirror-tables resuelve los índices contra la SELECCIÓN (getSelectionRangeIn*), no
  // contra `pos`: con el caret fuera de la tabla el comando no hace nada. Selección primero
  // (una tr solo de selección no suma paso de undo).
  editor.chain().setTextSelection(view.posAtDOM(cell, 0)).run()
  // `to` del comando = índice final; el borde de destino está corrido en uno si va después.
  const to = boundary > from ? boundary - 1 : boundary
  move({ from, to, select: false, pos: view.posAtDOM(cell, 0) })(view.state, view.dispatch)
}
