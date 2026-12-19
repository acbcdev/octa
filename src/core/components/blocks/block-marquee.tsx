import { useEffect, useState } from "react"
import type { RefObject } from "react"
import { createPortal } from "react-dom"
import type { Editor } from "@tiptap/react"
import { NodeRangeSelection } from "@tiptap/extension-node-range"
import { collapseBlockSelection } from "@/core/components/blocks/block-interaction"

const THRESHOLD = 4
const EDGE = 40
const STEP = 12

type Rect = { left: number; top: number; right: number; bottom: number }

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p
  }
  return null
}

function selectBlocks(editor: Editor, rect: Rect) {
  const { view } = editor
  let from = -1
  let to = -1
  view.state.doc.forEach((node, offset) => {
    const dom = view.nodeDOM(offset)
    if (!(dom instanceof HTMLElement)) return
    const box = dom.getBoundingClientRect()
    if (
      box.bottom < rect.top ||
      box.top > rect.bottom ||
      box.right < rect.left ||
      box.left > rect.right
    )
      return
    if (from < 0) from = offset
    to = offset + node.nodeSize
  })
  const { doc, tr } = view.state
  if (from >= 0) view.dispatch(tr.setSelection(NodeRangeSelection.create(doc, from, to, 0)))
  else collapseBlockSelection(view)
}

function listenForMarquee(
  editor: Editor,
  host: RefObject<HTMLElement | null>,
  setRect: (rect: Rect | null) => void,
) {
  if (editor.isDestroyed) return () => {}
  let stopDrag: (() => void) | null = null
  let clickTimeout: number | undefined
  const stopClick = (e: Event) => e.stopPropagation()
  const onDown = (e: MouseEvent) => {
    const hostEl = host.current
    const target = e.target
    if (e.button !== 0 || !hostEl || !(target instanceof Element) || editor.isDestroyed) return
    const dom = editor.view.dom
    if (!target.contains(hostEl) && !hostEl.contains(target)) return
    if (dom.contains(target) && target !== dom) return
    if (target.closest("button, a, input, textarea, select, .block-drag-handle")) return
    const scroller = scrollParent(hostEl)
    if (!(scroller ?? document.body).contains(target)) return
    if (e.clientY < hostEl.getBoundingClientRect().top) return
    e.preventDefault()
    stopDrag?.()

    const scrollTop = () => scroller?.scrollTop ?? 0
    const startX = e.clientX
    const startYContent = e.clientY + scrollTop()
    let pointerX = startX
    let pointerY = e.clientY
    let active = false
    let raf = 0
    const update = () => {
      const startY = startYContent - scrollTop()
      const next = {
        left: Math.min(startX, pointerX),
        top: Math.min(startY, pointerY),
        right: Math.max(startX, pointerX),
        bottom: Math.max(startY, pointerY),
      }
      setRect(next)
      selectBlocks(editor, next)
    }
    const edgeDir = () => {
      if (!scroller) return 0
      const box = scroller.getBoundingClientRect()
      return pointerY <= box.top + EDGE ? -1 : pointerY >= box.bottom - EDGE ? 1 : 0
    }
    const tick = () => {
      raf = 0
      const dir = edgeDir()
      if (!dir || !scroller) return
      scroller.scrollTop += dir * STEP
      update()
      raf = requestAnimationFrame(tick)
    }
    const onMove = (ev: MouseEvent) => {
      if (!active && Math.hypot(ev.clientX - startX, ev.clientY - e.clientY) < THRESHOLD) return
      if (!active) editor.view.focus()
      active = true
      pointerX = ev.clientX
      pointerY = ev.clientY
      update()
      if (!raf && edgeDir()) raf = requestAnimationFrame(tick)
    }
    const onUp = () => {
      stopDrag?.()
      setRect(null)
      if (!active) return
      window.addEventListener("click", stopClick, { capture: true, once: true })
      window.clearTimeout(clickTimeout)
      clickTimeout = window.setTimeout(() => window.removeEventListener("click", stopClick, true))
    }
    stopDrag = () => {
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("mouseup", onUp)
      cancelAnimationFrame(raf)
      stopDrag = null
    }
    document.addEventListener("mousemove", onMove)
    document.addEventListener("mouseup", onUp)
  }
  document.addEventListener("mousedown", onDown)
  return () => {
    document.removeEventListener("mousedown", onDown)
    window.removeEventListener("click", stopClick, true)
    window.clearTimeout(clickTimeout)
    stopDrag?.()
  }
}

export function BlockMarquee({
  editor,
  host,
}: {
  editor: Editor
  host: RefObject<HTMLElement | null>
}) {
  const [rect, setRect] = useState<Rect | null>(null)

  useEffect(() => listenForMarquee(editor, host, setRect), [editor, host])

  if (!rect) return null
  return createPortal(
    <div
      data-testid="block-marquee"
      className="pointer-events-none fixed z-50 border border-border bg-foreground/5"
      style={{
        left: rect.left,
        top: rect.top,
        width: rect.right - rect.left,
        height: rect.bottom - rect.top,
      }}
    />,
    document.body,
  )
}
