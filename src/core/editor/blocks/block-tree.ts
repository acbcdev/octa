import type { NestedOptions } from "@tiptap/extension-drag-handle"
import type { Node, ResolvedPos } from "@tiptap/pm/model"
import type { Editor } from "@tiptap/react"
import { NODE } from "@/core/lib/tiptap-markdown"

export type BlockTarget = { node: Node; pos: number }

// Predicado único de tabla: todas las capas (gutter hover, blockAround, allBlocks, dropSlots,
// NESTED_CONFIG, CrossBlockSelect) comparten este check.
export const isTable = (node: Node) => node.type.spec.tableRole === "table"

// Modelo Notion: un bloque tiene sub-bloques. La PRIMERA línea de un contenedor es el contenedor
// (título del Desplegable, primer párrafo de ítem / cita / callout); todo lo demás adentro es un
// sub-bloque con asa propia. "Parte" = estructura que nunca es target: esa primera línea, el
// summary/content del Desplegable y el wrapper de lista (el bloque es el ítem).
const HEADED = new Set(["listItem", "taskItem", "blockquote", NODE.callout])
export const isBlockPart = (node: Node, parent: Node | null, isFirst: boolean) =>
  node.type.name === NODE.detailsSummary ||
  node.type.name === NODE.detailsContent ||
  node.type.name.endsWith("List") ||
  (isFirst && !!parent && HEADED.has(parent.type.name))

// edgeDetection "none": el default del plugin ("left") le regala el hover al PADRE a <12px del
// borde izquierdo/superior del bloque anidado — justo el camino del mouse hacia el asa.
export const NESTED_CONFIG: NestedOptions = {
  edgeDetection: "none",
  rules: [
    {
      id: "blockParts",
      evaluate: ({ node, parent, isFirst }) => (isBlockPart(node, parent, isFirst) ? 1000 : 0),
    },
    {
      // Adentro de una tabla manda TableHoverControls (⋯ y grips): la tabla es UN bloque.
      id: "insideTable",
      evaluate: ({ node, $pos }) => {
        for (let d = 1; d <= $pos.depth; d++) {
          const n = $pos.node(d)
          if (n !== node && isTable(n)) return 1000
        }
        return 0
      },
    },
  ],
}

// El target sigue siendo ese bloque en el doc vivo: un undo o una edición externa puede cambiarlo
// entre que se capturó y la acción.
export const isLive = (doc: Node, t: BlockTarget) => !!doc.nodeAt(t.pos)?.eq(t.node)

export function blockAround($pos: ResolvedPos): BlockTarget | null {
  let hit: BlockTarget | null = null
  for (let d = 1; d <= $pos.depth; d++) {
    const node = $pos.node(d)
    if (!isBlockPart(node, $pos.node(d - 1), $pos.index(d - 1) === 0))
      hit = { node, pos: $pos.before(d) }
    if (isTable(node)) break
  }
  return hit
}

export const currentBlock = (e: Editor) => blockAround(e.state.selection.$from)

// Todos los bloques del doc, padres antes que sus sub-bloques.
export function allBlocks(doc: Node): BlockTarget[] {
  const out: BlockTarget[] = []
  const walk = (parent: Node, start: number) =>
    parent.forEach((node, offset, i) => {
      const pos = start + offset
      if (!isBlockPart(node, parent, i === 0)) out.push({ node, pos })
      if (!isTable(node) && node.firstChild?.isBlock) walk(node, pos + 1)
    })
  walk(doc, 0)
  return out
}

// Ordena por posición en el doc, deduplica y descarta bloques contenidos dentro de otro
// seleccionado (p.ej. contenedor + hijo): evita borrar/duplicar/copiar dos veces.
export function topmostBlocks(targets: BlockTarget[]): BlockTarget[] {
  const sorted = targets.toSorted((a, b) => a.pos - b.pos)
  const out: BlockTarget[] = []
  let lastEnd = -1
  for (const b of sorted) {
    if (b.pos < lastEnd) continue
    out.push(b)
    lastEnd = b.pos + b.node.nodeSize
  }
  return out
}
