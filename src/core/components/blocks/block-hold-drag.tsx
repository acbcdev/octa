import { useEffect, useRef, useState } from "react"
import type { RefObject } from "react"
import { GripVerticalIcon } from "lucide-react"
import { useEditorState, type Editor } from "@tiptap/react"
import { currentBlock, type BlockTarget } from "@/core/components/blocks/block-tree"
import {
  dropSlots,
  moveBlock,
  selectBlockAt,
  type DropSlot,
} from "@/core/components/blocks/block-ops"
import { setBlockDim } from "@/core/components/blocks/block-interaction"
import { BlockBar, BlockSheet } from "@/core/components/blocks/block-touch-ui"
import { trackPointer } from "@/core/lib/track-pointer"

const HOLD_MS = 350
const MOVE_SLOP = 8
const EDGE = 110

function useHoldDrag(
  editor: Editor,
  host: RefObject<HTMLElement | null>,
  { touch = false, onHold }: { touch?: boolean; onHold?: () => void } = {},
) {
  const [dragging, setDragging] = useState(false)
  const lineRef = useRef<HTMLDivElement>(null)

  function beginDrag(b: BlockTarget, y0: number, onEnd: (moved: boolean) => void) {
    const src = editor.view.nodeDOM(b.pos)
    const tiptapHost = editor.view.dom.parentElement
    const scroller = editor.view.dom.closest("main")
    if (!(src instanceof HTMLElement)) return onEnd(false)
    const bEnd = b.pos + b.node.nodeSize
    const slots = dropSlots(editor, b)
    const r = src.getBoundingClientRect()

    const clone = src.cloneNode(true) as HTMLElement
    clone.classList.add("ProseMirror-selectednoderange")
    clone.style.margin = "0"
    const ghost = document.createElement("div")
    ghost.className = "tiptap-host"
    const pm = ghost.appendChild(document.createElement("div"))
    pm.className = "ProseMirror"
    pm.style.fontSize = getComputedStyle(editor.view.dom).fontSize
    pm.appendChild(document.createElement("div")).appendChild(clone)
    Object.assign(ghost.style, {
      position: "fixed",
      left: `${r.left}px`,
      width: `${r.width}px`,
      top: `${r.top}px`,
      zIndex: "60",
      pointerEvents: "none",
    })
    document.body.appendChild(ghost)

    setBlockDim(editor.view, b.pos)
    navigator.vibrate?.(10)
    setDragging(true)
    if (!touch) {
      editor.view.dom.blur()
      tiptapHost?.setAttribute("data-hold-drag", "")
    }

    const grab = y0 - r.top
    let y = y0
    let target: DropSlot | null = null
    let moved = false
    let raf = 0

    const locate = () => {
      let best = Infinity
      let edge = 0
      let box: DOMRect | undefined
      target = null
      for (const slot of slots) {
        const rect = slot.dom.getBoundingClientRect()
        const at = slot.after ? rect.bottom : rect.top
        if (!rect.height || Math.abs(y - at) >= best) continue
        best = Math.abs(y - at)
        edge = at
        box = rect
        target = slot
      }
      const el = lineRef.current
      if (!el) return
      const hostBox = host.current?.getBoundingClientRect()
      const noop = !box || !target || !hostBox || (target.pos >= b.pos && target.pos <= bEnd)
      el.style.display = noop ? "none" : "block"
      if (!noop && box && hostBox) {
        // Coordenadas relativas al host (ADR 0007): funciona también dentro de NoteDialog.
        el.style.top = `${edge - hostBox.top - 1}px`
        el.style.left = `${box.left - hostBox.left}px`
        el.style.width = `${box.width}px`
      }
    }
    const tick = () => {
      if (scroller && y < EDGE) scroller.scrollTop -= 12
      else if (scroller && y > window.innerHeight - EDGE) scroller.scrollTop += 12
      ghost.style.top = `${y - grab}px`
      locate()
      raf = requestAnimationFrame(tick)
    }
    tick()

    const move = (e: PointerEvent) => {
      y = e.clientY
      if (Math.abs(y - y0) > MOVE_SLOP) moved = true
    }
    const noScroll = (e: TouchEvent) => e.preventDefault()
    const end = () => {
      cancelAnimationFrame(raf)
      stop()
      document.removeEventListener("touchmove", noScroll)
      ghost.remove()
      setBlockDim(editor.view, null)
      setDragging(false)
      tiptapHost?.removeAttribute("data-hold-drag")
      locate()
      if (moved && target) moveBlock(editor, b, target.pos)
      if (!touch) editor.view.focus()
      onEnd(moved)
    }
    const stop = trackPointer(document, { move, up: end, cancel: end })
    document.addEventListener("touchmove", noScroll, { passive: false })
  }

  useEffect(() => {
    if (editor.isDestroyed) return
    const dom = editor.view.dom
    let timer: ReturnType<typeof setTimeout> | undefined
    let x0 = 0
    let y0 = 0
    const cancel = () => clearTimeout(timer)
    const down = (e: PointerEvent) => {
      x0 = e.clientX
      y0 = e.clientY
      cancel()
      const plain =
        e.pointerType === "mouse" && !e.button && !e.shiftKey && !e.metaKey && !e.ctrlKey
      if (!touch && (!plain || (e.target as Element).closest("[data-resize-handle]"))) return
      if ((e.target as Element).closest("button,[role=combobox]")) return
      timer = setTimeout(() => {
        if (!selectBlockAt(editor, x0, y0)) return
        const c = currentBlock(editor)
        if (c) beginDrag(c, y0, (moved) => !moved && onHold?.())
      }, HOLD_MS)
    }
    const move = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) > MOVE_SLOP) cancel()
    }
    const blockContextMenu = (e: Event) => touch && e.preventDefault()
    dom.addEventListener("pointerdown", down)
    dom.addEventListener("pointermove", move)
    dom.addEventListener("pointerup", cancel)
    dom.addEventListener("pointercancel", cancel)
    dom.addEventListener("contextmenu", blockContextMenu)
    return () => {
      cancel()
      dom.removeEventListener("pointerdown", down)
      dom.removeEventListener("pointermove", move)
      dom.removeEventListener("pointerup", cancel)
      dom.removeEventListener("pointercancel", cancel)
      dom.removeEventListener("contextmenu", blockContextMenu)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])

  const line = dragging && (
    <div
      ref={lineRef}
      data-testid="hold-drop-line"
      className="pointer-events-none absolute z-50 hidden h-0.5 rounded-dot bg-foreground"
    />
  )
  return { beginDrag, dragging, line }
}

export function BlockHoldDrag({
  editor,
  host,
}: {
  editor: Editor
  host: RefObject<HTMLElement | null>
}) {
  const { line } = useHoldDrag(editor, host)
  return <>{line}</>
}

export function BlockTouch({
  editor,
  host,
}: {
  editor: Editor
  host: RefObject<HTMLElement | null>
}) {
  const focused = useEditorState({ editor, selector: ({ editor: ed }) => ed.isFocused })
  const [open, setOpen] = useState(false)
  const { beginDrag, dragging, line } = useHoldDrag(editor, host, {
    touch: true,
    onHold: () => setOpen(true),
  })
  const [handleY, setHandleY] = useState<number | null>(null)

  useEffect(() => {
    document.body.toggleAttribute("data-editing", focused)
    return () => document.body.removeAttribute("data-editing")
  }, [focused])

  useEffect(() => {
    if (editor.isDestroyed) return
    const place = () => {
      const c = currentBlock(editor)
      if (!c) return setHandleY(null)
      const r = editor.view.coordsAtPos(c.pos + 1)
      setHandleY((r.top + r.bottom) / 2)
    }
    place()
    editor.on("selectionUpdate", place)
    editor.on("transaction", place)
    const scroller = editor.view.dom.closest("main")
    scroller?.addEventListener("scroll", place, { passive: true })
    return () => {
      editor.off("selectionUpdate", place)
      editor.off("transaction", place)
      scroller?.removeEventListener("scroll", place)
    }
  }, [editor])

  function onHandleDown(e: React.PointerEvent) {
    e.preventDefault()
    const x0 = e.clientX
    const y0 = e.clientY
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < MOVE_SLOP) return
      stop()
      const c = currentBlock(editor)
      if (c) beginDrag(c, ev.clientY, () => {})
    }
    const up = () => {
      stop()
      setOpen(true)
    }
    const stop = trackPointer(document, { move, up })
  }

  return (
    <>
      {focused && <BlockBar editor={editor} />}
      {(focused || open) && handleY !== null && !dragging && (
        <button
          aria-label="Acciones del bloque: tocar para el menú, arrastrar para mover"
          onPointerDown={onHandleDown}
          style={{ top: handleY - 22 }}
          className="fixed right-0 z-30 grid h-11 w-9 touch-none place-items-center rounded-l-xl border border-r-0 bg-popover text-muted-foreground shadow-sm"
        >
          <GripVerticalIcon className="size-5" />
        </button>
      )}
      {line}
      <BlockSheet editor={editor} open={open} onClose={() => setOpen(false)} />
    </>
  )
}
