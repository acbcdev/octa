import { useEffect, useRef, useState } from "react"
import type { RefObject } from "react"
import { DragHandle } from "@tiptap/extension-drag-handle-react"
import type { Node } from "@tiptap/pm/model"
import { dropPoint } from "@tiptap/pm/transform"
import type { EditorView } from "@tiptap/pm/view"
import type { Editor } from "@tiptap/react"
import { GripVerticalIcon, PlusIcon } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/core/ui/dropdown-menu"
import { preventFocus } from "@/core/components/prevent-focus"
import type { RunAiEdit } from "@/core/components/ai-edit"
import { useAgentUi } from "@/agent/agent-ui"
import {
  NESTED_CONFIG,
  isBlockPart,
  isTable,
  type BlockTarget,
} from "@/core/components/blocks/block-tree"
import { insertBelow } from "@/core/components/blocks/block-ops"
import {
  addBlockSelection,
  extendBlockSelection,
  selectBlockForMenu,
  selectedBlocks,
} from "@/core/components/blocks/block-interaction"
import { blockMenu } from "@/core/components/blocks/block-menu"

const POSITION_CONFIG = { placement: "left", strategy: "absolute" } as const

type DropLine = { top: number; left: number; width: number }

function locateLine(
  view: EditorView,
  host: HTMLElement,
  clientX: number,
  clientY: number,
): DropLine | null {
  const coords = view.posAtCoords({ left: clientX, top: clientY })
  const slice = view.dragging?.slice
  if (!coords || !slice) return null
  const pos = dropPoint(view.state.doc, coords.pos, slice)
  if (pos == null) return null
  const $pos = view.state.doc.resolve(pos)
  const below = $pos.nodeAfter
  const dom = view.nodeDOM(below ? pos : pos - ($pos.nodeBefore?.nodeSize ?? 0))
  if (!(dom instanceof HTMLElement)) return null
  const hostBox = host.getBoundingClientRect()
  const box = dom.getBoundingClientRect()
  return {
    top: (below ? box.top : box.bottom) - hostBox.top - 1,
    left: box.left - hostBox.left,
    width: box.width,
  }
}

const blockLeft = (dom: HTMLElement) => {
  const left = dom.getBoundingClientRect().left
  if (dom.tagName !== "LI" || dom.dataset.type) return left
  const list = dom.parentElement!
  const topLevel = list.parentElement?.classList.contains("ProseMirror")
  return topLevel || list.tagName === "OL" ? list.getBoundingClientRect().left : left - 12
}

function firstLineRect(dom: HTMLElement): DOMRect {
  const walker = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    let box: DOMRect
    if (!(n instanceof Text)) {
      if (!(n as Element).classList.contains("ProseMirror-trailingBreak")) continue
      box = n.parentElement!.getBoundingClientRect()
    } else {
      const t = n
      if (!t.data.trim()) continue
      const range = document.createRange()
      range.setStart(t, 0)
      range.setEnd(t, Math.min(1, t.data.length))
      box = range.getBoundingClientRect()
    }
    if (box.height > 0) return new DOMRect(blockLeft(dom), box.top, box.width, box.height)
  }
  const box = (dom.querySelector("img") ?? dom).getBoundingClientRect()
  return new DOMRect(box.left, box.top, box.width, Math.min(box.height, 28))
}

function positionHandle(el: HTMLElement, ref: DOMRect, host: HTMLElement) {
  const hostBox = host.getBoundingClientRect()
  el.style.left = `${ref.left - hostBox.left - el.offsetWidth}px`
  el.style.top = `${ref.top + ref.height / 2 - hostBox.top - el.offsetHeight / 2}px`
}

function blockAtY(view: EditorView, y: number): BlockTarget | null {
  const doc = view.state.doc
  if (!doc.childCount) return null
  const firstDom = view.nodeDOM(0)
  const lastDom = view.nodeDOM(doc.content.size - doc.lastChild!.nodeSize)
  if (firstDom instanceof HTMLElement && lastDom instanceof HTMLElement) {
    const top = firstDom.getBoundingClientRect().top
    const bottom = lastDom.getBoundingClientRect().bottom
    if (y < top || y > bottom) return null
  }
  const pick = (parent: Node, basePos: number): BlockTarget | null => {
    let best: BlockTarget | null = null
    let bestDist = Infinity
    let pos = basePos
    for (let i = 0; i < parent.childCount; i++) {
      const child = parent.child(i)
      const dom = view.nodeDOM(pos)
      if (dom instanceof HTMLElement) {
        const box = dom.getBoundingClientRect()
        const dist = Math.max(box.top - y, y - box.bottom, 0)
        if (dist < bestDist) {
          bestDist = dist
          best =
            (child.firstChild?.isBlock && !isTable(child) ? pick(child, pos + 1) : null) ??
            (isBlockPart(child, parent, i === 0) ? null : { node: child, pos })
        }
      }
      pos += child.nodeSize
    }
    return best
  }
  return pick(view.state.doc, 0)
}

function useDropLine(editor: Editor, host: RefObject<HTMLElement | null>) {
  const [dragging, setDragging] = useState(false)
  const [line, setLine] = useState<DropLine | null>(null)
  useEffect(() => {
    if (!dragging || editor.isDestroyed) return
    const onDragOver = (e: DragEvent) => {
      e.preventDefault()
      if (!host.current) return
      setLine(locateLine(editor.view, host.current, e.clientX, e.clientY))
    }
    const clear = () => {
      setDragging(false)
      setLine(null)
    }
    const dom = editor.view.dom
    dom.addEventListener("dragover", onDragOver)
    document.addEventListener("dragend", clear)
    document.addEventListener("drop", clear)
    return () => {
      dom.removeEventListener("dragover", onDragOver)
      document.removeEventListener("dragend", clear)
      document.removeEventListener("drop", clear)
    }
  }, [dragging, editor, host])
  return { dragging, line, startDrag: () => setDragging(true) }
}

function useHandleVisibility(
  editor: Editor,
  host: RefObject<HTMLElement | null>,
  target: RefObject<BlockTarget | null>,
  menuOpenRef: RefObject<boolean>,
) {
  useEffect(() => {
    if (editor.isDestroyed) return
    const hide = () => {
      if (menuOpenRef.current) return
      const el = document.querySelector<HTMLElement>(".block-drag-handle")
      if (el) {
        el.style.visibility = "hidden"
        el.style.pointerEvents = "none"
      }
    }
    const onMove = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      if (!t || editor.isDestroyed) return
      if (editor.view.dom.contains(t)) return
      if (t.closest(".block-drag-handle")) return
      const domBox = editor.view.dom.getBoundingClientRect()
      const h = host.current
      if (!h || menuOpenRef.current) return
      if (e.clientX >= domBox.left || "resizeOverlay" in t.dataset) {
        hide()
        return
      }
      const block = blockAtY(editor.view, e.clientY)
      if (!block) {
        hide()
        return
      }
      target.current = block
      const el = h.querySelector<HTMLElement>(".block-drag-handle")
      const dom = editor.view.nodeDOM(block.pos)
      if (!el || !(dom instanceof HTMLElement)) return
      el.style.visibility = ""
      el.style.pointerEvents = "auto"
      positionHandle(el, firstLineRect(dom), h)
    }
    document.addEventListener("mousemove", onMove)
    document.addEventListener("scroll", hide, true)
    return () => {
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("scroll", hide, true)
    }
    // menuOpen vive en menuOpenRef (no re-suscribir por cada toggle del menú).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, host])
}

const btnCls =
  "pointer-events-auto grid size-7 cursor-grab place-items-center rounded-md border border-popover bg-popover text-fg-secondary shadow-sm hover:bg-muted hover:text-foreground active:cursor-grabbing"

export function BlockGutter({
  editor,
  host,
  runAi,
}: {
  editor: Editor
  host: RefObject<HTMLElement | null>
  runAi: RunAiEdit
}) {
  const target = useRef<BlockTarget | null>(null)
  const { dragging, line, startDrag } = useDropLine(editor, host)
  const [menuOpen, setMenuOpen] = useState(false)
  const { openSettings, ask } = useAgentUi()
  const menuOpenRef = useRef(false)
  useEffect(() => {
    menuOpenRef.current = menuOpen
  }, [menuOpen])

  const innerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const wrap = innerRef.current?.parentElement
    if (!wrap) return
    const onMouseDown = (e: MouseEvent) => {
      if (e.target === wrap) e.preventDefault()
    }
    wrap.addEventListener("mousedown", onMouseDown)
    return () => wrap.removeEventListener("mousedown", onMouseDown)
  }, [])

  useHandleVisibility(editor, host, target, menuOpenRef)

  function changeMenuOpen(open: boolean) {
    setMenuOpen(open)
    if (!editor.isDestroyed) {
      editor.view.dispatch(editor.view.state.tr.setMeta("lockDragHandle", open))
    }
  }

  return (
    <>
      <DragHandle
        editor={editor}
        className="block-drag-handle"
        nested={NESTED_CONFIG}
        computePositionConfig={POSITION_CONFIG}
        onNodeChange={({ node, pos }) => {
          target.current = node && pos >= 0 ? { node, pos } : null
        }}
        getReferencedVirtualElement={() => {
          const t = target.current
          if (!t) return null
          const dom = editor.view.nodeDOM(t.pos)
          if (!(dom instanceof HTMLElement)) return null
          const rect = firstLineRect(dom)
          return { getBoundingClientRect: () => rect }
        }}
        onElementDragStart={startDrag}
      >
        <div ref={innerRef} className="flex items-center gap-0.5 pr-2">
          <button
            type="button"
            data-testid="block-add"
            aria-label="Añadir bloque"
            className={btnCls}
            onMouseDown={preventFocus}
            onDragStart={(e) => e.preventDefault()}
            onClick={() => target.current && insertBelow(editor, target.current)}
          >
            <PlusIcon className="size-4.5" />
          </button>

          <DropdownMenu open={menuOpen} onOpenChange={changeMenuOpen}>
            <DropdownMenuTrigger asChild>
              <span className="inline-flex" onPointerDownCapture={(e) => e.stopPropagation()}>
                <span
                  role="button"
                  tabIndex={0}
                  data-testid="block-handle"
                  aria-label="Menú de bloque"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  draggable={!menuOpen}
                  className={btnCls}
                  onMouseDown={(e) => {
                    if (!e.shiftKey || !target.current) return
                    extendBlockSelection(editor, target.current)
                    setTimeout(() => editor.view.focus(), 0)
                  }}
                  onClick={(e) => {
                    const block = target.current
                    const mod = e.metaKey || e.ctrlKey
                    if (block) {
                      if (mod) addBlockSelection(editor, block)
                      else selectBlockForMenu(editor, block)
                    }
                    if (mod) return editor.view.focus()
                    setMenuOpen((open) => !open)
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " " && e.key !== "ArrowDown") return
                    e.preventDefault()
                    e.stopPropagation()
                    if (!menuOpen) changeMenuOpen(true)
                  }}
                >
                  <GripVerticalIcon className="size-4.5" />
                </span>
              </span>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="min-w-44"
              onCloseAutoFocus={(e) => {
                e.preventDefault()
                if (!editor.isDestroyed) editor.view.focus()
              }}
            >
              {target.current
                ? blockMenu(
                    target.current,
                    editor,
                    runAi,
                    openSettings,
                    ask,
                    selectedBlocks(editor.state),
                  )
                : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </DragHandle>

      {dragging && (
        <div className="absolute inset-0 z-20 pointer-events-none">
          {line && (
            <>
              <div
                data-testid="drop-dot"
                className="absolute size-2 rounded-dot bg-foreground"
                style={{ top: line.top - 3, left: line.left - 3 }}
              />
              <div
                data-testid="drop-line"
                className="absolute rounded-dot bg-foreground"
                style={{
                  top: line.top,
                  left: line.left,
                  width: line.width,
                  height: 2,
                }}
              />
            </>
          )}
        </div>
      )}
    </>
  )
}
