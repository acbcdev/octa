import type { Node } from "@tiptap/pm/model"
import { liftListItem } from "@tiptap/pm/schema-list"
import { EditorState, Selection, type Transaction } from "@tiptap/pm/state"
import type { ChainedCommands, Editor, Range } from "@tiptap/react"
import {
  CodeIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ListCollapseIcon,
  ListIcon,
  ListOrderedIcon,
  ListTodoIcon,
  QuoteIcon,
  TypeIcon,
  type LucideIcon,
} from "lucide-react"
import { CALLOUT_META } from "@/core/components/callout"
import { openDesplegable } from "@/core/components/desplegable"
import { isLive, isTable, type BlockTarget } from "@/core/components/blocks/block-tree"
import { NODE, type CalloutKind } from "@/core/lib/tiptap-markdown"

export type BlockTypeId =
  | "paragraph"
  | "heading1"
  | "heading2"
  | "heading3"
  | "bulletList"
  | "orderedList"
  | "taskList"
  | "blockquote"
  | "codeBlock"
  | "details"
  | "callout"

export type BlockType = {
  id: BlockTypeId
  label: string
  keywords: string
  icon: LucideIcon
  nodeType: string
  attrs?: Record<string, unknown>
  isActive: (editor: Editor) => boolean
  can: (editor: Editor, target?: BlockTarget) => boolean
  apply: (editor: Editor, target?: BlockTarget, options?: { deleteRange?: Range }) => boolean
}

// Rango de texto estrictamente dentro de `target`. Devuelve null para nodos hoja/atómicos o
// tablas (evita que TextSelection.between salte a un bloque vecino).
function textRangeOf(target: BlockTarget): { from: number; to: number } | null {
  const { node, pos } = target
  if (node.isAtom || node.isLeaf || isTable(node)) return null
  if (node.isTextblock) return { from: pos + 1, to: pos + node.nodeSize - 1 }
  let from: number | null = null
  let to: number | null = null
  node.descendants((child, relPos) => {
    if (!child.isTextblock) return true
    const start = pos + 1 + relPos + 1
    const end = pos + 1 + relPos + child.nodeSize - 1
    if (from === null) from = start
    to = end
    return false
  })
  if (from === null || to === null) return null
  return { from, to: Math.max(from, to) }
}

function isInside(doc: Node, pos: number, nodeName: string): boolean {
  const $pos = doc.resolve(pos)
  for (let d = $pos.depth; d >= 1; d--) {
    if ($pos.node(d).type.name === nodeName) return true
  }
  return false
}

// prosemirror-schema-list's liftOutOfList checks `tr.mapping.map(range.end)`, assuming a fresh
// `state.tr`. Inside a Tiptap chain after `deleteRange`, `tr` already has steps so `mapping.map`
// double-maps `range.end` and returns false. Running `liftListItem` against a fresh state from the
// current `tr.doc`/`tr.selection` and replaying its steps onto `tr` preserves a single transaction.
function liftListItemInChain(chain: ChainedCommands, itemTypeName: string) {
  return chain.command(({ state, tr }) => {
    const itemType = state.schema.nodes[itemTypeName]
    if (!itemType) return false
    const temp = EditorState.create({ doc: tr.doc, selection: tr.selection, schema: state.schema })
    let lifted: Transaction | undefined
    const ok = liftListItem(itemType)(temp, (nextTr) => {
      lifted = nextTr
    })
    if (!ok || !lifted) return false
    for (const step of lifted.steps) tr.step(step)
    tr.setSelection(Selection.fromJSON(tr.doc, lifted.selection.toJSON()))
    return true
  })
}

function unwrapWrappers(
  chain: ChainedCommands,
  doc: Node,
  pos: number,
  options?: { keep?: string; includeLists?: boolean },
) {
  const keep = options?.keep
  if (keep !== NODE.details && isInside(doc, pos, NODE.details)) chain.unsetDetails()
  if (keep !== NODE.callout && isInside(doc, pos, NODE.callout)) chain.lift(NODE.callout)
  if (keep !== "blockquote" && isInside(doc, pos, "blockquote")) chain.lift("blockquote")
  if (options?.includeLists) {
    if (isInside(doc, pos, "listItem")) liftListItemInChain(chain, "listItem")
    if (isInside(doc, pos, "taskItem")) liftListItemInChain(chain, "taskItem")
  }
  return chain
}

type Op = (
  chain: ChainedCommands,
  ctx: { editor: Editor; doc: Node; pos: number; dryRun: boolean },
) => ChainedCommands

function execute(
  editor: Editor,
  target: BlockTarget | undefined,
  dryRun: boolean,
  op: Op,
  options?: { deleteRange?: Range; after?: (editor: Editor) => void },
): boolean {
  let range: { from: number; to: number } | undefined
  if (target) {
    if (!isLive(editor.state.doc, target)) return false
    const resolved = textRangeOf(target)
    if (!resolved) return false
    range = resolved
  }
  const doc = editor.state.doc
  const deleteRange = options?.deleteRange
  const pos = range ? range.from : deleteRange ? deleteRange.from : editor.state.selection.$from.pos
  const chain = dryRun ? editor.can().chain() : editor.chain()
  if (range) chain.setTextSelection(range)
  if (!dryRun) chain.focus()
  if (deleteRange) chain.deleteRange(deleteRange)
  const ok = op(chain, { editor, doc, pos, dryRun }).run()
  if (ok && !dryRun) options?.after?.(editor)
  return ok
}

function calloutOp(kind: CalloutKind, mode: "toggle" | "set"): Op {
  return (chain, { doc, pos }) => {
    if (isInside(doc, pos, NODE.callout)) {
      return mode === "toggle"
        ? chain.lift(NODE.callout)
        : chain.updateAttributes(NODE.callout, { kind })
    }
    return unwrapWrappers(chain, doc, pos, { keep: NODE.callout, includeLists: true }).wrapIn(
      NODE.callout,
      { kind },
    )
  }
}

export function applyCallout(
  editor: Editor,
  kind: CalloutKind,
  options?: { target?: BlockTarget; deleteRange?: Range },
): boolean {
  if (!editor.schema.nodes[NODE.callout]) return false
  return execute(editor, options?.target, false, calloutOp(kind, "set"), {
    deleteRange: options?.deleteRange,
  })
}

function makeBlockType(
  spec: Omit<BlockType, "can" | "apply"> & {
    op: Op
    after?: (editor: Editor) => void
  },
): BlockType {
  const { op, after, ...meta } = spec
  return {
    ...meta,
    can: (editor, target) =>
      !!editor.schema.nodes[meta.nodeType] && execute(editor, target, true, op),
    apply: (editor, target, options) =>
      !!editor.schema.nodes[meta.nodeType] &&
      execute(editor, target, false, op, { deleteRange: options?.deleteRange, after }),
  }
}

export const BLOCK_TYPES: readonly BlockType[] = [
  makeBlockType({
    id: "paragraph",
    label: "Texto normal",
    keywords: "texto parrafo paragraph normal",
    icon: TypeIcon,
    nodeType: "paragraph",
    isActive: (ed) =>
      ed.isActive("paragraph") &&
      !ed.isActive("bulletList") &&
      !ed.isActive("orderedList") &&
      !ed.isActive("taskList") &&
      !ed.isActive("blockquote") &&
      !ed.isActive(NODE.callout) &&
      !ed.isActive(NODE.details),
    op: (chain, { doc, pos }) =>
      unwrapWrappers(chain, doc, pos, { includeLists: true }).setParagraph(),
  }),
  makeBlockType({
    id: "heading1",
    label: "Encabezado 1",
    keywords: "h1 titulo1 encabezado heading",
    icon: Heading1Icon,
    nodeType: "heading",
    attrs: { level: 1 },
    isActive: (ed) => ed.isActive("heading", { level: 1 }),
    op: (chain, { doc, pos }) => unwrapWrappers(chain, doc, pos).setHeading({ level: 1 }),
  }),
  makeBlockType({
    id: "heading2",
    label: "Encabezado 2",
    keywords: "h2 titulo2 encabezado heading",
    icon: Heading2Icon,
    nodeType: "heading",
    attrs: { level: 2 },
    isActive: (ed) => ed.isActive("heading", { level: 2 }),
    op: (chain, { doc, pos }) => unwrapWrappers(chain, doc, pos).setHeading({ level: 2 }),
  }),
  makeBlockType({
    id: "heading3",
    label: "Encabezado 3",
    keywords: "h3 titulo3 encabezado heading",
    icon: Heading3Icon,
    nodeType: "heading",
    attrs: { level: 3 },
    isActive: (ed) => ed.isActive("heading", { level: 3 }),
    op: (chain, { doc, pos }) => unwrapWrappers(chain, doc, pos).setHeading({ level: 3 }),
  }),
  makeBlockType({
    id: "bulletList",
    label: "Lista con viñetas",
    keywords: "bullet ul lista puntos vinetas",
    icon: ListIcon,
    nodeType: "bulletList",
    isActive: (ed) => ed.isActive("bulletList"),
    op: (chain, { doc, pos }) => unwrapWrappers(chain, doc, pos).toggleBulletList(),
  }),
  makeBlockType({
    id: "orderedList",
    label: "Lista numerada",
    keywords: "numerada ol ordered lista",
    icon: ListOrderedIcon,
    nodeType: "orderedList",
    isActive: (ed) => ed.isActive("orderedList"),
    op: (chain, { doc, pos }) => unwrapWrappers(chain, doc, pos).toggleOrderedList(),
  }),
  makeBlockType({
    id: "taskList",
    label: "Lista de tareas",
    keywords: "todo tarea tareas checkbox task pendiente",
    icon: ListTodoIcon,
    nodeType: "taskList",
    isActive: (ed) => ed.isActive("taskList"),
    op: (chain, { doc, pos }) => unwrapWrappers(chain, doc, pos).toggleTaskList(),
  }),
  makeBlockType({
    id: "blockquote",
    label: "Cita",
    keywords: "cita quote blockquote",
    icon: QuoteIcon,
    nodeType: "blockquote",
    isActive: (ed) => ed.isActive("blockquote"),
    op: (chain, { doc, pos }) =>
      isInside(doc, pos, "blockquote")
        ? chain.lift("blockquote")
        : unwrapWrappers(chain, doc, pos, { keep: "blockquote" }).toggleBlockquote(),
  }),
  makeBlockType({
    id: "codeBlock",
    label: "Bloque de código",
    keywords: "codigo code codeblock bloque",
    icon: CodeIcon,
    nodeType: "codeBlock",
    isActive: (ed) => ed.isActive("codeBlock"),
    op: (chain, { doc, pos }) =>
      isInside(doc, pos, "codeBlock")
        ? chain.toggleCodeBlock()
        : unwrapWrappers(chain, doc, pos).toggleCodeBlock(),
  }),
  makeBlockType({
    id: "details",
    label: "Desplegable",
    keywords: "desplegable details plegable colapsar",
    icon: ListCollapseIcon,
    nodeType: NODE.details,
    isActive: (ed) => ed.isActive(NODE.details),
    op: (chain, { doc, pos }) =>
      isInside(doc, pos, NODE.details)
        ? chain.unsetDetails()
        : unwrapWrappers(chain, doc, pos, { keep: NODE.details }).setDetails(),
    after: (editor) => {
      if (editor.isActive(NODE.details)) openDesplegable(editor)
    },
  }),
  makeBlockType({
    id: "callout",
    label: "Callout",
    keywords: "callout nota aviso tip",
    icon: CALLOUT_META.note.icon,
    nodeType: NODE.callout,
    isActive: (ed) => ed.isActive(NODE.callout),
    op: calloutOp("note", "toggle"),
  }),
]

// Bloques no convertibles (solo inserción / hoja) para el header del menú de bloque.
const EXTRA_BLOCK_LABELS: Record<string, string> = {
  horizontalRule: "Divisor",
  table: "Tabla",
  image: "Imagen",
  [NODE.blockMath]: "Ecuación en bloque",
}

function labelOf(node: Node): string | undefined {
  const match = BLOCK_TYPES.find((b) =>
    b.attrs
      ? node.type.name === b.nodeType &&
        Object.entries(b.attrs).every(([k, v]) => node.attrs[k] === v)
      : node.type.name === b.nodeType,
  )
  return match?.label ?? EXTRA_BLOCK_LABELS[node.type.name]
}

export function blockLabel(doc: Node, target: BlockTarget): string | undefined {
  return labelOf(target.node) ?? labelOf(doc.resolve(target.pos).parent)
}
