import { Extension } from "@tiptap/react"
import type { Editor } from "@tiptap/react"
import { NodeRange, NodeRangeSelection } from "@tiptap/extension-node-range"
import { Fragment, Slice } from "@tiptap/pm/model"
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state"
import type { EditorState, Transaction } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import type { EditorView } from "@tiptap/pm/view"
import {
  blockAround,
  isLive,
  topmostBlocks,
  type BlockTarget,
} from "@/core/components/blocks/block-tree"
import {
  captureFlip,
  duplicateBlocks,
  removeBlocks,
  takeFlipSnapshot,
} from "@/core/components/blocks/block-ops"

// Estado único en ProseMirror para Selección de bloque (contigua y no contigua) + hold-drag dim.
// Privado al módulo: fuera de `blocks/` solo salen `isBlockDragging` y `collapseBlockSelection`.
type BlockState = {
  selected: number[]
  dimPos: number | null
}

type BlockAction =
  | { type: "add"; pos: number }
  | { type: "replace"; pos: number }
  | { type: "keep"; pos: number }
  | { type: "dim"; pos: number | null }

const blockKey = new PluginKey<BlockState>("blockInteraction")

const uniqueSorted = (positions: number[]) =>
  Array.from(new Set(positions)).toSorted((a, b) => a - b)

function rangesOf(sel: NodeRangeSelection): number[] {
  return uniqueSorted(sel.ranges.flatMap((r) => (r.$from.nodeAfter ? [r.$from.pos] : [])))
}

function mapPositions(
  tr: Transaction,
  positions: number[],
  oldState: EditorState,
  newState: EditorState,
) {
  const mapped: number[] = []
  for (const p of positions) {
    const res = tr.mapping.mapResult(p, 1)
    if (res.deleted) continue
    const oldNode = oldState.doc.nodeAt(p)
    const nextNode = newState.doc.nodeAt(res.pos)
    if (nextNode && (!oldNode || nextNode.eq(oldNode))) mapped.push(res.pos)
  }
  return uniqueSorted(mapped)
}

function applyBlockState(
  tr: Transaction,
  prev: BlockState,
  oldState: EditorState,
  newState: EditorState,
): BlockState {
  const action = tr.getMeta(blockKey) as BlockAction | undefined
  let dimPos = prev.dimPos
  if (action?.type === "dim") {
    dimPos = action.pos
  } else if (dimPos != null && tr.docChanged) {
    const mapped = tr.mapping.mapResult(dimPos, 1)
    dimPos = mapped.deleted ? null : mapped.pos
  }

  let selected = prev.selected
  if (action?.type === "add") {
    const base = tr.docChanged ? mapPositions(tr, prev.selected, oldState, newState) : prev.selected
    selected = uniqueSorted([...base, action.pos])
  } else if (action?.type === "replace") {
    selected = [action.pos]
  } else if (action?.type === "keep") {
    const base = tr.docChanged ? mapPositions(tr, prev.selected, oldState, newState) : prev.selected
    selected = base.includes(action.pos) ? base : [action.pos]
  } else if (tr.selectionSet) {
    selected = newState.selection instanceof NodeRangeSelection ? rangesOf(newState.selection) : []
  } else if (tr.docChanged && prev.selected.length) {
    selected = mapPositions(tr, prev.selected, oldState, newState)
  }

  if (selected === prev.selected && dimPos === prev.dimPos) return prev
  return { selected, dimPos }
}

// ── Public helpers ───────────────────────────────────────────────────────────

export function isBlockDragging(state: EditorState): boolean {
  return blockKey.getState(state)?.dimPos != null
}

// Selección de bloque (contigua o no contigua) → selección de texto al inicio del rango.
export function collapseBlockSelection(view: EditorView): boolean {
  const { state } = view
  const sel = state.selection
  const positions = blockKey.getState(state)?.selected ?? []
  if (!(sel instanceof NodeRangeSelection) && !positions.length) return false
  const $from = sel instanceof NodeRangeSelection ? sel.$from : state.doc.resolve(positions[0])
  view.dispatch(state.tr.setSelection(TextSelection.near($from)))
  return true
}

// ── Internal helpers for sibling files in `blocks/` ──────────────────────────

export function selectedBlocks(state: EditorState): BlockTarget[] {
  const positions = blockKey.getState(state)?.selected ?? []
  const out: BlockTarget[] = []
  for (const pos of positions) {
    const node = state.doc.nodeAt(pos)
    if (node) out.push({ pos, node })
  }
  return out
}

function dispatchBlockRange(editor: Editor, t: BlockTarget, action: BlockAction) {
  if (!isLive(editor.state.doc, t)) return
  const { doc } = editor.state
  // Profundidad explícita: con anchor/head en los bordes del nodo NodeRange infiere un nivel de
  // menos y, en un sub-bloque, seleccionaba el contenedor entero (cuerpo del Desplegable, lista).
  editor.view.dispatch(
    editor.view.state.tr
      .setSelection(
        NodeRangeSelection.create(doc, t.pos, t.pos + t.node.nodeSize, doc.resolve(t.pos).depth),
      )
      .setMeta(blockKey, action),
  )
}

// Mod+click en ⋮⋮: agrega el bloque al conjunto (idempotente).
export function addBlockSelection(editor: Editor, t: BlockTarget) {
  dispatchBlockRange(editor, t, { type: "add", pos: t.pos })
}

// Click simple en ⋮⋮: si cae fuera del conjunto reemplaza; si cae dentro lo conserva.
export function selectBlockForMenu(editor: Editor, t: BlockTarget) {
  const selected = blockKey.getState(editor.state)?.selected ?? []
  const inside = selected.includes(t.pos)
  dispatchBlockRange(editor, t, { type: inside ? "keep" : "replace", pos: t.pos })
}

// Shift+mousedown en ⋮⋮: extiende el rango contiguo desde el anchor actual hasta cubrir el bloque.
export function extendBlockSelection(editor: Editor, t: BlockTarget) {
  if (!isLive(editor.state.doc, t)) return
  const { doc } = editor.state
  const anchor = editor.state.selection.anchor
  editor.view.dispatch(
    editor.view.state.tr.setSelection(
      NodeRangeSelection.create(doc, anchor, t.pos + t.node.nodeSize),
    ),
  )
  editor.view.focus()
}

export function setBlockDim(view: EditorView, pos: number | null) {
  view.dispatch(view.state.tr.setMeta(blockKey, { type: "dim", pos } satisfies BlockAction))
}

// ── Internal ProseMirror plugins ─────────────────────────────────────────────

const hasBlockSel = (state: EditorState) =>
  (blockKey.getState(state)?.selected.length ?? 0) > 0 ||
  state.selection instanceof NodeRangeSelection

function handleBlockClipboard(view: EditorView, event: ClipboardEvent, cut: boolean): boolean {
  const blocks = topmostBlocks(selectedBlocks(view.state))
  if (!blocks.length || !event.clipboardData) return false
  const slice = new Slice(Fragment.from(blocks.map((b) => b.node)), 0, 0)
  const { dom, text } = view.serializeForClipboard(slice)
  event.preventDefault()
  event.clipboardData.clearData()
  event.clipboardData.setData("text/html", dom.innerHTML)
  event.clipboardData.setData("text/plain", text)
  if (cut) removeBlocks(view, blocks, false)
  return true
}

function createStatePlugin() {
  return new Plugin<BlockState>({
    key: blockKey,
    state: {
      init: (_config, instance) => ({
        selected:
          instance.selection instanceof NodeRangeSelection ? rangesOf(instance.selection) : [],
        dimPos: null,
      }),
      apply: applyBlockState,
    },
    props: {
      decorations(state) {
        const ps = blockKey.getState(state)
        if (!ps) return DecorationSet.empty
        const decos: Decoration[] = []
        const { doc } = state
        for (const pos of ps.selected) {
          const node = doc.nodeAt(pos)
          if (node) {
            decos.push(
              Decoration.node(pos, pos + node.nodeSize, {
                class: "ProseMirror-selectednoderange",
              }),
            )
          }
        }
        if (ps.dimPos != null) {
          const node = doc.nodeAt(ps.dimPos)
          if (node) {
            decos.push(
              Decoration.node(ps.dimPos, ps.dimPos + node.nodeSize, {
                style: "opacity: 0.25",
              }),
            )
          }
        }
        return decos.length ? DecorationSet.create(doc, decos) : DecorationSet.empty
      },
      handleKeyDown: (view, event) =>
        hasBlockSel(view.state) && event.key.length === 1 && !event.metaKey && !event.ctrlKey,
      handleDOMEvents: {
        beforeinput: (view, event) => {
          if (!hasBlockSel(view.state) || !/^insert(Text|ReplacementText)$/.test(event.inputType)) {
            return false
          }
          event.preventDefault()
          return true
        },
        compositionstart: (view) => {
          collapseBlockSelection(view)
          return false
        },
        copy: (view, event) => handleBlockClipboard(view, event, false),
        cut: (view, event) => handleBlockClipboard(view, event, true),
      },
    },
  })
}

// Promoción por cruce: con el botón apretado, si la selección de texto sale del bloque de origen
// se reemplaza por un NodeRangeSelection sin depth. Si el head vuelve al bloque del ancla,
// TextSelection anclada en el ancla original. Dentro de una tabla no se promueve.
function createCrossBlockPlugin() {
  let down = false
  let anchor: number | null = null
  const release = () => {
    down = false
  }
  return new Plugin({
    view: () => {
      document.addEventListener("mouseup", release)
      return { destroy: () => document.removeEventListener("mouseup", release) }
    },
    props: {
      handleDOMEvents: {
        mousedown: () => {
          down = true
          anchor = null
          return false
        },
        dragstart: () => {
          down = false
          return false
        },
      },
    },
    appendTransaction: (trs, _old, state) => {
      const sel = state.selection
      if (!down || !trs.some((t) => t.selectionSet) || !(sel instanceof TextSelection)) {
        return null
      }
      anchor ??= sel.anchor
      const { doc, tr } = state
      const $a = doc.resolve(anchor)
      if ($a.sameParent(sel.$head)) {
        if (sel.anchor === anchor) return null
        return tr.setSelection(TextSelection.create(doc, anchor, sel.head))
      }
      for (let d = $a.sharedDepth(sel.head); d > 0; d--) {
        if ($a.node(d).type.spec.tableRole) return null
      }
      return tr.setSelection(NodeRangeSelection.create(doc, anchor, sel.head))
    },
  })
}

// FLIP al soltar un bloque (drag nativo HTML5 y moveBlock): solo `transform` (compositor).
const FLIP_MS = 180

function createFlipPlugin() {
  const slide = (el: Element, from: number) => {
    const dy = from - el.getBoundingClientRect().top
    if (Math.abs(dy) < 1) return
    el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], {
      duration: FLIP_MS,
      easing: "ease-out",
    })
  }
  return new Plugin({
    props: {
      handleDOMEvents: {
        drop: (view) => {
          captureFlip(view)
          return false
        },
      },
    },
    view: (view) => ({
      update: () => {
        const snap = takeFlipSnapshot(view)
        if (!snap) return
        const now = new Set(Array.from(view.dom.children))
        const gone = [...snap].filter(([el]) => !now.has(el)).map(([, top]) => top)
        let i = 0
        for (const el of now) {
          const from = snap.get(el) ?? gone[i++]
          if (from !== undefined) slide(el, from)
        }
      },
    }),
  })
}

// ── Public Tiptap Extension ──────────────────────────────────────────────────

export const BlockInteraction = Extension.create({
  name: "blockInteraction",
  addExtensions() {
    return [NodeRange]
  },
  addKeyboardShortcuts() {
    const deleteSelected = ({ editor }: { editor: Editor }) => {
      const blocks = selectedBlocks(editor.state)
      if (!blocks.length) return false
      return removeBlocks(editor.view, blocks, false)
    }
    return {
      Backspace: deleteSelected,
      Delete: deleteSelected,
      // ⌘D (Notion): duplica la Selección de bloque (contigua o no contigua), o con caret el
      // bloque que lo contiene. true siempre: nunca abre el bookmark.
      "Mod-d": ({ editor }) => {
        const blocks = selectedBlocks(editor.state)
        if (blocks.length) {
          duplicateBlocks(editor.view, blocks)
          return true
        }
        const b = blockAround(editor.state.selection.$from)
        if (b) duplicateBlocks(editor.view, [b])
        return true
      },
    }
  },
  addProseMirrorPlugins() {
    return [createStatePlugin(), createCrossBlockPlugin(), createFlipPlugin()]
  },
})
